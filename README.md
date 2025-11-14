# Generic Application

A full-stack web application with a React frontend and Python FastAPI backend deployed on Azure. The latest addition is a **voice conversation page** that streams microphone audio to an Azure AI Agent via the Azure Voice Live service, letting you speak to the agent in real time.

## Project Overview

This project consists of:

- **Frontend**: A React single-page application (SPA) deployed as an Azure Static Web App
- **Backend**: A Python FastAPI server deployed as an Azure Web App

### Application Features

- React SPA with sidebar navigation and sample pages
- FastAPI backend that now also proxies Azure Voice Live traffic
- Dedicated **Voice** page (`/voice`) with start/stop controls, live captions, and audio playback
- Sample placeholder pages that demonstrate API integration

## Local Development

### Prerequisites

- Node.js (v16+)
- Python 3.12+
- Visual Studio Code (recommended)

### Setup Instructions

1. Clone the repository
   ```bash
   git clone [repository-url]
   cd aiagent
   ```

2. Set up the backend
   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   cp .env.example .env  # Configure as needed
   ```

3. Set up the frontend
   ```bash
   cd frontend
   npm install
   cp .env.example .env  # Configure as needed
   ```

4. Run the application using VS Code (or terminals)
   - Frontend dev server: `npm run dev` (defaults to http://localhost:5173)
   - Backend API: `uvicorn app:app --reload --port 8000`

When both services are running you can open http://localhost:5173/voice, grant microphone permissions, and speak with the connected Azure AI Agent.

## Voice Live + Azure AI Agent

### How it works

1. The frontend captures microphone audio with the Web Audio API, encodes it to PCM16, and streams it over a WebSocket to the backend.
2. The FastAPI backend exposes `/ws` and simply relays every message to Azure Voice Live. It authenticates using `DefaultAzureCredential`, so no API keys are stored in the repo.
3. The backend fetches your agent metadata on startup, extracts the voice configuration, and exposes it via `/config` so the UI can display which voice is active.
4. The `/voice` page shows connection status, buttons to start/stop streaming, and a rolling transcript of user/agent turns.

### Required Azure values

Copy `backend/.env.example` to `backend/.env` and fill in the following values. The examples show both the raw value and the context it usually appears in.

| Variable | Description | Example value |
| --- | --- | --- |
| `AZURE_AI_RESOURCE_NAME` | Azure AI Foundry resource *subdomain* (the `contoso-ai-demo` part of `https://contoso-ai-demo.cognitiveservices.azure.com/`). | `aifoundry-demo-eastus` |
| `AZURE_PROJECT_NAME` | Project name from Azure AI Foundry → Projects (used in the WebSocket query string). | `voice-agent-project` |
| `AZURE_EXISTING_AGENT_NAME` | Agent identifier from the Agents blade (format `asst_xxxxx`). | `asst_wVYwjjl3i5vlYlbxdfPQVzIR` |
| `AZURE_EXISTING_AIPROJECT_ENDPOINT` | Full project endpoint copied from the Azure portal. | `https://aifoundry-demo-eastus.services.ai.azure.com/api/projects/voice-agent-project` |

> ⚠️ Voice Live agents currently require Azure AD tokens. Make sure you authenticate via `DefaultAzureCredential` by either running `az login` locally **or** setting `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, and `AZURE_CLIENT_SECRET` in the environment for your deployment slot.

### Azure prerequisites

Azure AI Foundry resources (projects, agents, voice models, etc.) must be provisioned ahead of time via your Azure subscription. Follow the [Custom Neural Voice setup guidance](https://learn.microsoft.com/azure/ai-services/speech-service/how-to-custom-voice) to train or import voices as needed; those steps stay outside the scope of this repository. Once those assets exist, reference their identifiers in the environment variables described above.

### Frontend configuration

Copy `frontend/.env.example` to `frontend/.env` and adjust:

| Variable | Description | Example |
| --- | --- | --- |
| `VITE_BACKEND_URL` | Base HTTP URL for the FastAPI backend (`/config` is requested from here). | `http://localhost:8000` |


### Quick verification checklist

1. Run `az login` (or ensure the service principal environment variables are in place).
2. Start the backend (`uvicorn app:app --reload --port 8000`). Confirm `INFO voice_proxy Voice session metadata loaded ...` appears once.
3. Start the frontend (`npm run dev`).
4. Open http://localhost:5173/voice, hit **Start Conversation**, allow microphone access, and wait for the agent’s greeting.
5. Speak; you should see both transcripts and hear the agent respond almost immediately.

## Deployment to Azure

### Backend Deployment (Azure Web App)

1. Create an Azure Web App with GitHub CI/CD enabled
   - This will automatically create a service principal with client ID and tenant ID
   - The GitHub workflow will automatically set up required secrets in your repository

2. Update the backend deployment workflow
   - Open `.github/workflows/backend_deployment.yml`
   - Verify the correct client ID, tenant ID, and subscription ID are being used
   - Update the app name and resource group as needed

### Frontend Deployment (Azure Static Web App)

1. Create an Azure Static Web App
   - Get the deployment token from Azure portal
   - Go to your repository settings on GitHub
   - Add the deployment token as a secret named `AZURE_STATIC_WEB_APPS_API_TOKEN`

2. Update the frontend deployment workflow
   - Open `.github/workflows/frontend_deployment.yml`
   - Update the `VITE_FRONTEND_URL` and `VITE_BACKEND_URL` environment variables with your actual Azure URLs
   - Ensure the app_location and output_location are correctly configured

### Update Application URLs

After deployment, make sure to update the following configuration files with your actual Azure URLs:

1. In `.github/workflows/frontend_deployment.yml`:
   - Update `VITE_FRONTEND_URL` with your Static Web App URL
   - Update `VITE_BACKEND_URL` with your Web App URL


## Authentication

No additional authentication layer is required between the frontend and backend for the voice experience. The browser talks directly to the FastAPI proxy, and the proxy authenticates to Azure on behalf of the client using `DefaultAzureCredential`.
