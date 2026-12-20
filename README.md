<div align="center">

<img src="frontend/public/favicon.svg" width="44" height="44" alt="Esper logo" />

# Esper

An isolated Linux desktop for AI agents.

</div>

Esper gives AI agents a real, containerized Ubuntu desktop on display `:99` so they can browse the web, run shell commands, and edit files without touching your host OS. You watch every click and command live inside your browser, pause or take control whenever needed, and collect verified deliverables and step history when a run finishes.

## Core Capabilities

- **Live Visual Sandbox (`:99`)**: Ubuntu 24.04 with Xfce, Xvfb (`1366x768x24`), x11vnc/noVNC live streaming, and Firefox with WebDriver BiDi (`:9222`).
- **Multi-Model BYOK**: Connect your own key for Google Gemini, OpenAI, Anthropic, OpenRouter, Groq, DeepSeek, Mistral, Together AI, Fireworks AI, or run locally with Ollama.
- **Local-First Isolation**: Three Docker Compose services keep browser sessions, shell execution, and agent files confined to container volumes on your machine.
- **Deliverable Workspace**: Track milestone plans, inspect step timelines, upload and edit `/workspace` files, save reusable skills, and export final Markdown deliverables.

## Architecture

```text
+-----------------------------------+
|  Browser UI (React + Framer)      |
|  Landing Page & Studio (:5173)    |
+-----------------+-----------------+
                  |  REST / WebSocket (:8080) & noVNC (:6080)
                  v
+-----------------+-----------------+
|  FastAPI Backend + Agent Loop     |
|  Planning, HITL, MCP, SQLite      |
+-----------------+-----------------+
                  |  HTTP Daemon (:8000)
                  v
+-----------------+-----------------+
|  Docker Linux Sandbox (Xvfb :99)  |
|  Xfce, Firefox, Bash, /workspace  |
+-----------------------------------+
```

## Quickstart

Requires Docker Desktop (Windows/macOS) or Docker Engine with Compose (Linux), plus at least one API key or a running Ollama instance.

```bash
git clone https://github.com/tirthharshi-debug/esper.git
cd esper
cp .env.example .env
# Edit .env and add at least one provider key (or use OLLAMA_BASE_URL)
docker compose up -d --build
```

### Local Ports & URLs

Values reflect the port mappings in `docker-compose.yml`:

| Service | Host Port | Local URL | Purpose |
| --- | --- | --- | --- |
| Frontend | `5173` | `http://localhost:5173` | Landing page and `#/workspace` Studio UI |
| Backend | `8080` | `http://localhost:8080/api/health` | FastAPI REST API and WebSocket stream |
| Sandbox noVNC | `6080` | `http://localhost:6080/vnc.html?autoconnect=true&resize=scale` | Direct live view of display `:99` |
| Sandbox Daemon | `8000` | `http://localhost:8000/health` | Action daemon (screenshots, input, bash) |

## Configuration (`.env`)

Copy `.env.example` to `.env`. At least one provider key (or a reachable Ollama endpoint) is required to run tasks.

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional* | Google Gemini API key |
| `OPENROUTER_API_KEY` | Optional* | OpenRouter API key (supports `:free` models) |
| `GROQ_API_KEY` | Optional* | Groq API key |
| `DEEPSEEK_API_KEY` | Optional* | DeepSeek API key |
| `MISTRAL_API_KEY` | Optional* | Mistral API key |
| `TOGETHER_API_KEY` | Optional* | Together AI API key |
| `FIREWORKS_API_KEY` | Optional* | Fireworks AI API key |
| `OLLAMA_BASE_URL` | Optional* | Local Ollama OpenAI-compatible URL (default: `http://host.docker.internal:11434/v1`) |
| `OPENAI_API_KEY` | Optional* | OpenAI API key |
| `ANTHROPIC_API_KEY` | Optional* | Anthropic API key |

\*Configure at least one cloud provider key or local Ollama endpoint. Optional runtime overrides in `docker-compose.yml` also include `TZ` (default `UTC`) and `LLM_TIMEOUT_SEC` (default `60`).

## Project Structure

```text
esper/
├── docker-compose.yml
├── .env.example
├── .gitignore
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

## Coming Next

- Recorded run playback and shareable trace exports
- Expanded MCP connector templates and workflow scheduling
- Automated regression checks across curated model providers
- One-click container branding update (`esper-*` service names)

## License

MIT License.
