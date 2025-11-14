import { useCallback, useMemo, useRef, useState } from 'react';
import { base64ToUint8Array, uint8ArrayToBase64 } from '@/lib/voice/audioCodec';

type TranscriptRole = 'user' | 'assistant';

interface TranscriptEvent {
  id: string;
  role: TranscriptRole;
  text: string;
  isFinal?: boolean;
}

type MessageHandler = (payload: any) => void;
type AudioHandler = (chunk: Uint8Array) => void;
type TranscriptHandler = (event: TranscriptEvent) => void;

type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

interface ConnectOptions {
  customVoice?: boolean;
}

const DEFAULT_HTTP_BASE = (import.meta.env.VITE_BACKEND_URL as string) || 'http://localhost:8000';

function buildWsUrl() {
  const normalized = DEFAULT_HTTP_BASE.replace(/\/$/, '');
  const wsBase = normalized.replace('http', 'ws');
  return `${wsBase}/ws`;
}

export function useVoiceSession() {
  const wsUrl = useMemo(() => buildWsUrl(), []);
  const wsRef = useRef<WebSocket | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [error, setError] = useState<string | null>(null);

  const onMessageHandler = useRef<MessageHandler | null>(null);
  const onAudioHandler = useRef<AudioHandler | null>(null);
  const onTranscriptHandler = useRef<TranscriptHandler | null>(null);
  const assistantBuffers = useRef<Record<string, string>>({});
  const activeAssistantId = useRef<string | null>(null);
  const fallbackCounter = useRef(0);

  const onMessage = useCallback((handler: MessageHandler) => {
    onMessageHandler.current = handler;
  }, []);

  const onAudio = useCallback((handler: AudioHandler) => {
    onAudioHandler.current = handler;
  }, []);

  const onTranscript = useCallback((handler: TranscriptHandler) => {
    onTranscriptHandler.current = handler;
  }, []);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    assistantBuffers.current = {};
    activeAssistantId.current = null;
    fallbackCounter.current = 0;
    setConnectionState('disconnected');
  }, []);

  const handleMessage = useCallback((event: MessageEvent<string>) => {
    try {
      const payload = JSON.parse(event.data);

      if (payload.type === 'proxy.connected') {
        onMessageHandler.current?.(payload);
        return;
      }

      if (payload.type === 'error') {
        setError(payload.error?.message || 'Unknown server error');
        setConnectionState('error');
        return;
      }

      if (payload.type === 'response.audio.delta' && payload.delta) {
        if (onAudioHandler.current) {
          onAudioHandler.current(base64ToUint8Array(payload.delta));
        }
        return;
      }

      if (payload.type === 'response.audio_transcript.delta' && payload.delta) {
        const responseId =
          payload.response?.id ??
          payload.response_id ??
          activeAssistantId.current ??
          `assistant-${fallbackCounter.current++}`;
        activeAssistantId.current = responseId;
        assistantBuffers.current[responseId] = `${assistantBuffers.current[responseId] ?? ''}${payload.delta}`;
        onTranscriptHandler.current?.({
          id: responseId,
          role: 'assistant',
          text: assistantBuffers.current[responseId],
        });
        return;
      }

      if (payload.type === 'response.created' && payload.response?.id) {
        const responseId = payload.response.id;
        assistantBuffers.current[responseId] = '';
        activeAssistantId.current = responseId;
        onTranscriptHandler.current?.({
          id: responseId,
          role: 'assistant',
          text: '',
        });
        return;
      }

      if (payload.type === 'response.completed' && payload.response?.id) {
        const responseId = payload.response.id;
        if (assistantBuffers.current[responseId]) {
          onTranscriptHandler.current?.({
            id: responseId,
            role: 'assistant',
            text: assistantBuffers.current[responseId],
            isFinal: true,
          });
          delete assistantBuffers.current[responseId];
        }
        if (activeAssistantId.current === responseId) {
          activeAssistantId.current = null;
        }
        return;
      }

      if (
        payload.type === 'conversation.item.input_audio_transcription.completed' &&
        payload.transcript
      ) {
        const itemId = payload.item?.id ?? `user-${Date.now()}`;
        onTranscriptHandler.current?.({
          id: itemId,
          role: 'user',
          text: payload.transcript,
          isFinal: true,
        });
        return;
      }

      onMessageHandler.current?.(payload);
    } catch (err) {
      console.error('Failed to parse Voice Live message', err);
    }
  }, []);

  const connect = useCallback(async (options?: ConnectOptions) => {
    if (connectionState === 'connecting' || connectionState === 'connected') {
      return;
    }

    setError(null);
    setConnectionState('connecting');

    const targetUrl = options?.customVoice
      ? `${wsUrl}${wsUrl.includes('?') ? '&' : '?'}customVoice=true`
      : wsUrl;

    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(targetUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionState('connected');
        ws.send(JSON.stringify({ type: 'response.create' }));
        resolve();
      };

      ws.onerror = (event) => {
        console.error('Voice Live socket error', event);
        setConnectionState('error');
        setError('Unable to connect to Voice Live backend');
        ws.close();
        reject(new Error('Voice Live connection failed'));
      };

      ws.onmessage = handleMessage;

      ws.onclose = () => {
        setConnectionState((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      };
    });
  }, [connectionState, handleMessage, wsUrl]);

  const sendAudio = useCallback((audioChunk: Uint8Array) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }

    const payload = {
      type: 'input_audio_buffer.append',
      audio: uint8ArrayToBase64(audioChunk),
    };

    wsRef.current.send(JSON.stringify(payload));
  }, []);

  const sendEvent = useCallback((event: Record<string, any>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }
    wsRef.current.send(JSON.stringify(event));
  }, []);

  return {
    connect,
    disconnect,
    sendAudio,
    sendEvent,
    onAudio,
    onTranscript,
    onMessage,
    connectionState,
    error,
  };
}
