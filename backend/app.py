import asyncio
import json
import logging
import os
from typing import Any, Dict, Optional

import aiohttp
import websockets
from azure.identity.aio import DefaultAzureCredential
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from utils.voice_metadata import parse_voice_live_metadata


load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("voice_proxy")


AZURE_AI_RESOURCE_NAME = os.getenv("AZURE_AI_RESOURCE_NAME")
AZURE_PROJECT_NAME = os.getenv("AZURE_PROJECT_NAME")
AZURE_EXISTING_AGENT_NAME = os.getenv("AZURE_EXISTING_AGENT_NAME")
AZURE_EXISTING_AIPROJECT_ENDPOINT = os.getenv("AZURE_EXISTING_AIPROJECT_ENDPOINT")
AZURE_VOICE_API_VERSION = os.getenv("AZURE_VOICE_API_VERSION", "2025-05-01-preview")
AZURE_AGENT_API_VERSION = os.getenv("AZURE_AGENT_API_VERSION", "2025-05-15-preview")
VOICE_AGENT_ENDPOINT = os.getenv("AZURE_VOICE_AGENT_PATH", "voice-agent/realtime")
AZURE_CUSTOM_VOICE_NAME = os.getenv("AZURE_CUSTOM_VOICE_NAME")
AZURE_CUSTOM_VOICE_ENDPOINT_ID = os.getenv("AZURE_CUSTOM_VOICE_ENDPOINT_ID")
AZURE_CUSTOM_VOICE_INSTRUCTIONS = os.getenv("AZURE_CUSTOM_VOICE_INSTRUCTIONS")
AZURE_CUSTOM_VOICE_SPEAKER_NAME = os.getenv("AZURE_CUSTOM_VOICE_SPEAKER_NAME")

REQUIRED_ENV_VARS = [
    "AZURE_AI_RESOURCE_NAME",
    "AZURE_PROJECT_NAME",
    "AZURE_EXISTING_AGENT_NAME",
    "AZURE_EXISTING_AIPROJECT_ENDPOINT",
]

missing = [var for var in REQUIRED_ENV_VARS if not os.getenv(var)]
if missing:
    logger.warning("Missing required environment variables: %s", ", ".join(missing))


app = FastAPI(title="Voice Live Proxy")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


credential = DefaultAzureCredential()
flat_metadata: Dict[str, Any] = {}


def _default_metadata() -> Dict[str, Any]:
    return {
        "speech.voice.shortName": "en-US-Ava:DragonHDLatestNeural",
        "speech.voice.voiceType": "azure-standard",
        "speech.voiceActivityDetection": "server_vad",
        "speech.noiseSuppression": True,
        "speech.echoCancellation": True,
        "speech.language": "en-US",
    }


async def _fetch_agent_metadata() -> Dict[str, Any]:
    if not AZURE_EXISTING_AIPROJECT_ENDPOINT or not AZURE_EXISTING_AGENT_NAME:
        return {}

    params = {"api-version": AZURE_AGENT_API_VERSION, "tokenType": "aml_default"}
    token = await credential.get_token("https://ai.azure.com/")
    headers = {"Authorization": f"Bearer {token.token}", "Content-Type": "application/json"}
    url = f"{AZURE_EXISTING_AIPROJECT_ENDPOINT}/agents/{AZURE_EXISTING_AGENT_NAME}"

    async with aiohttp.ClientSession() as session:
        async with session.get(url, params=params, headers=headers) as response:
            if response.status != 200:
                text = await response.text()
                logger.warning("Failed to fetch agent metadata (%s): %s", response.status, text)
                return {}
            data = await response.json()
            return data.get("metadata", {})


@app.on_event("startup")
async def startup_event() -> None:
    global flat_metadata
    metadata = await _fetch_agent_metadata()
    parsed = parse_voice_live_metadata(metadata) if metadata else {}
    flat_metadata = parsed or _default_metadata()
    logger.info("Voice session metadata loaded: %s", json.dumps(flat_metadata, indent=2))


@app.on_event("shutdown")
async def shutdown_event() -> None:
    await credential.close()


class AzureVoiceProxyHandler:
    def __init__(self) -> None:
        self.azure_ws: Optional[websockets.WebSocketClientProtocol] = None

    async def handle(self, client_ws: WebSocket) -> None:
        await client_ws.accept()
        use_custom_voice = client_ws.query_params.get("customVoice", "false").lower() in {"true", "1", "yes"}
        azure_ws = await self._connect_to_azure()
        if not azure_ws:
            await client_ws.send_text(json.dumps({"type": "error", "error": {"message": "Failed to reach Azure Voice Live"}}))
            await client_ws.close()
            return

        await client_ws.send_text(json.dumps({"type": "proxy.connected", "message": "Connected to Azure Voice Live"}))

        try:
            await self._bridge(client_ws, azure_ws, use_custom_voice)
        finally:
            await azure_ws.close()

    async def _bridge(self, client_ws: WebSocket, azure_ws: websockets.WebSocketClientProtocol, use_custom_voice: bool) -> None:
        await self._send_session_config(azure_ws, use_custom_voice)

        client_to_azure = asyncio.create_task(self._forward_client_to_azure(client_ws, azure_ws))
        azure_to_client = asyncio.create_task(self._forward_azure_to_client(azure_ws, client_ws))

        done, pending = await asyncio.wait(
            [client_to_azure, azure_to_client],
            return_when=asyncio.FIRST_COMPLETED,
        )

        for task in pending:
            task.cancel()
        for task in done:
            if task.exception():
                logger.error("Proxy task error: %s", task.exception())

    async def _forward_client_to_azure(self, client_ws: WebSocket, azure_ws: websockets.WebSocketClientProtocol) -> None:
        try:
            async for message in client_ws.iter_text():
                await azure_ws.send(message)
        except WebSocketDisconnect:
            await azure_ws.close()

    async def _forward_azure_to_client(self, azure_ws: websockets.WebSocketClientProtocol, client_ws: WebSocket) -> None:
        try:
            async for message in azure_ws:
                await client_ws.send_text(message)
        except websockets.exceptions.ConnectionClosed:
            await client_ws.close()

    async def _connect_to_azure(self) -> Optional[websockets.WebSocketClientProtocol]:
        required = [AZURE_AI_RESOURCE_NAME, AZURE_PROJECT_NAME, AZURE_EXISTING_AGENT_NAME]
        if not all(required):
            logger.error("Missing Azure Voice configuration: %s", required)
            return None

        url = (
            f"wss://{AZURE_AI_RESOURCE_NAME}.cognitiveservices.azure.com/{VOICE_AGENT_ENDPOINT}"
            f"?api-version={AZURE_VOICE_API_VERSION}"
            f"&agent-id={AZURE_EXISTING_AGENT_NAME}"
            f"&agent-project-name={AZURE_PROJECT_NAME}"
        )

        token = await credential.get_token("https://ai.azure.com/.default")
        headers = {"Authorization": f"Bearer {token.token}"}

        try:
            azure_ws = await websockets.connect(url, additional_headers=headers)
            logger.info("Connected to Azure Voice Live: %s", url)
            return azure_ws
        except Exception as exc:
            logger.error("Failed to open Azure WebSocket: %s", exc)
            return None

    async def _send_session_config(self, azure_ws: websockets.WebSocketClientProtocol, use_custom_voice: bool) -> None:
        session_config = _build_session_config(use_custom_voice=use_custom_voice)
        await azure_ws.send(json.dumps(session_config))


def _custom_voice_settings() -> Optional[Dict[str, Any]]:
    if not AZURE_CUSTOM_VOICE_NAME or not AZURE_CUSTOM_VOICE_ENDPOINT_ID:
        return None

    return {
        "voice": {
            "name": AZURE_CUSTOM_VOICE_NAME,
            "type": "azure-custom",
            "endpoint_id": AZURE_CUSTOM_VOICE_ENDPOINT_ID,
        },
        "instructions": AZURE_CUSTOM_VOICE_INSTRUCTIONS,
        "display_name": AZURE_CUSTOM_VOICE_SPEAKER_NAME,
    }


def _build_session_config(use_custom_voice: bool = False) -> Dict[str, Any]:
    config = flat_metadata or _default_metadata()
    custom_voice = _custom_voice_settings() if use_custom_voice else None

    voice_payload = custom_voice["voice"] if custom_voice else {
        "name": config.get("speech.voice.shortName", "en-US-Ava:DragonHDLatestNeural"),
        "type": config.get("speech.voice.voiceType", "azure-standard"),
    }

    session_payload: Dict[str, Any] = {
        "type": "session.update",
        "session": {
            "modalities": ["text", "audio"],
            "voice": voice_payload,
            "input_audio_format": "pcm16",
            "input_audio_sampling_rate": 24000,
            "output_audio_format": "pcm16",
            "turn_detection": {
                "type": config.get("speech.voiceActivityDetection", "server_vad"),
            },
            "input_audio_noise_reduction": {"type": "azure_deep_noise_suppression" if config.get("speech.noiseSuppression", True) else "near_field"},
            "input_audio_echo_cancellation": {"type": "server_echo_cancellation" if config.get("speech.echoCancellation", True) else "disabled"},
        },
    }

    if custom_voice and custom_voice.get("instructions"):
        session_payload["session"]["instructions"] = custom_voice["instructions"]

    return session_payload


proxy_handler = AzureVoiceProxyHandler()


@app.websocket("/ws")
async def websocket_proxy(websocket: WebSocket) -> None:
    await proxy_handler.handle(websocket)


@app.get("/")
async def root() -> Dict[str, Any]:
    return {
        "message": "Azure Voice Live proxy is running",
        "agent": AZURE_EXISTING_AGENT_NAME,
        "project": AZURE_PROJECT_NAME,
    }


@app.get("/config")
async def config_endpoint() -> Dict[str, Any]:
    custom_voice = _custom_voice_settings()
    return {
        "wsEndpoint": "/ws",
        "voice": {
            "voiceName": flat_metadata.get("speech.voice.shortName"),
            "language": flat_metadata.get("speech.language"),
            "turnDetection": flat_metadata.get("speech.voiceActivityDetection"),
        },
        "customVoice": {
            "available": bool(custom_voice),
            "voiceName": (custom_voice or {}).get("voice", {}).get("name"),
            "displayName": (custom_voice or {}).get("display_name") or AZURE_CUSTOM_VOICE_SPEAKER_NAME,
        },
    }
