<div align="center">

<img src="frontend/public/favicon.svg" width="44" height="44" alt="Esper logo" />

# Esper

An isolated Linux desktop for AI agents.

</div>

## Overview

Esper gives AI agents a real, containerized Ubuntu Linux desktop on X11 display `:99` instead of running GUI automation or shell commands directly on your host OS. Running inside Docker keeps browser sessions, installed files, and accidental command failures contained to disposable container volumes while keeping your personal desktop untouched.

The workflow is straightforward: assign a task in plain English, watch every click, browser navigation, and terminal command live inside your browser, pause or take over manually when a prompt requires human input, and collect structured deliverables with full step history when the run completes.

## Key Features

- **Live Visual Sandbox (`:99`)**: Ubuntu 24.04 desktop running Xvfb (`1366x768x24`), Xfce, x11vnc, noVNC (`:6080`), and Firefox configured with WebDriver BiDi (`:9222`) plus AT-SPI2 accessibility inspection.
- **Multi-Model BYOK Engine**: Bring your own API key for Google Gemini, OpenAI, Anthropic, OpenRouter (including `:free` models), Groq, a local Ollama server via `OLLAMA_BASE_URL`, or any custom OpenAI-compatible endpoint (`CUSTOM_BASE_URL` / `CUSTOM_API_KEY`, including Cloudflare Workers AI, vLLM, and LM Studio).
- **MCP Server Integration**: Ships with `backend/mcp_server.py` (FastMCP) so external clients like Claude Desktop or Cursor can drive the sandbox directly using 7 desktop control tools.
- **Studio & Deliverable Workspace (`/#/workspace`)**: Split-pane React + Framer Motion interface combining the live desktop stream, milestone plan tracking, collapsible step timeline, docked terminal and file editor, `/workspace` file uploads, persistent saved skills, run history, and Markdown deliverable exports.
- **Human-in-the-Loop Takeover**: Pause runs, take over the mouse and keyboard directly inside noVNC for logins, CAPTCHAs, or OTP prompts, and hand control back to the agent with an optional note.
- **Docker Isolation**: Separates the browser-based UI, FastAPI orchestration backend, and Ubuntu desktop sandbox into three Compose services with explicit memory limits and scoped host volume mounts (`./workspace/`).

## Architecture & How It Works

```text
+------------------------------------------+
|  Frontend (React + Vite + Framer Motion) |
|  Landing Page & Workspace Studio (:5173) |
+---------------------+--------------------+
                      |  REST / WS (:8080) & noVNC (:6080)
                      v
+---------------------+--------------------+
|  Backend (FastAPI + agent_loop.py)       |
|  Planning, Multi-LLM Router, HITL,       |
|  SQLite State, Schedules, MCP Client     |
+---------------------+--------------------+
                      |  HTTP (:8000)
                      v
+---------------------+--------------------+
|  Sandbox (Ubuntu 24.04 + Supervisor)     |
|  Xvfb :99, Xfce, Firefox (:9222),        |
|  x11vnc/noVNC, agent_daemon.py           |
+------------------------------------------+
```

### How a Task Flows

1. **Prompt Submission**: You submit a goal or upload reference files from the Studio panel at `http://localhost:5173/#/workspace`.
2. **Routing & Planning**: `backend/main.py` resolves your selected provider and API key, updates SQLite session state, and launches `AgentLoop` (`backend/agent_loop.py`), which plans explicit milestones before executing actions.
3. **Observation & Grounding**: On each step, `agent_loop.py` fetches display state from `sandbox/agent_daemon.py` (`:8000`), combining screenshots, AT-SPI2 UI elements, and Firefox WebDriver BiDi (`:9222`) context.
4. **Action Execution**: The selected LLM emits structured actions (`open_url`, `click_element`, `type_element`, `bash`, `write_file`, `mcp_tool`, or `ask_human`). `sandbox/agent_daemon.py` executes them inside `:99` and `/workspace` (symlinked to `/tmp/work`).
5. **Streaming & Delivery**: Progress events, thumbnails, and milestone updates stream back over WebSocket (`/ws/logs`) to the React UI. Completed runs produce a formatted Deliverable card that can be copied or saved as Markdown.

## Quickstart & Ports

### Prerequisites

- Docker Desktop (Windows/macOS) or Docker Engine with Compose (Linux)
- At least one API key configured in `.env`, or a reachable local Ollama instance

### Setup

```bash
git clone https://github.com/tirthharshi-debug/Esper.git
cd Esper
cp .env.example .env
# Edit .env and set at least one provider API key (or configure OLLAMA_BASE_URL)
docker compose up -d --build
```

Open `http://localhost:5173` in your browser, then click **Launch Workspace** to open `http://localhost:5173/#/workspace`.

### Local Ports & URLs

Mapped directly from `docker-compose.yml`:

| Service | Host Port | Local URL | Purpose |
| --- | --- | --- | --- |
| `frontend` | `5173` | `http://localhost:5173` | Landing page and `#/workspace` Studio UI |
| `backend` | `8080` | `http://localhost:8080/api/health` | FastAPI REST API and `/ws/logs` WebSocket |
| `sandbox` (noVNC) | `6080` | `http://localhost:6080/vnc.html?autoconnect=true&resize=scale` | Direct live view of X11 display `:99` |
| `sandbox` (daemon) | `8000` | `http://localhost:8000/health` | Sandbox action daemon API |

## Configuration (`.env`)

Copy `.env.example` to `.env`. At least one cloud provider key, local Ollama endpoint, or custom OpenAI-compatible endpoint is required to run tasks.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Optional* | empty | Google Gemini API key |
| `OPENAI_API_KEY` | Optional* | empty | OpenAI API key |
| `ANTHROPIC_API_KEY` | Optional* | empty | Anthropic API key |
| `OPENROUTER_API_KEY` | Optional* | empty | OpenRouter API key (supports free `:free` models) |
| `GROQ_API_KEY` | Optional* | empty | Groq API key |
| `OLLAMA_BASE_URL` | Optional* | `http://host.docker.internal:11434/v1` | Local Ollama OpenAI-compatible base URL |
| `CUSTOM_BASE_URL` | Optional* | empty | Custom OpenAI-compatible endpoint base URL (e.g., Cloudflare Workers AI, vLLM, LM Studio, DeepSeek, Mistral) |
| `CUSTOM_API_KEY` | Optional* | empty | Optional API key/token for the custom OpenAI-compatible endpoint |

\*Provide at least one cloud API key, a running Ollama endpoint, or a custom OpenAI-compatible endpoint.

### Custom Endpoint Example: Cloudflare Workers AI

```env
CUSTOM_BASE_URL=https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1
CUSTOM_API_KEY=your_cloudflare_api_token
```

In Workspace Settings, choose **Custom (OpenAI-Compatible)** and set the **Custom Model ID** to `@cf/meta/llama-4-scout-17b-16e-instruct`.

> **Tip:** Larger vision/reasoning models handle multi-step browser automation much more reliably. Smaller or free-tier models work well for simple tasks, but may retry, pause, or run slower on complex sites.

### Compose Runtime Overrides

These optional environment variables are also wired in `docker-compose.yml`:

| Variable | Default | Description |
| --- | --- | --- |
| `TZ` | `UTC` | Timezone passed to `sandbox` and `backend` |
| `LLM_TIMEOUT_SEC` | `60` | Default per-call LLM stall timeout in seconds |

## MCP Integration

`backend/mcp_server.py` exposes the Esper sandbox as a FastMCP server named `"Esper"`. It communicates with `SANDBOX_URL` (default `http://localhost:8000`) and exposes 7 tools:

| Tool | Signature | Purpose |
| --- | --- | --- |
| `desktop_screenshot` | `()` | Capture the `:99` desktop as base64 via `GET /screenshot` |
| `desktop_click` | `(x: int, y: int, button: int = 1)` | Click at coordinates via `POST /click` (`1`=left, `2`=middle, `3`=right) |
| `desktop_double_click` | `(x: int, y: int)` | Double-click at coordinates via `POST /double_click` |
| `desktop_type` | `(text: str)` | Type text into the focused window via `POST /type` |
| `desktop_key` | `(key: str)` | Press a key or chord (such as `Return`, `Tab`, `ctrl+l`) via `POST /key` |
| `desktop_scroll` | `(direction: str, amount: int = 3)` | Scroll `"up"` or `"down"` via `POST /scroll` |
| `desktop_bash` | `(command: str)` | Execute a bash command inside `/workspace` via `POST /bash` |

Example MCP client configuration (stdio via Docker):

```json
{
  "mcpServers": {
    "esper": {
      "command": "docker",
      "args": ["exec", "-i", "ai-virtual-desktop-backend", "python", "mcp_server.py"],
      "env": {
        "SANDBOX_URL": "http://sandbox:8000"
      }
    }
  }
}
```

## Security & Isolation Model

Esper is designed for **local, single-user self-hosting**:

- **What is isolated**: The agent's GUI actions, browser profile, and shell commands execute inside the Ubuntu `sandbox` container rather than directly on your host OS. Shared host storage is limited to `./workspace/desktop`, `./workspace/work`, and `./workspace/firefox-profile`.
- **Important local-use precautions**:
  - Do **not** expose ports `5173`, `6080`, `8000`, or `8080` directly to the public internet. By default in `docker-compose.yml`, ports bind to all interfaces without built-in user authentication, `x11vnc` runs with `-nopw`, and FastAPI allows wildcard CORS origins.
  - Keep `.env` untracked (excluded by `.gitignore`) and avoid pasting real production secrets or sensitive credentials into agent prompts.
  - For remote or multi-user deployments, bind Docker ports to `127.0.0.1` and place Esper behind an authenticated reverse proxy with TLS.

## Development & Troubleshooting

### Common Commands

```bash
# Rebuild and restart a single service after code changes
docker compose up -d --build frontend
docker compose up -d --build backend
docker compose up -d --build sandbox

# Stream logs from backend and sandbox
docker compose logs -f backend sandbox

# Stop all containers
docker compose down
```

### Troubleshooting

- **Port already in use (`5173`, `6080`, `8000`, `8080`)**: Stop any conflicting local process or adjust the host-side port mappings in `docker-compose.yml`.
- **API key or model errors**: Confirm at least one non-placeholder key is set in `.env` (or entered in Workspace Settings), then verify `docker compose logs backend` for upstream HTTP status codes (`401`, `404`, `429`, `503`).
- **Blank or disconnected noVNC stream**: Check container health with `docker compose ps`, verify `http://localhost:8000/health` returns healthy, and click **Reset** or **Reconnect VNC** from Workspace Settings.
- **Stale Firefox or X11 state**: Click **Reset** in the Workspace header (calls `POST /api/reset-desktop`) or restart the sandbox with `docker compose restart sandbox`.

## Project Structure

```text
Esper/
├── docker-compose.yml
├── .env.example
├── .gitignore
├── LICENSE
├── frontend/
│   ├── Dockerfile
│   ├── index.html
│   ├── nginx.conf
│   ├── package.json
│   ├── public/
│   │   ├── favicon.svg
│   │   └── hero-bg.jpg
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       ├── main.jsx
│       └── components/
│           ├── HeroWorkspaceDemo.jsx
│           └── LandingPage.jsx
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── main.py
│   ├── agent_loop.py
│   └── mcp_server.py
└── sandbox/
    ├── Dockerfile
    ├── agent_daemon.py
    ├── firefox-policies.json
    ├── firefox-wrapper.sh
    ├── set_wallpaper.py
    └── supervisord.conf
```

## License

Released under the [MIT License](LICENSE).
