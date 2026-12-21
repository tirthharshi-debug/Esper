import os
import re
import time
import json
import logging
import secrets
import sqlite3
import asyncio
from typing import Optional, Dict, Any, List
from contextlib import asynccontextmanager

import httpx
import google.genai as genai
from openai import AsyncOpenAI
from anthropic import AsyncAnthropic
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Query, Body, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from agent_loop import (
    AgentLoop,
    ActionType,
    DEFAULT_MODEL_ID,
    DEFAULT_PROVIDER_ID,
    LLMProvider,
    PROVIDER_DEFAULT_MODELS,
    classify_and_reply,
    fetch_live_models,
    get_curated_catalog,
    get_openai_compat_base_url,
    get_provider_catalog_payload,
    mcp_discover_tools,
    test_provider_model,
)

load_dotenv()

SKILLS_DIR = "/tmp/work/skills"
STATE_DB_PATH = "/tmp/work/.avd_state.db"
WORK_ROOT = "/tmp/work"
REPLAYABLE_ACTIONS = {
    ActionType.WRITE_FILE,
    ActionType.OPEN_URL,
    ActionType.BASH,
    ActionType.HOTKEY,
    ActionType.KEY,
    ActionType.TYPE,
    ActionType.SCROLL,
    ActionType.CLICK_ELEMENT,
    ActionType.CLICK,
    ActionType.DOUBLE_CLICK,
}

logger = logging.getLogger(__name__)
agent: Optional[AgentLoop] = None
agent_lock = asyncio.Lock()
active_agent_task: Optional[asyncio.Task] = None


def _log_task_exception(task: asyncio.Task) -> None:
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None:
        logger.error("Unhandled background agent task error: %s", exc, exc_info=exc)
active_websockets: list[WebSocket] = []
chat_history: List[Dict[str, Any]] = []
session_history: List[Dict[str, Any]] = []
active_session_id: str = "default"
last_active_provider: str = DEFAULT_PROVIDER_ID
last_active_model: str = DEFAULT_MODEL_ID


class StartRequest(BaseModel):
    goal: str
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""
    llm_timeout: Optional[float] = None


class ChatRequest(BaseModel):
    message: str
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""
    llm_timeout: Optional[float] = None


class ProviderModelsRequest(BaseModel):
    provider: str = DEFAULT_PROVIDER_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""


class SteerRequest(BaseModel):
    message: str


class ResumeRequest(BaseModel):
    note: Optional[str] = None


class SaveSkillRequest(BaseModel):
    name: str
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""


class SkillDocUpdateRequest(BaseModel):
    content: str


class SaveMarkdownRequest(BaseModel):
    filename: str
    content: str


class SaveFileContentRequest(BaseModel):
    path: str
    content: str


class TerminalExecRequest(BaseModel):
    command: str


class TimezoneRequest(BaseModel):
    timezone: str


class ResetDesktopRequest(BaseModel):
    timezone: Optional[str] = None


class ClipboardRequest(BaseModel):
    text: str


class RunSkillRequest(BaseModel):
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""
    llm_timeout: Optional[float] = None


class WebhookRunRequest(BaseModel):
    goal: str
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID
    api_key: str = ""
    base_url: str = ""
    account_id: str = ""
    wait_for_completion: bool = True


def _init_state_db():
    os.makedirs(WORK_ROOT, exist_ok=True)
    with sqlite3.connect(STATE_DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                session_id TEXT DEFAULT 'default',
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                extra_json TEXT,
                timestamp REAL NOT NULL
            )
            """
        )
        try:
            conn.execute("ALTER TABLE chat_messages ADD COLUMN session_id TEXT DEFAULT 'default'")
        except sqlite3.OperationalError:
            pass
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS run_summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                goal TEXT,
                model TEXT,
                status TEXT,
                steps INTEGER,
                duration REAL,
                summary TEXT,
                timestamp REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS saved_skills (
                name TEXT PRIMARY KEY,
                goal TEXT,
                step_count INTEGER NOT NULL,
                steps_json TEXT NOT NULL,
                markdown TEXT,
                created_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS preferences (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS session_snapshots (
                session_id TEXT PRIMARY KEY,
                goal TEXT,
                model TEXT,
                status TEXT,
                steps_count INTEGER,
                duration REAL,
                summary TEXT,
                snapshot_json TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS skill_schedules (
                id TEXT PRIMARY KEY,
                skill_name TEXT NOT NULL,
                interval_minutes INTEGER NOT NULL DEFAULT 60,
                enabled INTEGER NOT NULL DEFAULT 1,
                webhook_token TEXT NOT NULL,
                provider TEXT NOT NULL DEFAULT 'gemini',
                model TEXT NOT NULL DEFAULT 'gemini-3.8-flash',
                last_run_at REAL,
                next_run_at REAL,
                last_status TEXT,
                last_summary TEXT,
                created_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schedule_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                schedule_id TEXT NOT NULL,
                skill_name TEXT NOT NULL,
                trigger_type TEXT NOT NULL,
                status TEXT NOT NULL,
                summary TEXT,
                started_at REAL NOT NULL,
                finished_at REAL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS mcp_servers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                transport TEXT NOT NULL DEFAULT 'http',
                url TEXT DEFAULT '',
                command TEXT DEFAULT '',
                args_json TEXT DEFAULT '[]',
                env_json TEXT DEFAULT '{}',
                auth_header TEXT DEFAULT '',
                enabled INTEGER NOT NULL DEFAULT 1,
                tools_json TEXT DEFAULT '[]',
                last_status TEXT DEFAULT '',
                last_error TEXT DEFAULT '',
                created_at REAL NOT NULL
            )
            """
        )
        # Safe migration for existing mcp_servers tables
        mcp_cols = {row[1] for row in conn.execute("PRAGMA table_info(mcp_servers)").fetchall()}
        if "auth_header" not in mcp_cols:
            conn.execute("ALTER TABLE mcp_servers ADD COLUMN auth_header TEXT DEFAULT ''")
        conn.commit()


def _redact_mcp_secrets(text: str, server: Dict[str, Any]) -> str:
    if not text:
        return text
    out = str(text)
    secrets_to_mask: List[str] = []
    auth_val = str(server.get("auth_header") or "").strip()
    if len(auth_val) >= 4:
        secrets_to_mask.append(auth_val)
        if ":" in auth_val:
            _, rhs = auth_val.split(":", 1)
            if len(rhs.strip()) >= 4:
                secrets_to_mask.append(rhs.strip())
    for v in (server.get("env") or {}).values():
        sv = str(v or "").strip()
        if len(sv) >= 4:
            secrets_to_mask.append(sv)
    for sec in sorted(set(secrets_to_mask), key=len, reverse=True):
        out = out.replace(sec, "***")
    return out


def _load_mcp_servers(enabled_only: bool = False) -> List[Dict[str, Any]]:
    if not os.path.isfile(STATE_DB_PATH):
        return []
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            q = (
                "SELECT id, name, transport, url, command, args_json, env_json, auth_header, enabled, tools_json, last_status, last_error, created_at "
                "FROM mcp_servers"
            )
            if enabled_only:
                q += " WHERE enabled = 1"
            q += " ORDER BY created_at DESC"
            rows = conn.execute(q).fetchall()
        out = []
        for r in rows:
            out.append({
                "id": r[0],
                "name": r[1],
                "transport": r[2] or "http",
                "url": r[3] or "",
                "command": r[4] or "",
                "args": json.loads(r[5] or "[]"),
                "env": json.loads(r[6] or "{}"),
                "auth_header": r[7] or "",
                "enabled": bool(r[8]),
                "tools": json.loads(r[9] or "[]"),
                "last_status": r[10] or "",
                "last_error": r[11] or "",
                "created_at": float(r[12] or 0.0),
            })
        return out
    except Exception:
        return []


def _load_preferences() -> tuple[str, str]:
    if not os.path.isfile(STATE_DB_PATH):
        return DEFAULT_PROVIDER_ID, DEFAULT_MODEL_ID
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            rows = dict(conn.execute("SELECT key, value FROM preferences").fetchall())
        prov = rows.get("provider", DEFAULT_PROVIDER_ID)
        if prov not in {p.value for p in LLMProvider}:
            return DEFAULT_PROVIDER_ID, DEFAULT_MODEL_ID
        return prov, rows.get("model", DEFAULT_MODEL_ID)
    except Exception:
        return DEFAULT_PROVIDER_ID, DEFAULT_MODEL_ID


def _save_preferences(provider_val: str, model_val: str):
    try:
        os.makedirs(WORK_ROOT, exist_ok=True)
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value) VALUES ('provider', ?)",
                (provider_val,),
            )
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value) VALUES ('model', ?)",
                (model_val,),
            )
            conn.commit()
    except Exception:
        pass


def _load_chat_history(limit: int = 100) -> List[Dict[str, Any]]:
    global active_session_id
    if not os.path.isfile(STATE_DB_PATH):
        return []
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            latest = conn.execute(
                "SELECT session_id FROM chat_messages ORDER BY timestamp DESC LIMIT 1"
            ).fetchone()
            if latest and latest[0]:
                active_session_id = latest[0]
            elif not active_session_id or active_session_id == "default":
                active_session_id = f"chat-{int(time.time() * 1000)}"
            rows = conn.execute(
                "SELECT id, role, content, extra_json, timestamp FROM ("
                "  SELECT id, role, content, extra_json, timestamp FROM chat_messages "
                "  WHERE COALESCE(session_id, 'default') = ? ORDER BY timestamp DESC LIMIT ?"
                ") ORDER BY timestamp ASC",
                (active_session_id, limit),
            ).fetchall()
        loaded = []
        for row in rows:
            extra = json.loads(row[3]) if row[3] else {}
            loaded.append({
                "id": row[0],
                "role": row[1],
                "content": row[2],
                "timestamp": row[4],
                **extra,
            })
        return loaded
    except Exception:
        return []


def _persist_chat_message(msg: Dict[str, Any]):
    try:
        extra = {k: v for k, v in msg.items() if k not in ("id", "role", "content", "timestamp")}
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "INSERT OR REPLACE INTO chat_messages (id, session_id, role, content, extra_json, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
                (msg["id"], active_session_id, msg["role"], msg["content"], json.dumps(extra), msg["timestamp"]),
            )
            conn.commit()
    except Exception:
        pass


def _persist_session_snapshot(
    session_id: str,
    goal: str,
    model: str,
    result: Dict[str, Any],
    agent_obj: Optional[AgentLoop],
):
    try:
        steps_data = []
        if agent_obj and agent_obj.steps:
            for idx, st in enumerate(agent_obj.steps, start=1):
                steps_data.append({
                    "step": idx,
                    "thought": st.thought,
                    "action": st.action.value,
                    "x": st.x,
                    "y": st.y,
                    "element_id": st.element_id,
                    "text": st.text,
                    "key": st.key,
                    "keys": st.keys,
                    "direction": st.direction,
                    "amount": st.amount,
                    "path": st.path,
                    "url": st.url,
                    "summary": st.summary,
                    "exit_code": st.exit_code,
                    "stdout": st.stdout,
                    "stderr": st.stderr,
                    "model_used": st.model_used,
                    "screenshot_thumb": st.screenshot_thumb,
                    "requires_human_reason": st.requires_human_reason,
                    "subtasks": st.subtasks,
                    "has_checkpoint": st.has_checkpoint,
                    "timestamp": st.timestamp,
                })
        first_user_goal = next(
            (str(m.get("content") or "").strip() for m in chat_history if m.get("role") == "user" and str(m.get("content") or "").strip()),
            goal,
        )
        payload = {
            "session_id": session_id,
            "chat_messages": list(chat_history),
            "session_history": list(session_history),
            "steps": steps_data,
            "plan": list(agent_obj.plan or []) if agent_obj else [],
            "scratchpad": dict(agent_obj.scratchpad or {}) if agent_obj else {},
            "final_summary": result.get("summary") or (agent_obj.final_summary if agent_obj else None),
            "last_error": result.get("error") or (agent_obj.last_error if agent_obj else None),
            "status": result.get("status", "done"),
            "elapsed_seconds": agent_obj.elapsed_seconds if agent_obj else 0.0,
        }
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO session_snapshots
                (session_id, goal, model, status, steps_count, duration, summary, snapshot_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    first_user_goal,
                    model,
                    result.get("status", "done"),
                    int(result.get("steps", len(steps_data))),
                    round(agent_obj.elapsed_seconds, 2) if agent_obj else 0.0,
                    result.get("summary") or result.get("error") or "",
                    json.dumps(payload),
                    time.time(),
                ),
            )
            conn.commit()
    except Exception:
        pass


def _persist_run_summary(goal: str, model: str, result: Dict[str, Any], duration: float):
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "INSERT INTO run_summaries (goal, model, status, steps, duration, summary, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    goal,
                    model,
                    result.get("status", "unknown"),
                    int(result.get("steps", 0)),
                    float(duration),
                    result.get("summary") or result.get("error") or "",
                    time.time(),
                ),
            )
            conn.commit()
    except Exception:
        pass


_automation_lock = asyncio.Lock()
_scheduler_task: Optional[asyncio.Task] = None


def _load_skill_by_name(name: str) -> Optional[Dict[str, Any]]:
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-")
    skill_path = os.path.join(SKILLS_DIR, f"{safe_name}.json")
    if os.path.isfile(skill_path):
        try:
            with open(skill_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    if os.path.isfile(STATE_DB_PATH):
        try:
            with sqlite3.connect(STATE_DB_PATH) as conn:
                row = conn.execute(
                    "SELECT name, goal, step_count, steps_json, created_at FROM saved_skills WHERE name = ?",
                    (safe_name,),
                ).fetchone()
            if row:
                return {
                    "name": row[0],
                    "goal": row[1] or "",
                    "step_count": row[2] or 0,
                    "steps": json.loads(row[3] or "[]"),
                    "created_at": row[4] or 0,
                }
        except Exception:
            pass
    return None


async def _execute_skill_background(
    skill_name: str,
    provider_str: str,
    model_str: str,
    trigger_type: str = "schedule",
    schedule_id: str = "",
):
    global agent
    if agent and agent.running:
        return {"status": "skipped", "reason": "Manual agent run active"}
    skill = _load_skill_by_name(skill_name)
    if not skill:
        return {"status": "error", "reason": f"Skill '{skill_name}' not found"}

    async with _automation_lock:
        if agent and agent.running:
            return {"status": "skipped", "reason": "Manual agent run active"}
        started = time.time()
        try:
            prov, key = _resolve_provider_and_key(provider_str, "")
        except HTTPException as exc:
            status_val = "failed"
            summary_val = exc.detail
        else:
            sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000")
            runner = AgentLoop(
                sandbox_url=sandbox_url,
                provider=prov,
                model=model_str,
                api_key=key,
                mcp_servers=_load_mcp_servers(enabled_only=True),
            )
            try:
                res = await runner.replay_skill(skill)
                status_val = res.get("status", "done")
                summary_val = res.get("summary") or res.get("error") or status_val
            except Exception as exc:
                status_val = "failed"
                summary_val = str(exc)[:300]

        finished = time.time()
        try:
            with sqlite3.connect(STATE_DB_PATH) as conn:
                conn.execute(
                    "INSERT INTO schedule_runs (schedule_id, skill_name, trigger_type, status, summary, started_at, finished_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (schedule_id or skill_name, skill_name, trigger_type, status_val, summary_val, started, finished),
                )
                if schedule_id:
                    row = conn.execute("SELECT interval_minutes FROM skill_schedules WHERE id = ?", (schedule_id,)).fetchone()
                    interval_m = int(row[0]) if row else 60
                    conn.execute(
                        "UPDATE skill_schedules SET last_run_at = ?, next_run_at = ?, last_status = ?, last_summary = ? WHERE id = ?",
                        (finished, finished + max(1, interval_m) * 60, status_val, summary_val[:400], schedule_id),
                    )
                conn.commit()
        except Exception:
            pass
        await broadcast_log({
            "type": "schedule_run",
            "schedule_id": schedule_id,
            "skill_name": skill_name,
            "trigger_type": trigger_type,
            "status": status_val,
            "summary": summary_val,
        })
        return {"status": status_val, "summary": summary_val}


async def _scheduler_loop():
    while True:
        try:
            await asyncio.sleep(30)
            if agent and agent.running:
                continue
            now = time.time()
            due = []
            if os.path.isfile(STATE_DB_PATH):
                with sqlite3.connect(STATE_DB_PATH) as conn:
                    due = conn.execute(
                        "SELECT id, skill_name, provider, model FROM skill_schedules "
                        "WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?",
                        (now,),
                    ).fetchall()
            for sched_id, s_name, prov_s, mod_s in due:
                await _execute_skill_background(s_name, prov_s, mod_s, trigger_type="schedule", schedule_id=sched_id)
        except asyncio.CancelledError:
            break
        except Exception:
            await asyncio.sleep(10)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global agent, chat_history, session_history, last_active_provider, last_active_model, _scheduler_task
    os.makedirs(SKILLS_DIR, exist_ok=True)
    _init_state_db()
    last_active_provider, last_active_model = _load_preferences()
    chat_history = _load_chat_history()
    session_history = [
        {
            "role": "user" if m.get("role") == "user" else "assistant",
            "content": m.get("content", ""),
            "status": m.get("status"),
            "steps": m.get("steps", 0),
        }
        for m in chat_history[-20:]
        if m.get("role") in ("user", "assistant", "run_summary")
    ]
    _scheduler_task = asyncio.create_task(_scheduler_loop())
    yield
    if _scheduler_task and not _scheduler_task.done():
        _scheduler_task.cancel()
        try:
            await _scheduler_task
        except (asyncio.CancelledError, Exception):
            pass
    session_history.clear()
    if agent:
        agent.stop()


app = FastAPI(title="Esper Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def broadcast_log(message: Dict[str, Any]):
    """Broadcast message to all connected websockets."""
    disconnected = []
    payload = json.dumps(message)
    for ws in list(active_websockets):
        try:
            await ws.send_text(payload)
        except Exception:
            disconnected.append(ws)
    for ws in disconnected:
        if ws in active_websockets:
            active_websockets.remove(ws)


def _is_real_api_key(val: Optional[str]) -> bool:
    s = (val or "").strip()
    if len(s) < 8:
        return False
    if "•" in s or "****" in s:
        return False
    lower = s.lower()
    if lower in {"none", "null", "undefined", "changeme", "sk-...", "placeholder", "test"}:
        return False
    if lower.startswith("your_") or lower.endswith("_here") or "placeholder" in lower or "xxx" in lower:
        return False
    return True


def _resolve_base_url(provider: LLMProvider, base_url: str = "", account_id: str = "") -> str:
    if provider == LLMProvider.CLOUDFLARE:
        return get_openai_compat_base_url(provider, custom_base_url=base_url, account_id=account_id) or ""
    if provider == LLMProvider.CUSTOM:
        return (base_url or os.environ.get("CUSTOM_BASE_URL", "")).strip().rstrip("/")
    return ""


def _resolve_provider_and_key_with_source(
    provider_str: str,
    api_key: str,
    allow_missing: bool = False,
) -> tuple[LLMProvider, str, str]:
    try:
        provider = LLMProvider(provider_str.lower())
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid provider: {provider_str}")

    if provider == LLMProvider.OLLAMA:
        return provider, api_key or "ollama", "local"

    if _is_real_api_key(api_key):
        return provider, api_key.strip(), "ui"

    env_val = os.environ.get(f"{provider.value.upper()}_API_KEY", "")
    if _is_real_api_key(env_val):
        return provider, env_val.strip(), "env"

    if provider == LLMProvider.CUSTOM:
        return provider, "", "custom_no_key"

    if allow_missing:
        return provider, "", "missing"
    raise HTTPException(status_code=400, detail=f"API key required for {provider_str}")


def _resolve_provider_and_key(provider_str: str, api_key: str) -> tuple[LLMProvider, str]:
    provider, resolved_key, _ = _resolve_provider_and_key_with_source(provider_str, api_key)
    return provider, resolved_key


@app.get("/api/providers")
async def list_providers_catalog():
    return {
        "default_provider": DEFAULT_PROVIDER_ID,
        "default_model": DEFAULT_MODEL_ID,
        "providers": get_provider_catalog_payload(),
    }


@app.get("/api/providers/env-status")
async def provider_env_status():
    ollama_ready = False
    ollama_base = os.environ.get("OLLAMA_BASE_URL", "").strip()
    if ollama_base:
        tags_url = ollama_base.rstrip("/")
        if tags_url.endswith("/v1"):
            tags_url = tags_url[:-3]
        try:
            async with httpx.AsyncClient(timeout=0.35) as client:
                r = await client.get(f"{tags_url}/api/tags")
                ollama_ready = r.status_code == 200
        except Exception:
            ollama_ready = False

    cloudflare_ready = (
        _is_real_api_key(os.environ.get("CLOUDFLARE_API_KEY"))
        and bool(os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip())
    )
    custom_base = os.environ.get("CUSTOM_BASE_URL", "").strip()
    custom_ready = bool(custom_base and custom_base.startswith(("http://", "https://")))

    return {
        "gemini": _is_real_api_key(os.environ.get("GEMINI_API_KEY")),
        "openai": _is_real_api_key(os.environ.get("OPENAI_API_KEY")),
        "anthropic": _is_real_api_key(os.environ.get("ANTHROPIC_API_KEY")),
        "openrouter": _is_real_api_key(os.environ.get("OPENROUTER_API_KEY")),
        "groq": _is_real_api_key(os.environ.get("GROQ_API_KEY")),
        "cloudflare": cloudflare_ready,
        "ollama": ollama_ready,
        "custom": custom_ready,
    }


class ModelTestRequest(BaseModel):
    provider: str
    model: str = ""
    api_key: Optional[str] = None
    base_url: str = ""
    account_id: str = ""


@app.post("/api/providers/models")
async def list_provider_models(request: ProviderModelsRequest):
    provider, resolved_key, key_source = _resolve_provider_and_key_with_source(
        request.provider,
        request.api_key,
        allow_missing=True,
    )
    resolved_base = _resolve_base_url(provider, request.base_url, request.account_id)
    defaults = list(PROVIDER_DEFAULT_MODELS.get(provider, []))
    catalog = get_curated_catalog(provider).get(provider.value, [])
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        return {
            "provider": provider.value,
            "models": defaults,
            "model_catalog": catalog,
            "live": False,
            "key_source": key_source,
            "error": "Cloudflare Account ID is required.",
        }
    if provider == LLMProvider.CUSTOM and not resolved_base:
        return {
            "provider": provider.value,
            "models": [],
            "model_catalog": [],
            "live": False,
            "key_source": key_source,
            "error": None,
        }
    if key_source == "missing":
        return {
            "provider": provider.value,
            "models": defaults,
            "model_catalog": catalog,
            "live": False,
            "key_source": "missing",
            "error": None,
        }
    live_models, err = await fetch_live_models(
        provider,
        resolved_key,
        base_url=resolved_base,
        account_id=request.account_id,
    )
    if live_models:
        return {
            "provider": provider.value,
            "models": live_models,
            "model_catalog": catalog,
            "live": True,
            "key_source": key_source,
            "error": None,
        }
    return {
        "provider": provider.value,
        "models": defaults,
        "model_catalog": catalog,
        "live": False,
        "key_source": key_source,
        "error": err,
    }


@app.post("/api/models/test")
async def test_model_preflight(request: ModelTestRequest):
    provider, resolved_key, key_source = _resolve_provider_and_key_with_source(
        request.provider,
        request.api_key or "",
        allow_missing=True,
    )
    resolved_base = _resolve_base_url(provider, request.base_url, request.account_id)
    defaults = PROVIDER_DEFAULT_MODELS.get(provider, [])
    target_model = (request.model or "").strip() or (defaults[0] if defaults else "")
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        return {
            "ok": False,
            "provider": provider.value,
            "model": target_model,
            "error": "Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.",
        }
    if provider == LLMProvider.CUSTOM and not resolved_base:
        return {
            "ok": False,
            "provider": provider.value,
            "model": target_model,
            "error": "Base URL is required for Custom (OpenAI-Compatible) providers.",
        }
    if not target_model:
        return {
            "ok": False,
            "provider": provider.value,
            "model": "",
            "error": "No model specified.",
        }
    if key_source == "missing":
        return {
            "ok": False,
            "provider": provider.value,
            "model": target_model,
            "error": f"Missing API key for {provider.value}.",
        }
    return await test_provider_model(
        provider,
        target_model,
        resolved_key,
        llm_timeout=15.0,
        base_url=resolved_base,
        account_id=request.account_id,
    )


async def _fetch_sandbox_files() -> List[Dict[str, Any]]:
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{sandbox_url}/files")
            if resp.status_code == 200:
                return resp.json().get("files", [])
    except Exception:
        pass
    return []


def _make_callbacks():
    async def on_step(step, step_num):
        await broadcast_log({
            "type": "step",
            "step": step_num,
            "thought": step.thought,
            "action": step.action.value,
            "x": step.x,
            "y": step.y,
            "element_id": step.element_id,
            "text": step.text,
            "key": step.key,
            "keys": step.keys,
            "direction": step.direction,
            "amount": step.amount,
            "path": step.path,
            "url": step.url,
            "summary": step.summary,
            "plan": step.plan,
            "scratchpad": step.scratchpad,
            "exit_code": step.exit_code,
            "stdout": step.stdout,
            "stderr": step.stderr,
            "model_used": step.model_used,
            "screenshot_thumb": step.screenshot_thumb,
            "requires_human_reason": step.requires_human_reason,
            "subtasks": step.subtasks,
            "mcp_server": step.mcp_server,
            "mcp_tool": step.mcp_tool,
            "has_checkpoint": step.has_checkpoint,
            "timestamp": step.timestamp,
        })

    async def on_plan(plan):
        await broadcast_log({"type": "plan", "plan": plan})

    async def on_human_request(step):
        await broadcast_log({
            "type": "human_request",
            "reason": step.requires_human_reason,
            "thought": step.thought,
        })

    return on_step, on_plan, on_human_request


async def _append_chat(role: str, content: str, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    msg = {
        "id": f"{int(time.time() * 1000)}-{len(chat_history)}",
        "role": role,
        "content": content,
        "timestamp": time.time(),
        **(extra or {}),
    }
    chat_history.append(msg)
    _persist_chat_message(msg)
    await broadcast_log({"type": "chat", "message": msg})
    return msg


def _summarize_key_actions(steps: List[Any]) -> List[str]:
    out: List[str] = []
    for st in steps:
        act = getattr(getattr(st, "action", None), "value", "") or ""
        if act == "write_file" and getattr(st, "path", ""):
            out.append(f"write_file:{st.path}")
        elif act == "open_url" and getattr(st, "url", ""):
            out.append(f"open_url:{st.url[:80]}")
        elif act == "bash" and getattr(st, "text", ""):
            cmd = st.text.strip().splitlines()[0][:60]
            out.append(f"bash:{cmd}")
    return out[-8:]


def _launch_agent_task(
    goal: str,
    provider: LLMProvider,
    model: str,
    api_key: str,
    llm_timeout: Optional[float] = None,
    workspace_files: Optional[List[Dict[str, Any]]] = None,
    base_url: str = "",
    account_id: str = "",
):
    global agent, active_agent_task, last_active_provider, last_active_model
    last_active_provider = provider.value
    last_active_model = model
    _save_preferences(provider.value, model)
    if agent and agent.running:
        agent.stop()
    if active_agent_task and not active_agent_task.done():
        active_agent_task.cancel()
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000")
    prior_history = list(session_history)
    agent = AgentLoop(
        sandbox_url=sandbox_url,
        provider=provider,
        model=model,
        api_key=api_key,
        llm_timeout=llm_timeout,
        session_history=prior_history,
        workspace_files=workspace_files,
        mcp_servers=_load_mcp_servers(enabled_only=True),
        base_url=base_url,
        account_id=account_id,
    )
    my_session_id = active_session_id
    on_step, on_plan, on_human_request = _make_callbacks()

    async def on_model_switch(old_model: str, new_model: str, notice: str):
        await broadcast_log({
            "type": "model_switched",
            "from_model": old_model,
            "to_model": new_model,
            "message": notice,
        })
        await _append_chat("assistant", notice, {"model_switched": True, "to_model": new_model})

    async def run_agent():
        try:
            await broadcast_log({"type": "status", "status": "planning"})
            result = await agent.run(
                goal,
                on_step=on_step,
                on_human_request=on_human_request,
                on_plan=on_plan,
                on_model_switch=on_model_switch,
            )
            if active_session_id != my_session_id:
                return
            await broadcast_log({"type": "complete", "result": result, "session_id": my_session_id})
            summary_text = result.get("summary") or result.get("error") or f"Task finished with status: {result.get('status')}"
            session_history.append({
                "role": "assistant",
                "content": summary_text,
                "status": result.get("status"),
                "steps": result.get("steps", 0),
                "plan": list(agent.plan or []),
                "key_actions": _summarize_key_actions(agent.steps),
            })
            _persist_run_summary(goal, model, result, agent.elapsed_seconds)
            await _append_chat(
                "run_summary",
                summary_text,
                {"status": result.get("status"), "steps": result.get("steps", 0)},
            )
            _persist_session_snapshot(my_session_id, goal, model, result, agent)
        except asyncio.CancelledError:
            return
        except Exception as exc:
            if active_session_id != my_session_id:
                return
            err_msg = str(exc)[:320]
            await broadcast_log({
                "type": "complete",
                "result": {"status": "failed", "error": err_msg, "steps": len(agent.steps) if agent else 0},
                "session_id": my_session_id,
            })

    active_agent_task = asyncio.create_task(run_agent())
    active_agent_task.add_done_callback(_log_task_exception)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


class PreferencesRequest(BaseModel):
    provider: str
    model: str = ""


@app.post("/api/preferences")
async def save_preferences_endpoint(req: PreferencesRequest):
    global last_active_provider, last_active_model
    try:
        prov = LLMProvider(req.provider.lower())
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid provider: {req.provider}")
    last_active_provider = prov.value
    if req.model.strip():
        last_active_model = req.model.strip()
    _save_preferences(last_active_provider, last_active_model)
    return {"status": "ok", "provider": last_active_provider, "model": last_active_model}


@app.get("/api/chat/history")
async def get_chat_history():
    return {"session_id": active_session_id, "messages": chat_history}


@app.post("/api/chat/new")
async def new_chat_session():
    global agent, active_agent_task, chat_history, active_session_id
    if agent:
        agent.stop()
    if active_agent_task and not active_agent_task.done():
        active_agent_task.cancel()
        try:
            await active_agent_task
        except (asyncio.CancelledError, Exception):
            pass
    active_agent_task = None

    active_session_id = f"chat-{int(time.time() * 1000)}"
    chat_history = []
    session_history.clear()
    if agent:
        agent.steps = []
        agent.plan = []
        agent.scratchpad = {}
        agent.steering_messages = []
        agent.current_goal = ""
        agent.running = False
        agent.paused = False
        agent.waiting_for_human = False
        agent.human_control = False
        agent.status = "idle"
        agent.start_time = None
        agent.end_time = None
        agent.final_summary = None
        agent.last_error = None

    await broadcast_log({"type": "new_chat", "session_id": active_session_id})
    return {"status": "ok", "session_id": active_session_id}


@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    global agent
    message = request.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")

    await _append_chat("user", message)

    if agent and agent.status in ("failed", "stopped", "done", "completed", "error"):
        agent.running = False
        agent.paused = False
        agent.waiting_for_human = False
        agent.human_control = False

    if agent and agent.running and (agent.paused or agent.waiting_for_human or getattr(agent, "human_control", False)):
        session_history.append({"role": "user", "content": message})
        agent.steer(message)
        await broadcast_log({"type": "status", "status": "running"})
        await broadcast_log({"type": "steer", "message": message})
        reply = "Instruction received. Resuming desktop execution."
        await _append_chat("assistant", reply)
        return {"mode": "steer", "reply": reply}

    if agent and agent.running:
        session_history.append({"role": "user", "content": message})
        agent.steer(message)
        await broadcast_log({"type": "steer", "message": message})
        reply = "Added your instruction to the active desktop run."
        await _append_chat("assistant", reply)
        return {"mode": "steer", "reply": reply}

    provider, api_key = _resolve_provider_and_key(request.provider, request.api_key)
    resolved_base = _resolve_base_url(provider, request.base_url, request.account_id)
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        raise HTTPException(
            status_code=400,
            detail="Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.",
        )
    if provider == LLMProvider.CUSTOM and not resolved_base:
        raise HTTPException(status_code=400, detail="Base URL is required for Custom (OpenAI-Compatible) providers.")
    if not (request.model or "").strip():
        raise HTTPException(status_code=400, detail="Model ID is required.")
    workspace_files = await _fetch_sandbox_files()
    last_summary = agent.final_summary if agent else None

    try:
        classification = await classify_and_reply(
            provider=provider,
            model=request.model,
            api_key=api_key,
            message=message,
            chat_history=chat_history,
            workspace_files=workspace_files,
            last_run_summary=last_summary,
            llm_timeout=request.llm_timeout,
            base_url=resolved_base,
            account_id=request.account_id,
        )
    except HTTPException:
        raise
    except Exception as exc:
        msg_str = str(exc).strip()
        lower = msg_str.lower()
        code = 503 if ("503" in lower or "unavailable" in lower) else (429 if ("429" in lower or "quota" in lower) else 502)
        raise HTTPException(
            status_code=code,
            detail=f"HTTP {code}: {msg_str[:260] or 'Upstream LLM request failed'}",
        )

    active_model = classification.get("resolved_model") or request.model
    if classification.get("model_notice"):
        await broadcast_log({
            "type": "model_switched",
            "from_model": request.model,
            "to_model": active_model,
            "message": classification["model_notice"],
        })
        await _append_chat(
            "assistant",
            classification["model_notice"],
            {"model_switched": True, "to_model": active_model},
        )

    if classification["mode"] == "chat":
        reply = classification.get("reply") or "Done."
        session_history.append({"role": "user", "content": message})
        session_history.append({"role": "assistant", "content": reply, "status": "chat", "steps": 0})
        await _append_chat("assistant", reply)
        _persist_session_snapshot(
            active_session_id,
            message,
            active_model,
            {"status": "done", "steps": len(agent.steps) if agent else 0, "summary": reply},
            agent,
        )
        return {"mode": "chat", "reply": reply, "resolved_model": active_model, "session_id": active_session_id}

    ack = classification.get("reply") or "Starting desktop execution now."
    await _append_chat("assistant", ack)
    async with agent_lock:
        _launch_agent_task(message, provider, active_model, api_key, request.llm_timeout, workspace_files=workspace_files, base_url=resolved_base, account_id=request.account_id)
    session_history.append({"role": "user", "content": message})
    return {"mode": "agent", "reply": ack, "goal": message, "resolved_model": active_model, "session_id": active_session_id}


@app.post("/api/start")
async def start_agent(request: StartRequest):
    global agent
    provider, api_key = _resolve_provider_and_key(request.provider, request.api_key)
    async with agent_lock:
        if agent and agent.status in ("failed", "stopped", "done", "completed", "error"):
            agent.running = False
        if agent and agent.running:
            raise HTTPException(status_code=400, detail="Agent already running")
        await _append_chat("user", request.goal)
        _launch_agent_task(request.goal, provider, request.model, api_key, request.llm_timeout)
    return {"status": "started", "goal": request.goal}


@app.post("/api/webhook/run")
async def webhook_run(request: WebhookRunRequest):
    global agent, active_agent_task
    provider, api_key = _resolve_provider_and_key(request.provider, request.api_key)
    resolved_base = _resolve_base_url(provider, request.base_url, request.account_id)
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        raise HTTPException(
            status_code=400,
            detail="Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.",
        )
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000")
    on_step, on_plan, on_human_request = _make_callbacks()

    async with agent_lock:
        if agent and agent.running:
            raise HTTPException(status_code=400, detail="Agent already running")
        local_agent = AgentLoop(
            sandbox_url=sandbox_url,
            provider=provider,
            model=request.model,
            api_key=api_key,
            base_url=resolved_base,
            account_id=request.account_id,
        )
        agent = local_agent
        if not request.wait_for_completion:
            async def bg_run():
                result = await local_agent.run(
                    request.goal,
                    on_step=on_step,
                    on_human_request=on_human_request,
                    on_plan=on_plan,
                )
                await broadcast_log({"type": "complete", "result": result})

            active_agent_task = asyncio.create_task(bg_run())
            active_agent_task.add_done_callback(_log_task_exception)
            return {"status": "started", "goal": request.goal}

    result = await local_agent.run(
        request.goal,
        on_step=on_step,
        on_human_request=on_human_request,
        on_plan=on_plan,
    )
    await broadcast_log({"type": "complete", "result": result})
    files = await _fetch_sandbox_files()
    return {
        "status": result.get("status"),
        "summary": result.get("summary") or result.get("error"),
        "steps": result.get("steps", 0),
        "files": [f.get("path") for f in files],
    }


async def _distill_skill_markdown(
    safe_name: str,
    goal: str,
    steps: List[Dict[str, Any]],
    final_summary: str,
    provider_str: str,
    model_str: str,
    api_key: str,
) -> str:
    """Distill a completed trajectory into a parameterized SKILL.md playbook."""
    fallback_lines = [
        "---",
        f"name: {safe_name}",
        f"description: {goal[:160] or 'Automated desktop workflow'}",
        "inputs: []",
        "---",
        "",
        f"# {safe_name}",
        "",
        f"**Goal:** {goal}",
        "",
        "## Steps",
    ]
    for i, s in enumerate(steps, start=1):
        fallback_lines.append(f"{i}. `{s.get('action')}` - {s.get('thought', '')[:160]}")
    if final_summary:
        fallback_lines.extend(["", "## Expected Deliverable", final_summary[:600]])
    fallback_md = "\n".join(fallback_lines) + "\n"

    resolved_key = api_key or os.environ.get(f"{provider_str.upper()}_API_KEY", "")
    if not resolved_key:
        return fallback_md

    steps_digest = "\n".join(
        f"{i}. [{s.get('action')}] url={s.get('url', '')} path={s.get('path', '')} text={str(s.get('text', ''))[:100]} thought={str(s.get('thought', ''))[:140]}"
        for i, s in enumerate(steps[:25], start=1)
    )
    prompt = f"""Distill this completed autonomous desktop run into a clean, reusable `SKILL.md` playbook.
Include YAML frontmatter (`name`, `description`, `inputs` list of parameter names if any URLs/queries can be parameterized), a short overview, numbered reproducible steps, and verification criteria.
Return ONLY raw Markdown (no surrounding ```markdown fence).

Skill Name: {safe_name}
Goal: {goal}
Steps:
{steps_digest}
Final Summary:
{final_summary[:800]}"""

    try:
        prov = LLMProvider(provider_str.lower())
        if prov == LLMProvider.GEMINI:
            client = genai.Client(api_key=resolved_key)
            resp = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model_str,
                    contents=[{"role": "user", "parts": [{"text": prompt}]}],
                    config=genai.types.GenerateContentConfig(temperature=0.2, max_output_tokens=1500),
                ),
                timeout=30.0,
            )
            text = (resp.text or "").strip()
            return text + "\n" if text else fallback_md
        if prov == LLMProvider.ANTHROPIC:
            client = AsyncAnthropic(api_key=resolved_key)
            resp = await asyncio.wait_for(
                client.messages.create(
                    model=model_str,
                    max_tokens=1500,
                    temperature=0.2,
                    messages=[{"role": "user", "content": prompt}],
                ),
                timeout=30.0,
            )
            text = (resp.content[0].text or "").strip()
            return text + "\n" if text else fallback_md
        base_url = get_openai_compat_base_url(prov)
        client = AsyncOpenAI(api_key=resolved_key or "ollama", base_url=base_url)
        resp = await asyncio.wait_for(
            client.chat.completions.create(
                model=model_str,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.2,
                max_tokens=1500,
            ),
            timeout=30.0,
        )
        text = (resp.choices[0].message.content or "").strip()
        return text + "\n" if text else fallback_md
    except Exception:
        return fallback_md


@app.post("/api/skills/save")
async def save_skill(request: SaveSkillRequest):
    global agent
    if not agent or not agent.steps:
        raise HTTPException(status_code=400, detail="No completed run steps available to save")

    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", request.name.strip()).strip("-")
    if not safe_name:
        raise HTTPException(status_code=400, detail="Valid skill name is required")

    os.makedirs(SKILLS_DIR, exist_ok=True)
    serialized_steps = []
    for s in agent.steps:
        if s.action not in REPLAYABLE_ACTIONS:
            continue
        serialized_steps.append({
            "action": s.action.value,
            "thought": s.thought,
            "x": s.x,
            "y": s.y,
            "element_id": s.element_id,
            "text": s.text,
            "key": s.key,
            "keys": s.keys,
            "direction": s.direction,
            "amount": s.amount,
            "path": s.path,
            "content": s.content,
            "url": s.url,
        })

    skill_doc = {
        "name": safe_name,
        "goal": agent.current_goal,
        "created_at": time.time(),
        "step_count": len(serialized_steps),
        "steps": serialized_steps,
    }
    skill_path = os.path.join(SKILLS_DIR, f"{safe_name}.json")
    with open(skill_path, "w", encoding="utf-8") as f:
        json.dump(skill_doc, f, indent=2)

    skill_md = await _distill_skill_markdown(
        safe_name=safe_name,
        goal=agent.current_goal,
        steps=serialized_steps,
        final_summary=agent.final_summary or "",
        provider_str=request.provider,
        model_str=request.model,
        api_key=request.api_key,
    )
    md_path = os.path.join(SKILLS_DIR, f"{safe_name}.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(skill_md)

    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "INSERT OR REPLACE INTO saved_skills (name, goal, step_count, steps_json, markdown, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (
                    safe_name,
                    skill_doc["goal"],
                    skill_doc["step_count"],
                    json.dumps(serialized_steps),
                    skill_md,
                    skill_doc["created_at"],
                ),
            )
            conn.commit()
    except Exception:
        pass

    return {"status": "saved", "skill": {**skill_doc, "has_doc": True}, "markdown": skill_md}


@app.get("/api/skills")
async def list_skills():
    os.makedirs(SKILLS_DIR, exist_ok=True)
    by_name: Dict[str, Dict[str, Any]] = {}

    try:
        if os.path.isfile(STATE_DB_PATH):
            with sqlite3.connect(STATE_DB_PATH) as conn:
                rows = conn.execute(
                    "SELECT name, goal, step_count, markdown, created_at FROM saved_skills"
                ).fetchall()
            for r in rows:
                by_name[r[0]] = {
                    "name": r[0],
                    "goal": r[1] or "",
                    "step_count": r[2] or 0,
                    "created_at": r[4] or 0,
                    "has_doc": bool(r[3]) or os.path.isfile(os.path.join(SKILLS_DIR, f"{r[0]}.md")),
                }
    except Exception:
        pass

    for fname in sorted(os.listdir(SKILLS_DIR)):
        if not fname.endswith(".json"):
            continue
        fpath = os.path.join(SKILLS_DIR, fname)
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
            name = data.get("name", fname[:-5])
            by_name[name] = {
                "name": name,
                "goal": data.get("goal", ""),
                "step_count": data.get("step_count", len(data.get("steps", []))),
                "created_at": data.get("created_at", 0),
                "has_doc": os.path.isfile(os.path.join(SKILLS_DIR, f"{name}.md")) or by_name.get(name, {}).get("has_doc", False),
            }
        except Exception:
            continue

    skills = sorted(by_name.values(), key=lambda x: x["created_at"], reverse=True)
    return {"skills": skills}


@app.get("/api/skills/{name}/doc")
async def get_skill_doc(name: str):
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-")
    md_path = os.path.join(SKILLS_DIR, f"{safe_name}.md")
    if os.path.isfile(md_path):
        with open(md_path, "r", encoding="utf-8") as f:
            return {"name": safe_name, "content": f.read()}
    try:
        if os.path.isfile(STATE_DB_PATH):
            with sqlite3.connect(STATE_DB_PATH) as conn:
                row = conn.execute(
                    "SELECT markdown FROM saved_skills WHERE name = ?", (safe_name,)
                ).fetchone()
            if row and row[0]:
                return {"name": safe_name, "content": row[0]}
    except Exception:
        pass
    raise HTTPException(status_code=404, detail=f"SKILL.md for '{safe_name}' not found")


@app.put("/api/skills/{name}/doc")
async def update_skill_doc(name: str, request: SkillDocUpdateRequest):
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-")
    if not safe_name:
        raise HTTPException(status_code=400, detail="Valid skill name is required")
    os.makedirs(SKILLS_DIR, exist_ok=True)
    md_path = os.path.join(SKILLS_DIR, f"{safe_name}.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(request.content)
    try:
        if os.path.isfile(STATE_DB_PATH):
            with sqlite3.connect(STATE_DB_PATH) as conn:
                conn.execute(
                    "UPDATE saved_skills SET markdown = ? WHERE name = ?",
                    (request.content, safe_name),
                )
                conn.commit()
    except Exception:
        pass
    return {"status": "updated", "name": safe_name}


@app.delete("/api/skills/{name}")
async def delete_skill(name: str):
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-")
    if not safe_name:
        raise HTTPException(status_code=400, detail="Valid skill name is required")
    removed = False
    for ext in (".json", ".md"):
        fpath = os.path.join(SKILLS_DIR, f"{safe_name}{ext}")
        if os.path.isfile(fpath):
            os.remove(fpath)
            removed = True
    try:
        if os.path.isfile(STATE_DB_PATH):
            with sqlite3.connect(STATE_DB_PATH) as conn:
                cur = conn.execute("DELETE FROM saved_skills WHERE name = ?", (safe_name,))
                conn.commit()
                if cur.rowcount > 0:
                    removed = True
    except Exception:
        pass
    if not removed:
        raise HTTPException(status_code=404, detail=f"Skill '{safe_name}' not found")
    return {"status": "deleted", "name": safe_name}


@app.post("/api/skills/{name}/run")
async def run_skill(name: str, request: RunSkillRequest):
    global agent, active_agent_task, last_active_provider, last_active_model
    if agent and agent.running:
        raise HTTPException(status_code=400, detail="Agent already running")

    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-")
    skill_path = os.path.join(SKILLS_DIR, f"{safe_name}.json")
    skill = None
    if os.path.isfile(skill_path):
        with open(skill_path, "r", encoding="utf-8") as f:
            skill = json.load(f)
    else:
        try:
            if os.path.isfile(STATE_DB_PATH):
                with sqlite3.connect(STATE_DB_PATH) as conn:
                    row = conn.execute(
                        "SELECT name, goal, step_count, steps_json, created_at FROM saved_skills WHERE name = ?",
                        (safe_name,),
                    ).fetchone()
                if row:
                    skill = {
                        "name": row[0],
                        "goal": row[1] or "",
                        "step_count": row[2] or 0,
                        "steps": json.loads(row[3] or "[]"),
                        "created_at": row[4] or 0,
                    }
        except Exception:
            pass
    if not skill:
        raise HTTPException(status_code=404, detail=f"Skill '{name}' not found")

    provider, api_key = _resolve_provider_and_key(request.provider, request.api_key)
    resolved_base = _resolve_base_url(provider, request.base_url, request.account_id)
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        raise HTTPException(
            status_code=400,
            detail="Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.",
        )
    last_active_provider = provider.value
    last_active_model = request.model
    _save_preferences(provider.value, request.model)
    if agent and agent.running:
        agent.stop()
    if active_agent_task and not active_agent_task.done():
        active_agent_task.cancel()

    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000")
    workspace_files = await _fetch_sandbox_files()
    agent = AgentLoop(
        sandbox_url=sandbox_url,
        provider=provider,
        model=request.model,
        api_key=api_key,
        llm_timeout=request.llm_timeout,
        session_history=list(session_history),
        base_url=resolved_base,
        account_id=request.account_id,
        workspace_files=workspace_files,
        mcp_servers=_load_mcp_servers(enabled_only=True),
    )
    my_session_id = active_session_id
    on_step, on_plan, on_human_request = _make_callbacks()

    await _append_chat("user", f"Replay skill: {safe_name}")
    session_history.append({"role": "user", "content": f"Replay skill: {safe_name}"})

    async def replay_task():
        try:
            result = await agent.replay_skill(
                skill,
                on_step=on_step,
                on_human_request=on_human_request,
                on_plan=on_plan,
            )
            if active_session_id != my_session_id:
                return
            await broadcast_log({"type": "complete", "result": result})
            summary_text = result.get("summary") or result.get("error") or f"Skill replay finished: {result.get('status')}"
            session_history.append({
                "role": "assistant",
                "content": summary_text,
                "status": result.get("status"),
                "steps": result.get("steps", 0),
                "plan": list(agent.plan or []),
                "key_actions": _summarize_key_actions(agent.steps),
            })
            _persist_run_summary(f"Replay skill: {safe_name}", request.model, result, agent.elapsed_seconds)
            await _append_chat(
                "run_summary",
                summary_text,
                {"status": result.get("status"), "steps": result.get("steps", 0)},
            )
        except asyncio.CancelledError:
            return

    active_agent_task = asyncio.create_task(replay_task())
    return {"status": "started", "skill": safe_name}


@app.post("/api/pause")
async def pause_agent():
    global agent
    if agent and agent.running:
        agent.pause()
        await broadcast_log({"type": "status", "status": "paused"})
        return {"status": "paused"}
    raise HTTPException(status_code=400, detail="No agent running")


@app.post("/api/take-control")
async def take_control():
    global agent
    if agent and agent.running:
        agent.take_control()
        await broadcast_log({"type": "status", "status": "human_control"})
        return {"status": "human_control"}
    raise HTTPException(status_code=400, detail="No agent running")


@app.post("/api/resume")
async def resume_agent(request: Optional[ResumeRequest] = Body(default=None)):
    global agent
    if agent and agent.running:
        note = (request.note or "").strip() if request else ""
        agent.resume_from_human(note)
        await broadcast_log({"type": "status", "status": "running"})
        if note:
            await broadcast_log({"type": "steer", "message": f"[Human Handoff]: {note}"})
        return {"status": "running", "note": note}
    raise HTTPException(status_code=400, detail="No agent running")


@app.post("/api/steer")
async def steer_agent(request: SteerRequest):
    global agent
    if agent and agent.running:
        msg = request.message.strip()
        if msg:
            session_history.append({"role": "user", "content": msg})
            await _append_chat("user", msg)
        agent.steer(msg)
        await broadcast_log({"type": "status", "status": "running"})
        await broadcast_log({"type": "steer", "message": msg})
        return {"status": "running", "message": msg}
    raise HTTPException(status_code=400, detail="No agent running")


@app.post("/api/stop")
async def stop_agent():
    global agent, active_agent_task
    if agent and agent.running:
        agent.stop()
        agent.running = False
        agent.status = "stopped"
        if active_agent_task and not active_agent_task.done():
            active_agent_task.cancel()
        await broadcast_log({"type": "status", "status": "stopped"})
        return {"status": "stopped"}
    raise HTTPException(status_code=400, detail="No agent running")


@app.get("/api/history")
async def list_history_sessions():
    if not os.path.isfile(STATE_DB_PATH):
        return {"sessions": []}
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            rows = conn.execute(
                "SELECT session_id, goal, model, status, steps_count, duration, summary, snapshot_json, updated_at "
                "FROM session_snapshots ORDER BY updated_at DESC LIMIT 30"
            ).fetchall()
        sessions = []
        for row in rows:
            msg_count = 0
            try:
                snap = json.loads(row[7] or "{}")
                msg_count = len(snap.get("chat_messages") or [])
            except Exception:
                pass
            sessions.append({
                "id": row[0],
                "sessionId": row[0],
                "goal": row[1] or "",
                "model": row[2] or "",
                "status": row[3] or "done",
                "steps": int(row[4] or 0),
                "duration": float(row[5] or 0.0),
                "summary": row[6] or "",
                "messageCount": msg_count,
                "timestamp": float(row[8] or 0.0),
            })
        return {"sessions": sessions}
    except Exception:
        return {"sessions": []}


@app.delete("/api/history/{session_id}")
async def delete_history_session(session_id: str):
    if os.path.isfile(STATE_DB_PATH):
        try:
            with sqlite3.connect(STATE_DB_PATH) as conn:
                conn.execute("DELETE FROM session_snapshots WHERE session_id = ?", (session_id,))
                conn.commit()
        except Exception:
            pass
    return {"status": "deleted", "session_id": session_id}


@app.delete("/api/history")
async def clear_history_sessions():
    if os.path.isfile(STATE_DB_PATH):
        try:
            with sqlite3.connect(STATE_DB_PATH) as conn:
                conn.execute("DELETE FROM session_snapshots")
                conn.commit()
        except Exception:
            pass
    return {"status": "cleared"}


@app.post("/api/history/{session_id}/load")
async def load_history_session(session_id: str):
    global agent, active_agent_task, chat_history, session_history, active_session_id
    if agent and agent.running:
        raise HTTPException(status_code=400, detail="Cannot load history while agent is running")

    snap = None
    if os.path.isfile(STATE_DB_PATH):
        try:
            with sqlite3.connect(STATE_DB_PATH) as conn:
                row = conn.execute(
                    "SELECT snapshot_json FROM session_snapshots WHERE session_id = ?",
                    (session_id,),
                ).fetchone()
                if row and row[0]:
                    snap = json.loads(row[0])
                else:
                    rows = conn.execute(
                        "SELECT id, role, content, extra_json, timestamp FROM chat_messages "
                        "WHERE COALESCE(session_id, 'default') = ? ORDER BY timestamp ASC",
                        (session_id,),
                    ).fetchall()
                    if rows:
                        msgs = [
                            {
                                "id": r[0],
                                "role": r[1],
                                "content": r[2],
                                "timestamp": r[4],
                                **(json.loads(r[3]) if r[3] else {}),
                            }
                            for r in rows
                        ]
                        snap = {
                            "session_id": session_id,
                            "chat_messages": msgs,
                            "session_history": [
                                {
                                    "role": "user" if m.get("role") == "user" else "assistant",
                                    "content": m.get("content", ""),
                                    "status": m.get("status"),
                                    "steps": m.get("steps", 0),
                                }
                                for m in msgs[-20:]
                            ],
                            "steps": [],
                            "plan": [],
                            "scratchpad": {},
                            "final_summary": next((m.get("content") for m in reversed(msgs) if m.get("role") == "run_summary"), None),
                            "last_error": None,
                            "status": "done",
                            "elapsed_seconds": 0.0,
                        }
        except Exception:
            snap = None

    if not snap:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

    active_session_id = session_id
    chat_history = list(snap.get("chat_messages") or [])
    session_history = list(snap.get("session_history") or [])
    if agent:
        agent.steps = []
        agent.plan = list(snap.get("plan") or [])
        agent.scratchpad = dict(snap.get("scratchpad") or {})
        agent.steering_messages = []
        agent.current_goal = ""
        agent.running = False
        agent.paused = False
        agent.waiting_for_human = False
        agent.human_control = False
        agent.status = snap.get("status", "done")
        agent.final_summary = snap.get("final_summary")
        agent.last_error = snap.get("last_error")

    return snap


@app.get("/api/clipboard")
async def get_sandbox_clipboard():
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{sandbox_url}/clipboard")
            resp.raise_for_status()
            return resp.json()
    except Exception:
        return {"text": ""}


@app.post("/api/clipboard")
async def set_sandbox_clipboard(request: ClipboardRequest):
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                f"{sandbox_url}/clipboard",
                json={"text": request.text},
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sandbox clipboard sync failed: {e}")


@app.post("/api/timezone")
async def set_sandbox_timezone(request: TimezoneRequest):
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{sandbox_url}/set_timezone",
                json={"timezone": request.timezone},
            )
            if resp.status_code >= 400:
                detail = resp.json().get("detail", "Failed to set timezone")
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sandbox timezone sync failed: {e}")


@app.post("/api/reset-desktop")
async def reset_desktop(request: Optional[ResetDesktopRequest] = Body(default=None)):
    global agent, chat_history, active_session_id
    if agent and agent.running:
        raise HTTPException(status_code=400, detail="Cannot reset desktop while agent is running")

    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(f"{sandbox_url}/reset_desktop")
            resp.raise_for_status()
            sandbox_res = resp.json()
            if request and request.timezone:
                try:
                    await client.post(f"{sandbox_url}/set_timezone", json={"timezone": request.timezone})
                except Exception:
                    pass
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Sandbox reset failed: {e}")

    active_session_id = f"chat-{int(time.time() * 1000)}"
    chat_history = []
    session_history.clear()
    if agent:
        agent.steps = []
        agent.plan = []
        agent.scratchpad = {}
        agent.steering_messages = []
        agent.current_goal = ""
        agent.running = False
        agent.paused = False
        agent.waiting_for_human = False
        agent.human_control = False
        agent.status = "idle"
        agent.start_time = None
        agent.end_time = None
        agent.final_summary = None
        agent.last_error = None

    await broadcast_log({"type": "reset", "status": "idle", "session_id": active_session_id})
    return {"status": "ok", "sandbox": sandbox_res}


@app.get("/api/files")
async def list_workspace_files():
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(f"{sandbox_url}/files")
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to list sandbox files: {e}")


@app.get("/api/files/content")
async def get_workspace_file_content(path: str = Query(...)):
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(f"{sandbox_url}/file_content", params={"path": path})
            if resp.status_code >= 400:
                detail = resp.json().get("detail", "Failed to read file")
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to read sandbox file: {e}")


@app.post("/api/files/save-markdown")
async def save_markdown_deliverable(request: SaveMarkdownRequest):
    base = os.path.basename(request.filename.strip() or "deliverable.md")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", base).strip("-.")
    if not safe_name:
        safe_name = f"deliverable-{int(time.time())}.md"
    if not safe_name.lower().endswith(".md"):
        safe_name = f"{safe_name}.md"

    root_real = os.path.realpath(WORK_ROOT)
    os.makedirs(root_real, exist_ok=True)
    target_real = os.path.realpath(os.path.join(root_real, safe_name))
    if not target_real.startswith(root_real + os.sep):
        raise HTTPException(status_code=400, detail="Invalid filename")

    with open(target_real, "w", encoding="utf-8") as f:
        f.write(request.content)
    return {"status": "saved", "filename": safe_name, "path": target_real}


def _format_size_human(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.1f} MB"


@app.post("/api/files/upload")
async def upload_workspace_files(files: List[UploadFile] = File(...)):
    if not files:
        raise HTTPException(status_code=400, detail="No files provided")
    root_real = os.path.realpath(WORK_ROOT)
    os.makedirs(root_real, exist_ok=True)
    uploaded: List[Dict[str, Any]] = []
    max_bytes = 25 * 1024 * 1024  # 25 MB per file

    for up in files:
        raw_name = os.path.basename((up.filename or "").strip())
        safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", raw_name).strip("._")
        if not safe_name:
            safe_name = f"upload_{int(time.time() * 1000)}"
        target_real = os.path.realpath(os.path.join(root_real, safe_name))
        if not target_real.startswith(root_real + os.sep):
            raise HTTPException(status_code=400, detail=f"Invalid filename: {raw_name}")

        chunk_size = 1024 * 1024  # 1 MB chunks
        total_bytes = 0
        try:
            with open(target_real, "wb") as f:
                while True:
                    chunk = await up.read(chunk_size)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > max_bytes:
                        raise HTTPException(status_code=413, detail=f"File '{safe_name}' exceeds 25 MB limit")
                    f.write(chunk)
        except HTTPException:
            if os.path.exists(target_real):
                try:
                    os.remove(target_real)
                except OSError:
                    pass
            raise
        except Exception:
            if os.path.exists(target_real):
                try:
                    os.remove(target_real)
                except OSError:
                    pass
            raise

        uploaded.append({
            "name": safe_name,
            "size": total_bytes,
            "path": f"/workspace/{safe_name}",
        })

    summary_list = ", ".join(f"{u['name']} ({_format_size_human(u['size'])})" for u in uploaded)
    session_history.append({
        "role": "user",
        "content": f"User uploaded file(s) to /workspace: {summary_list}",
    })
    return {"status": "uploaded", "files": uploaded}


@app.put("/api/files/content")
async def save_workspace_file_content(request: SaveFileContentRequest):
    raw_path = request.path.strip()
    if not raw_path:
        raise HTTPException(status_code=400, detail="Path is required")
    if raw_path.startswith("/workspace/"):
        raw_path = "/tmp/work/" + raw_path[len("/workspace/"):]
    elif raw_path == "/workspace":
        raise HTTPException(status_code=400, detail="File path cannot be a directory")
    elif not os.path.isabs(raw_path):
        raw_path = os.path.join("/tmp/work", raw_path)

    allowed_roots = ("/tmp/work", "/root/Desktop")
    real_target = os.path.realpath(raw_path)
    if not any(real_target == r or real_target.startswith(r + os.sep) for r in allowed_roots):
        raise HTTPException(status_code=403, detail="Access denied outside /workspace and /root/Desktop")

    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{sandbox_url}/write_file",
                json={"path": real_target, "content": request.content},
            )
            if resp.status_code >= 400:
                detail = resp.json().get("detail", "Failed to save file")
                raise HTTPException(status_code=resp.status_code, detail=detail)
            data = resp.json()
            return {"status": "saved", "path": data.get("path", real_target), "bytes": data.get("bytes", 0)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to save sandbox file: {e}")


@app.post("/api/terminal/exec")
async def exec_terminal_command(request: TerminalExecRequest):
    cmd = request.command.strip()
    if not cmd:
        raise HTTPException(status_code=400, detail="Command is required")
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(f"{sandbox_url}/bash", json={"command": cmd})
            resp.raise_for_status()
            data = resp.json()
            return {
                "exit_code": data.get("exit_code", 0),
                "stdout": data.get("stdout", ""),
                "stderr": data.get("stderr", ""),
                "cwd": "/workspace",
            }
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Terminal execution failed: {e}")


@app.get("/api/checkpoints")
async def list_checkpoints_proxy():
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{sandbox_url}/checkpoints")
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to list checkpoints: {e}")


@app.post("/api/checkpoints/{step_index}/restore")
async def restore_checkpoint_proxy(step_index: int):
    global agent
    if agent and agent.running:
        raise HTTPException(status_code=400, detail="Cannot rewind while agent is running")
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(f"{sandbox_url}/checkpoints/{step_index}/restore")
            if resp.status_code >= 400:
                detail = resp.json().get("detail", "Checkpoint restore failed")
                raise HTTPException(status_code=resp.status_code, detail=detail)
            data = resp.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to restore checkpoint: {e}")

    notice = f"Rewound /workspace to Checkpoint Step #{step_index} ({data.get('file_count', 0)} item(s) restored)."
    session_history.append({"role": "user", "content": notice})
    await _append_chat("assistant", notice, {"checkpoint_restored": step_index})
    await broadcast_log({"type": "checkpoint_restored", "step": step_index, "file_count": data.get("file_count", 0)})
    return data


@app.get("/api/browser-context")
async def get_browser_context():
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"{sandbox_url}/browser_context")
            if resp.status_code == 200:
                return resp.json()
    except Exception:
        pass
    return {"online": False, "available": False, "url": "", "title": "", "tab_count": 0, "tabs": []}


@app.post("/api/browser/restart-bidi")
async def restart_firefox_bidi():
    sandbox_url = os.environ.get("SANDBOX_URL", "http://localhost:8000").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await client.post(
                f"{sandbox_url}/bash",
                json={"command": "pkill -9 -f '[f]irefox' || true; rm -f /root/.mozilla/firefox/*/lock /root/.mozilla/firefox/*/.parentlock 2>/dev/null || true"},
            )
            await asyncio.sleep(0.5)
            await client.post(f"{sandbox_url}/open_url", json={"url": "about:blank"})
            await asyncio.sleep(3.5)
            resp = await client.get(f"{sandbox_url}/browser_context")
            if resp.status_code == 200:
                return resp.json()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to restart Firefox BiDi: {e}")
    return {"online": False, "available": False, "url": "", "title": "", "tab_count": 0, "tabs": []}


@app.get("/api/status")
async def get_status():
    global agent
    if agent:
        human_req = None
        if agent.waiting_for_human and agent.steps:
            last_st = agent.steps[-1]
            human_req = {
                "reason": getattr(last_st, "requires_human_reason", "") or "Human intervention required",
                "thought": getattr(last_st, "thought", "") or "",
            }
        return {
            "running": agent.running,
            "paused": agent.paused,
            "waiting_for_human": agent.waiting_for_human,
            "human_control": getattr(agent, "human_control", False),
            "human_request": human_req,
            "steps": len(agent.steps),
            "goal": agent.current_goal,
            "elapsed_seconds": agent.elapsed_seconds,
            "status": agent.status,
            "active_provider": agent.provider.value,
            "active_model": agent.active_model,
            "plan": agent.plan,
            "final_summary": agent.final_summary,
            "last_error": agent.last_error,
        }
    last_summary_msg = next((m for m in reversed(chat_history) if m.get("role") == "run_summary"), None)
    if last_summary_msg:
        raw_st = last_summary_msg.get("status", "done")
        norm_st = "done" if raw_st in ("completed", "done") else ("failed" if raw_st in ("error", "failed") else raw_st)
        return {
            "running": False,
            "paused": False,
            "waiting_for_human": False,
            "human_control": False,
            "steps": int(last_summary_msg.get("steps", 0)),
            "goal": "",
            "elapsed_seconds": 0.0,
            "status": norm_st,
            "active_provider": last_active_provider,
            "active_model": last_active_model,
            "plan": [],
            "final_summary": last_summary_msg.get("content"),
            "last_error": None,
        }
    return {
        "running": False,
        "paused": False,
        "waiting_for_human": False,
        "human_control": False,
        "steps": 0,
        "goal": "",
        "elapsed_seconds": 0.0,
        "status": "idle",
        "active_provider": last_active_provider,
        "active_model": last_active_model,
        "plan": [],
        "final_summary": None,
        "last_error": None,
    }


class ScheduleCreateRequest(BaseModel):
    skill_name: str
    interval_minutes: int = 60
    enabled: bool = True
    provider: str = DEFAULT_PROVIDER_ID
    model: str = DEFAULT_MODEL_ID


class ScheduleUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    interval_minutes: Optional[int] = None


class McpServerRequest(BaseModel):
    id: Optional[str] = None
    name: str
    transport: str = "http"
    url: str = ""
    command: str = ""
    args: List[str] = []
    env: Dict[str, str] = {}
    env_vars: Dict[str, str] = {}
    auth_header: str = ""
    api_key: str = ""
    enabled: bool = True


class McpServerToggleRequest(BaseModel):
    enabled: bool


@app.get("/api/schedules")
async def list_schedules():
    if not os.path.isfile(STATE_DB_PATH):
        return {"schedules": [], "runs": []}
    try:
        with sqlite3.connect(STATE_DB_PATH) as conn:
            sched_rows = conn.execute(
                "SELECT id, skill_name, interval_minutes, enabled, webhook_token, provider, model, "
                "last_run_at, next_run_at, last_status, last_summary, created_at "
                "FROM skill_schedules ORDER BY created_at DESC"
            ).fetchall()
            run_rows = conn.execute(
                "SELECT id, schedule_id, skill_name, trigger_type, status, summary, started_at, finished_at "
                "FROM schedule_runs ORDER BY started_at DESC LIMIT 20"
            ).fetchall()
        schedules = [
            {
                "id": r[0],
                "skill_name": r[1],
                "interval_minutes": int(r[2]),
                "enabled": bool(r[3]),
                "webhook_token": (
                    f"****{r[4][-4:]}"
                    if r[4] and len(r[4]) > 4
                    else ("****" if r[4] else "")
                ),
                "provider": r[5],
                "model": r[6],
                "last_run_at": r[7],
                "next_run_at": r[8],
                "last_status": r[9] or "",
                "last_summary": r[10] or "",
                "created_at": r[11],
            }
            for r in sched_rows
        ]
        runs = [
            {
                "id": r[0],
                "schedule_id": r[1],
                "skill_name": r[2],
                "trigger_type": r[3],
                "status": r[4],
                "summary": r[5] or "",
                "started_at": r[6],
                "finished_at": r[7],
            }
            for r in run_rows
        ]
        return {"schedules": schedules, "runs": runs}
    except Exception:
        return {"schedules": [], "runs": []}


@app.post("/api/schedules")
async def upsert_schedule(request: ScheduleCreateRequest):
    skill = _load_skill_by_name(request.skill_name)
    if not skill:
        raise HTTPException(status_code=404, detail=f"Skill '{request.skill_name}' not found")
    safe_skill = skill["name"]
    interval_m = max(1, min(10080, int(request.interval_minutes)))
    now = time.time()
    next_at = now + interval_m * 60

    with sqlite3.connect(STATE_DB_PATH) as conn:
        existing = conn.execute(
            "SELECT id, webhook_token FROM skill_schedules WHERE skill_name = ?",
            (safe_skill,),
        ).fetchone()
        sched_id = existing[0] if existing else f"sched-{secrets.token_hex(6)}"
        token = existing[1] if existing else secrets.token_urlsafe(16)
        conn.execute(
            """
            INSERT OR REPLACE INTO skill_schedules
            (id, skill_name, interval_minutes, enabled, webhook_token, provider, model, last_run_at, next_run_at, last_status, last_summary, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT last_run_at FROM skill_schedules WHERE id = ?), NULL), ?, COALESCE((SELECT last_status FROM skill_schedules WHERE id = ?), ''), COALESCE((SELECT last_summary FROM skill_schedules WHERE id = ?), ''), COALESCE((SELECT created_at FROM skill_schedules WHERE id = ?), ?))
            """,
            (
                sched_id,
                safe_skill,
                interval_m,
                1 if request.enabled else 0,
                token,
                request.provider,
                request.model,
                sched_id,
                next_at if request.enabled else None,
                sched_id,
                sched_id,
                sched_id,
                now,
            ),
        )
        conn.commit()
    return {"status": "saved", "id": sched_id, "skill_name": safe_skill, "webhook_token": token}


@app.patch("/api/schedules/{schedule_id}")
async def update_schedule(schedule_id: str, request: ScheduleUpdateRequest):
    with sqlite3.connect(STATE_DB_PATH) as conn:
        row = conn.execute(
            "SELECT interval_minutes, enabled FROM skill_schedules WHERE id = ?",
            (schedule_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Schedule not found")
        interval_m = max(1, min(10080, int(request.interval_minutes))) if request.interval_minutes is not None else int(row[0])
        enabled = request.enabled if request.enabled is not None else bool(row[1])
        next_at = (time.time() + interval_m * 60) if enabled else None
        conn.execute(
            "UPDATE skill_schedules SET interval_minutes = ?, enabled = ?, next_run_at = ? WHERE id = ?",
            (interval_m, 1 if enabled else 0, next_at, schedule_id),
        )
        conn.commit()
    return {"status": "updated", "id": schedule_id, "enabled": enabled, "interval_minutes": interval_m}


@app.delete("/api/schedules/{schedule_id}")
async def delete_schedule(schedule_id: str):
    with sqlite3.connect(STATE_DB_PATH) as conn:
        conn.execute("DELETE FROM skill_schedules WHERE id = ?", (schedule_id,))
        conn.commit()
    return {"status": "deleted", "id": schedule_id}


@app.post("/api/schedules/{schedule_id}/trigger")
async def trigger_schedule_now(schedule_id: str):
    with sqlite3.connect(STATE_DB_PATH) as conn:
        row = conn.execute(
            "SELECT skill_name, provider, model FROM skill_schedules WHERE id = ?",
            (schedule_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Schedule not found")
    if agent and agent.running:
        raise HTTPException(status_code=409, detail="Manual agent run is currently active")
    asyncio.create_task(_execute_skill_background(row[0], row[1], row[2], trigger_type="manual_trigger", schedule_id=schedule_id))
    return {"status": "triggered", "skill_name": row[0]}


@app.post("/api/webhooks/skills/{skill_name}")
async def webhook_trigger_skill(
    skill_name: str,
    token: Optional[str] = Query(default=None),
    body: Optional[Dict[str, Any]] = Body(default=None),
):
    skill = _load_skill_by_name(skill_name)
    if not skill:
        raise HTTPException(status_code=404, detail=f"Skill '{skill_name}' not found")
    safe_skill = skill["name"]

    with sqlite3.connect(STATE_DB_PATH) as conn:
        row = conn.execute(
            "SELECT id, webhook_token, provider, model FROM skill_schedules WHERE skill_name = ?",
            (safe_skill,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=403, detail="No schedule configured for this skill")
    if not row[1] or not token or not secrets.compare_digest(token, row[1]):
        raise HTTPException(status_code=401, detail="Invalid or missing webhook token")
    sched_id, prov_s, mod_s = row[0], row[2], row[3]

    if agent and agent.running:
        raise HTTPException(status_code=409, detail="Manual agent run is currently active")
    asyncio.create_task(_execute_skill_background(safe_skill, prov_s, mod_s, trigger_type="webhook", schedule_id=sched_id))
    return {"status": "triggered", "skill_name": safe_skill}


@app.get("/api/mcp/servers")
async def get_mcp_servers():
    servers = _load_mcp_servers(enabled_only=False)
    for s in servers:
        raw_auth = str(s.pop("auth_header", "") or "").strip()
        has_env = bool(s.get("env"))
        s["has_auth"] = bool(raw_auth or has_env)
        if raw_auth:
            s["auth_hint"] = f"{raw_auth[:3]}…{raw_auth[-3:]}" if len(raw_auth) >= 12 else "••••"
        else:
            s["auth_hint"] = ""
        if s.get("env"):
            s["env"] = {k: "***" for k in s["env"].keys()}
    return {"servers": servers}


@app.post("/api/mcp/servers")
async def save_mcp_server(request: McpServerRequest):
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Server name is required")
    transport = request.transport.strip().lower()
    if transport not in ("http", "stdio"):
        raise HTTPException(status_code=400, detail="Transport must be 'http' or 'stdio'")
    if transport == "http" and not request.url.strip():
        raise HTTPException(status_code=400, detail="HTTP server URL is required")
    if transport == "stdio" and not request.command.strip():
        raise HTTPException(status_code=400, detail="Stdio command is required")

    srv_id = (request.id or "").strip() or f"mcp-{secrets.token_hex(5)}"
    now = time.time()
    raw_auth = (request.auth_header or request.api_key or "").strip()
    merged_env: Dict[str, str] = {}
    for src in (request.env or {}, request.env_vars or {}):
        for k, v in src.items():
            sk = str(k).strip()
            if sk:
                merged_env[sk] = str(v)

    with sqlite3.connect(STATE_DB_PATH) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO mcp_servers
            (id, name, transport, url, command, args_json, env_json, auth_header, enabled, tools_json, last_status, last_error, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT tools_json FROM mcp_servers WHERE id = ?), '[]'), COALESCE((SELECT last_status FROM mcp_servers WHERE id = ?), ''), COALESCE((SELECT last_error FROM mcp_servers WHERE id = ?), ''), COALESCE((SELECT created_at FROM mcp_servers WHERE id = ?), ?))
            """,
            (
                srv_id,
                name,
                transport,
                request.url.strip(),
                request.command.strip(),
                json.dumps(request.args or []),
                json.dumps(merged_env),
                raw_auth,
                1 if request.enabled else 0,
                srv_id,
                srv_id,
                srv_id,
                srv_id,
                now,
            ),
        )
        conn.commit()
    return {"status": "saved", "id": srv_id, "name": name, "has_auth": bool(raw_auth or merged_env)}


@app.patch("/api/mcp/servers/{server_id}")
async def toggle_mcp_server(server_id: str, request: McpServerToggleRequest):
    with sqlite3.connect(STATE_DB_PATH) as conn:
        cur = conn.execute(
            "UPDATE mcp_servers SET enabled = ? WHERE id = ?",
            (1 if request.enabled else 0, server_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="MCP server not found")
    return {"status": "updated", "id": server_id, "enabled": request.enabled}


@app.delete("/api/mcp/servers/{server_id}")
async def delete_mcp_server(server_id: str):
    with sqlite3.connect(STATE_DB_PATH) as conn:
        conn.execute("DELETE FROM mcp_servers WHERE id = ?", (server_id,))
        conn.commit()
    return {"status": "deleted", "id": server_id}


@app.post("/api/mcp/servers/{server_id}/test")
async def test_mcp_server(server_id: str):
    servers = _load_mcp_servers(enabled_only=False)
    srv = next((s for s in servers if s["id"] == server_id), None)
    if not srv:
        raise HTTPException(status_code=404, detail="MCP server not found")
    try:
        tools = await mcp_discover_tools(srv)
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "UPDATE mcp_servers SET tools_json = ?, last_status = 'connected', last_error = '' WHERE id = ?",
                (json.dumps(tools), server_id),
            )
            conn.commit()
        return {"status": "ok", "tools": tools}
    except Exception as exc:
        err_msg = _redact_mcp_secrets(str(exc), srv)[:300]
        with sqlite3.connect(STATE_DB_PATH) as conn:
            conn.execute(
                "UPDATE mcp_servers SET last_status = 'error', last_error = ? WHERE id = ?",
                (err_msg, server_id),
            )
            conn.commit()
        return {"status": "error", "tools": [], "error": err_msg}


@app.websocket("/ws/logs")
async def websocket_logs(websocket: WebSocket):
    await websocket.accept()
    active_websockets.append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        if websocket in active_websockets:
            active_websockets.remove(websocket)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)
