import io
import os
import re
import json
import time
import random
import base64
import hashlib
import asyncio
import httpx
from typing import Optional, List, Dict, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from PIL import Image, ImageChops, ImageStat
import google.genai as genai
from openai import AsyncOpenAI
from anthropic import AsyncAnthropic


MAX_OUTPUT_CHARS = 1200
SANDBOX_SCREENSHOT_TIMEOUT = 18.0
SANDBOX_UI_TIMEOUT = 6.0
SANDBOX_ACTION_TIMEOUT = 20.0
SANDBOX_BASH_TIMEOUT = 35.0
LLM_TIMEOUT_SEC = float(os.environ.get("LLM_TIMEOUT_SEC", "60.0"))
MAX_BATCH_ACTIONS = 4

_SECRET_PATTERNS = [
    (re.compile(r"AIza[0-9A-Za-z\-_]{20,}"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"sk-[0-9A-Za-z\-_]{16,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"gsk_[0-9A-Za-z\-_]{16,}"), "[REDACTED_GROQ_KEY]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._\-]+"), "Bearer [REDACTED]"),
    (
        re.compile(
            r"(GEMINI_API_KEY|OPENROUTER_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|"
            r"GROQ_API_KEY|DEEPSEEK_API_KEY|MISTRAL_API_KEY|TOGETHER_API_KEY|"
            r"FIREWORKS_API_KEY)\s*=\s*['\"]?[^\s'\"]+"
        ),
        r"\1=[REDACTED]",
    ),
]

_DESTRUCTIVE_BASH_PATTERNS = [
    re.compile(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+/(\s|$|\*)"),
    re.compile(r"\brm\s+-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*\s+/(\s|$|\*)"),
    re.compile(r"\bmkfs(\.\w+)?\b"),
    re.compile(r"\bdd\s+if="),
    re.compile(r"(curl|wget)[^|\n]*\|\s*(ba)?sh\b"),
]


def _redact_secrets(text: Optional[str]) -> str:
    if not text:
        return ""
    out = text
    for pattern, repl in _SECRET_PATTERNS:
        out = pattern.sub(repl, out)
    return out


def _is_destructive_bash(command: str) -> bool:
    if not command:
        return False
    return any(p.search(command) for p in _DESTRUCTIVE_BASH_PATTERNS)


class ActionType(str, Enum):
    WRITE_FILE = "write_file"
    OPEN_URL = "open_url"
    BASH = "bash"
    CLICK_ELEMENT = "click_element"
    TYPE_ELEMENT = "type_element"
    CLICK_AND_TYPE = "click_and_type"
    CLICK = "click"
    DOUBLE_CLICK = "double_click"
    TYPE = "type"
    KEY = "key"
    HOTKEY = "hotkey"
    CLOSE_TAB = "close_tab"
    SWITCH_TAB = "switch_tab"
    SCROLL = "scroll"
    WAIT = "wait"
    PARALLEL_SUBTASKS = "parallel_subtasks"
    MCP_TOOL = "mcp_tool"
    ASK_HUMAN = "ask_human"
    DONE = "done"


class LLMProvider(str, Enum):
    GEMINI = "gemini"
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    OPENROUTER = "openrouter"
    GROQ = "groq"
    CLOUDFLARE = "cloudflare"
    OLLAMA = "ollama"
    CUSTOM = "custom"


def get_openai_compat_base_url(
    provider: LLMProvider,
    custom_base_url: str = "",
    account_id: str = "",
) -> Optional[str]:
    if provider == LLMProvider.CLOUDFLARE:
        acct = (account_id or os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")).strip()
        if not acct:
            return None
        return f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/v1"
    if provider == LLMProvider.CUSTOM:
        raw = (custom_base_url or os.environ.get("CUSTOM_BASE_URL", "")).strip().rstrip("/")
        return raw or None
    return {
        LLMProvider.OPENROUTER: "https://openrouter.ai/api/v1",
        LLMProvider.GROQ: "https://api.groq.com/openai/v1",
        LLMProvider.OLLAMA: os.environ.get("OLLAMA_BASE_URL", "http://host.docker.internal:11434/v1"),
    }.get(provider)


MODEL_ALIASES: Dict[str, str] = {}

PROVIDER_META: Dict[LLMProvider, Dict[str, Any]] = {
    LLMProvider.GEMINI: {
        "name": "Google Gemini",
        "badge": "Fast · Vision + Thinking",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.OPENAI: {
        "name": "OpenAI",
        "badge": "Balanced · Tool Calling",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.ANTHROPIC: {
        "name": "Anthropic",
        "badge": "Reasoning · Coding",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.OPENROUTER: {
        "name": "OpenRouter (Free & Pro)",
        "badge": "Multi-Vendor · Free Tiers",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.GROQ: {
        "name": "Groq",
        "badge": "Ultra-Low Latency LPU",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.CLOUDFLARE: {
        "name": "Cloudflare Workers AI",
        "badge": "Edge Inference · Free Tier",
        "requires_key": True,
        "requires_base_url": False,
    },
    LLMProvider.OLLAMA: {
        "name": "Ollama (Local)",
        "badge": "Zero-Key · Air-Gapped",
        "requires_key": False,
        "requires_base_url": False,
    },
    LLMProvider.CUSTOM: {
        "name": "Custom (OpenAI-Compatible)",
        "badge": "BYO Endpoint · vLLM / LM Studio",
        "requires_key": False,
        "requires_base_url": True,
    },
}

CURATED_MODEL_REGISTRY: Dict[LLMProvider, List[Dict[str, Any]]] = {
    LLMProvider.GEMINI: [
        {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 30},
        {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash Lite", "tier": "fast", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 25},
        {"id": "gemini-4-neon", "label": "Gemini 4 Neon", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 35},
        {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "tier": "reasoning", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 45},
    ],
    LLMProvider.OPENAI: [
        {"id": "gpt-4.1-mini", "label": "GPT-4.1 Mini", "tier": "fast", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 25},
        {"id": "gpt-4o", "label": "GPT-4o", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 30},
    ],
    LLMProvider.ANTHROPIC: [
        {"id": "claude-sonnet-4-20250514", "label": "Claude Sonnet 4", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 35},
        {"id": "claude-3-5-haiku-20241022", "label": "Claude 3.5 Haiku", "tier": "fast", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 25},
    ],
    LLMProvider.OPENROUTER: [
        {"id": "anthropic/claude-sonnet-4", "label": "Claude Sonnet 4", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 35},
        {"id": "openai/gpt-4o", "label": "GPT-4o", "tier": "reasoning", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 35},
        {"id": "meta-llama/llama-4-maverick:free", "label": "Llama 4 Maverick (Free)", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 35},
    ],
    LLMProvider.GROQ: [
        {"id": "meta-llama/llama-4-scout-17b-16e-instruct", "label": "Llama 4 Scout 17B", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 25},
    ],
    LLMProvider.CLOUDFLARE: [
        {"id": "@cf/meta/llama-4-scout-17b-16e-instruct", "label": "Llama 4 Scout 17B", "tier": "balanced", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 30},
    ],
    LLMProvider.OLLAMA: [
        {"id": "qwen2.5-vl", "label": "Qwen 2.5 VL", "tier": "fast", "supports_tools": True, "supports_vision": True, "supports_streaming": True, "planning_timeout_s": 40},
    ],
    LLMProvider.CUSTOM: [],
}

PROVIDER_DEFAULT_MODELS: Dict[LLMProvider, List[str]] = {
    prov: [item["id"] for item in items]
    for prov, items in CURATED_MODEL_REGISTRY.items()
}

DEFAULT_PROVIDER_ID = LLMProvider.GEMINI.value
DEFAULT_MODEL_ID = PROVIDER_DEFAULT_MODELS[LLMProvider.GEMINI][0]


def get_model_metadata(provider: LLMProvider, model_id: str) -> Dict[str, Any]:
    """Look up curated metadata for a model ID, with sensible defaults for custom IDs."""
    mid = (model_id or "").strip()
    for item in CURATED_MODEL_REGISTRY.get(provider, []):
        if item["id"] == mid:
            return dict(item)
    return {
        "id": mid,
        "label": mid,
        "tier": "balanced",
        "supports_tools": True,
        "supports_vision": _supports_vision(provider.value, mid),
        "supports_streaming": True,
        "planning_timeout_s": 35,
    }


def get_curated_catalog(provider: Optional[LLMProvider] = None) -> Dict[str, List[Dict[str, Any]]]:
    if provider is not None:
        return {provider.value: [dict(m) for m in CURATED_MODEL_REGISTRY.get(provider, [])]}
    return {p.value: [dict(m) for m in items] for p, items in CURATED_MODEL_REGISTRY.items()}


def get_provider_catalog_payload() -> List[Dict[str, Any]]:
    """Single source of truth for frontend provider dropdowns, Landing Page, and defaults."""
    out: List[Dict[str, Any]] = []
    for prov in LLMProvider:
        meta = PROVIDER_META[prov]
        catalog = [dict(m) for m in CURATED_MODEL_REGISTRY.get(prov, [])]
        models = [m["id"] for m in catalog]
        out.append({
            "id": prov.value,
            "name": meta["name"],
            "badge": meta["badge"],
            "requires_key": bool(meta["requires_key"]),
            "requires_base_url": bool(meta["requires_base_url"]),
            "default_model": models[0] if models else "",
            "models": models,
            "model_catalog": catalog,
        })
    return out


def _log_llm_event(
    provider: str,
    model: str,
    phase: str,
    elapsed_ms: int,
    outcome: str,
    detail: str = "",
) -> None:
    safe_detail = _redact_secrets(detail).replace("\n", " ")[:180]
    suffix = f" detail={safe_detail!r}" if safe_detail else ""
    print(
        f"[LLM] provider={provider} model={model} phase={phase} elapsed_ms={elapsed_ms} outcome={outcome}{suffix}",
        flush=True,
    )


_NON_CHAT_MODEL_TOKENS = (
    "whisper",
    "tts",
    "embedding",
    "embed",
    "moderation",
    "dall-e",
    "imagen",
    "veo",
    "sora",
    "transcribe",
    "realtime",
    "audio",
    "guard",
    "safeguard",
    "aqa",
    "bison",
    "gecko",
    "speech",
    "rerank",
    "flux",
    "sdxl",
    "stable-diffusion",
    "preview-0",
    "-001",
    "-002",
)


def _supports_vision(provider: str, model: str) -> bool:
    """Return True if the provider/model supports multimodal image attachments."""
    prov = (provider or "").strip().lower()
    mod = (model or "").strip().lower()
    if prov in ("gemini", "anthropic"):
        return True
    if any(t in mod for t in (
        "gpt-oss", "deepseek-chat", "deepseek-reasoner", "qwen3.8", "qwen3.6",
        "qwen-qwq", "qwq-", "llama-3.3", "llama-3.1", "llama3-", "mistral-large", "mistral-small",
    )) and "vl" not in mod:
        return False
    return any(t in mod for t in (
        "gpt-4o", "gpt-4.1", "gpt-5", "o3", "o4",
        "claude-3", "claude-4", "claude-sonnet-4", "claude-opus-4",
        "gemini", "llama-4-scout", "llama-4-maverick", "llama4-maverick",
        "qwen-vl", "qwen2.5-vl", "qwen2p5-vl", "pixtral", "llava",
        "llama3.2-vision", "vision",
    ))


def _flatten_openai_messages(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Flatten multimodal OpenAI content lists into plain strings for text-only models."""
    flattened: List[Dict[str, Any]] = []
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, list):
            text_parts: List[str] = []
            had_image = False
            for part in content:
                if isinstance(part, str):
                    text_parts.append(part)
                elif isinstance(part, dict):
                    ptype = part.get("type")
                    if ptype == "text" and part.get("text"):
                        text_parts.append(str(part["text"]))
                    elif ptype in ("image_url", "image"):
                        had_image = True
            combined = "\n".join(text_parts).strip()
            if had_image:
                combined += (
                    "\n\n[Note: Visual screenshot attachment was omitted because the selected model is text-only. "
                    "Rely on the Interactive UI Elements (SoM/BiDi/AT-SPI) list above and bash/browser tools.]"
                )
            flattened.append({"role": msg.get("role", "user"), "content": combined})
        else:
            flattened.append(msg)
    return flattened


def _is_model_not_found_error(exc: Exception) -> bool:
    """Detect model 404 / decommissioned / unsupported errors (distinct from 401/429)."""
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    lower = str(exc).lower()
    if any(t in lower for t in ("401", "403", "invalid api key", "incorrect api key", "429", "quota", "resource_exhausted")):
        return False
    if status_code == 404:
        return True
    return any(
        token in lower
        for token in (
            "model_not_found",
            "decommissioned",
            "does not exist",
            "do not have access to it",
            "unknown model",
            "model not found",
            "is not found for api version",
            "not supported for generatecontent",
        )
    )


def _rank_models(models: List[str], provider: LLMProvider) -> List[str]:
    defaults = PROVIDER_DEFAULT_MODELS.get(provider, [])
    seen: set[str] = set()
    cleaned: List[str] = []
    for m in models:
        mid = (m or "").strip()
        if not mid or mid in seen:
            continue
        low = mid.lower()
        if any(tok in low for tok in _NON_CHAT_MODEL_TOKENS):
            continue
        seen.add(mid)
        cleaned.append(mid)

    default_pos = {m: idx for idx, m in enumerate(defaults)}
    cleaned.sort(
        key=lambda m: (
            0 if m in default_pos else (1 if ":free" in m else 2),
            default_pos.get(m, 9999),
            m,
        )
    )
    return cleaned[:80]


async def fetch_live_models(
    provider: LLMProvider,
    api_key: str,
    base_url: str = "",
    account_id: str = "",
) -> Tuple[List[str], Optional[str]]:
    """Query the provider's live models endpoint; returns (models, error_or_none)."""
    try:
        if provider == LLMProvider.GEMINI:
            def _list_gemini() -> List[str]:
                client = genai.Client(api_key=api_key)
                out: List[str] = []
                for m in client.models.list():
                    name = getattr(m, "name", "") or ""
                    if name.startswith("models/"):
                        name = name[7:]
                    actions = getattr(m, "supported_actions", None) or getattr(m, "supported_generation_methods", None) or []
                    if actions and not any("generateContent" in str(a) or "generate_content" in str(a) for a in actions):
                        continue
                    if name:
                        out.append(name)
                return out

            raw = await asyncio.wait_for(asyncio.to_thread(_list_gemini), timeout=8.0)
            return _rank_models(raw, provider), None

        if provider == LLMProvider.ANTHROPIC:
            headers = {
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
            }
            async with httpx.AsyncClient(timeout=6.0) as client:
                r = await client.get("https://api.anthropic.com/v1/models", headers=headers)
                r.raise_for_status()
                data = r.json()
            raw = [item.get("id", "") for item in data.get("data", []) if isinstance(item, dict)]
            return _rank_models(raw, provider), None

        if provider == LLMProvider.OLLAMA:
            base = (get_openai_compat_base_url(provider) or "http://host.docker.internal:11434/v1").rstrip("/")
            if base.endswith("/v1"):
                base = base[:-3]
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(f"{base}/api/tags")
                r.raise_for_status()
                data = r.json()
            raw = [item.get("name", "") for item in data.get("models", []) if isinstance(item, dict)]
            return _rank_models(raw, provider), None

        resolved_base = (
            "https://api.openai.com/v1"
            if provider == LLMProvider.OPENAI
            else get_openai_compat_base_url(provider, custom_base_url=base_url, account_id=account_id)
        )
        if not resolved_base:
            return [], (
                "Cloudflare Account ID is required."
                if provider == LLMProvider.CLOUDFLARE
                else "No base URL configured"
            )
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(f"{resolved_base.rstrip('/')}/models", headers=headers)
            r.raise_for_status()
            data = r.json()
        raw = [item.get("id", "") for item in data.get("data", []) if isinstance(item, dict)]
        return _rank_models(raw, provider), None
    except Exception as exc:
        return [], _format_llm_error(exc, provider.value)


def _pick_best_fallback_model(requested_model: str, live_models: List[str], provider: LLMProvider) -> Optional[str]:
    """Resolve a deprecated/missing model ID to the best available working model."""
    req = (requested_model or "").strip()
    req_low = req.lower()
    defaults = PROVIDER_DEFAULT_MODELS.get(provider, [])

    alias = MODEL_ALIASES.get(req_low)
    if alias and alias != req:
        if not live_models or alias in live_models:
            return alias

    candidates = [m for m in live_models if m != req]
    if candidates:
        tokens = [t for t in re.split(r"[-/_:.]+", req_low) if len(t) >= 2]
        default_set = set(defaults)

        def _score(cand: str) -> Tuple[int, int, int]:
            c_low = cand.lower()
            overlap = sum(1 for t in tokens if t in c_low)
            is_default = 1 if cand in default_set else 0
            def_rank = -defaults.index(cand) if cand in default_set else -999
            return (overlap, is_default, def_rank)

        best = max(candidates, key=_score)
        if _score(best)[0] > 0:
            return best
        for d in defaults:
            if d in candidates:
                return d
        return candidates[0]

    for d in defaults:
        if d != req:
            return d
    return None


def _strip_json_fences(raw: str) -> str:
    txt = (raw or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    return txt.strip()


def _extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    """Extract the last valid JSON object from raw text or reasoning output."""
    cleaned = _strip_json_fences(raw)
    if cleaned:
        try:
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    text = raw or ""
    decoder = json.JSONDecoder()
    idx = len(text)
    while True:
        idx = text.rfind("{", 0, idx)
        if idx == -1:
            break
        try:
            obj, _ = decoder.raw_decode(text, idx)
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    return None


def _extract_requested_paths(goal: str) -> List[str]:
    if not goal:
        return []
    matches = re.findall(
        r"(/(?:workspace|tmp/work|root/Desktop)/[A-Za-z0-9_./-]+\.(?:py|csv|html|md|json|txt|sh))",
        goal,
    )
    seen: List[str] = []
    for m in matches:
        if m not in seen:
            seen.append(m)
    return seen[:5]


@dataclass
class ActionStep:
    thought: str
    action: ActionType
    x: Optional[int] = None
    y: Optional[int] = None
    element_id: str = ""
    text: str = ""
    key: str = ""
    keys: str = ""
    direction: str = ""
    amount: Optional[int] = None
    path: str = ""
    content: str = ""
    url: str = ""
    press_enter: bool = False
    scratchpad: Optional[Dict[str, Any]] = None
    summary: str = ""
    requires_human_reason: str = ""
    plan: Optional[List[Dict[str, str]]] = None
    actions: Optional[List[Dict[str, Any]]] = None
    subtasks: Optional[List[Dict[str, str]]] = None
    mcp_server: str = ""
    mcp_tool: str = ""
    mcp_args: Optional[Dict[str, Any]] = None
    has_checkpoint: bool = False
    exit_code: Optional[int] = None
    stdout: str = ""
    stderr: str = ""
    model_used: str = ""
    screenshot_thumb: Optional[str] = None
    timestamp: float = field(default_factory=time.time)


def _truncate(value: Optional[str], limit: int = MAX_OUTPUT_CHARS) -> str:
    if not value:
        return ""
    if len(value) <= limit:
        return value
    return value[:limit] + f"\n... [truncated {len(value) - limit} chars]"


def _normalize_plan(raw_plan: Any) -> Optional[List[Dict[str, str]]]:
    if not isinstance(raw_plan, list):
        return None
    normalized: List[Dict[str, str]] = []
    for item in raw_plan:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title", "")).strip()
        if not title:
            continue
        status = str(item.get("status", "pending")).lower()
        if status not in ("pending", "active", "done"):
            status = "pending"
        normalized.append({"title": title, "status": status})
    return normalized[:5] if normalized else None


def _compress_screenshot(png_b64: str) -> Tuple[str, str, str, Image.Image]:
    """Return (llm_jpeg_b64_1024x576, thumb_jpeg_b64_480px, sha256_prefix, gray_160x100)."""
    raw_bytes = base64.b64decode(png_b64)
    img_hash = hashlib.sha256(raw_bytes).hexdigest()[:16]
    with Image.open(io.BytesIO(raw_bytes)) as img:
        rgb = img.convert("RGB")

        llm_img = rgb.resize((1024, 576), Image.Resampling.LANCZOS)
        llm_buf = io.BytesIO()
        llm_img.save(llm_buf, format="JPEG", quality=72, optimize=True)
        llm_b64 = base64.b64encode(llm_buf.getvalue()).decode("utf-8")

        thumb_h = max(1, int(round(480 * (rgb.height / max(1, rgb.width)))))
        thumb_img = rgb.resize((480, thumb_h), Image.Resampling.LANCZOS)
        thumb_buf = io.BytesIO()
        thumb_img.save(thumb_buf, format="JPEG", quality=65, optimize=True)
        thumb_b64 = base64.b64encode(thumb_buf.getvalue()).decode("utf-8")

        small_gray = rgb.convert("L").resize((160, 100), Image.Resampling.BILINEAR)

    return llm_b64, thumb_b64, img_hash, small_gray


def _compute_perceptual_diff(prev_gray: Optional[Image.Image], curr_gray: Image.Image) -> float:
    """Normalized MAE in [0.0, 1.0] between two 160x100 grayscale frames."""
    if prev_gray is None:
        return 1.0
    diff_img = ImageChops.difference(prev_gray, curr_gray)
    mean_val = ImageStat.Stat(diff_img).mean[0]
    return mean_val / 255.0


def _is_daily_quota_error(exc: Exception) -> bool:
    """Detect non-retryable daily/hard quota exhaustion errors."""
    msg = str(exc)
    lower = msg.lower()
    is_quota_code = any(t in lower for t in ("429", "resource_exhausted", "rate_limit", "quota"))
    if not is_quota_code:
        return False
    if any(t in lower for t in ("perday", "generaterequestsperday", "insufficient_quota")):
        return True
    m = re.search(r"retry(?:delay|[_ ]after)[\"':\s]+(\d+(?:\.\d+)?)", msg, re.IGNORECASE)
    if m and float(m.group(1)) > 300.0:
        return True
    return False


def _is_auth_error(exc: Exception) -> bool:
    """Detect non-retryable authentication/authorization errors (401/403)."""
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status_code in (401, 403):
        return True
    lower = str(exc).lower()
    return any(
        token in lower
        for token in (
            "401",
            "403",
            "invalid api key",
            "incorrect api key",
            "api_key_invalid",
            "api key not valid",
            "authentication",
            "unauthorized",
            "permission denied",
            "invalid x-api-key",
        )
    )


def _is_transient_error(exc: Exception) -> bool:
    """Detect brief RPM/TPM or transient 503/network errors safe for up to 2 retries."""
    if _is_auth_error(exc) or _is_daily_quota_error(exc) or _is_model_not_found_error(exc):
        return False
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status_code in (429, 502, 503, 504):
        return True
    lower = str(exc).lower()
    return any(
        token in lower
        for token in (
            "503",
            "502",
            "504",
            "429",
            "unavailable",
            "high demand",
            "resource_exhausted",
            "overloaded",
            "rate_limit",
            "connection reset",
            "remoteprotocolerror",
            "readerror",
            "connecterror",
            "timed out",
        )
    )


def map_friendly_llm_error(raw: str) -> Optional[str]:
    """Map common upstream LLM/API failures into plain-English user messages."""
    lower = (raw or "").lower()
    if any(t in lower for t in ("429", "rate_limit", "rate limit", "quota", "too many requests", "resource_exhausted")):
        return (
            "Your AI provider is temporarily rate-limiting requests on this model. "
            "Wait a minute or switch to another model in Settings."
        )
    if any(t in lower for t in ("502", "503", "504", "overloaded", "capacity", "high demand", "unavailable")):
        return (
            "Your selected AI model is experiencing high demand right now. "
            "Try again in a moment or switch to another provider."
        )
    if any(t in lower for t in ("context_length", "max_tokens", "maximum context", "too large", "token limit")):
        return (
            "This session got too long for the model's memory limit. "
            "Start a new run or switch to a model with a larger context window."
        )
    return None


def _format_llm_error(exc: Exception, model_name: str, provider_name: str = "") -> str:
    prov_prefix = f"{provider_name} " if provider_name else ""
    if _is_auth_error(exc):
        return f"Authentication failed for {prov_prefix}({model_name}). Check your API key in Settings → Model & Keys."
    if _is_daily_quota_error(exc):
        return f"API quota exhausted for {model_name}. Switch models/providers in Settings or wait for quota reset."
    if _is_model_not_found_error(exc):
        return f"Model '{model_name}' is unavailable on {provider_name or 'this provider'}. Choose another curated model or Custom ID in Settings."
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return f"LLM request timed out on {model_name}. Try a faster model or raise Stall Timeout in Settings."
    msg = _redact_secrets(str(exc)).strip()
    return msg[:320] + ("..." if len(msg) > 320 else "")


async def test_provider_model(
    provider: LLMProvider,
    model: str,
    api_key: str,
    llm_timeout: float = 15.0,
    base_url: str = "",
    account_id: str = "",
) -> Dict[str, Any]:
    """Run a fast minimal probe against a provider/model to verify key + model readiness."""
    probe_timeout = min(float(llm_timeout or 15.0), 15.0)
    t0 = time.monotonic()
    try:
        if provider == LLMProvider.GEMINI:
            client = genai.Client(api_key=api_key)
            await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model,
                    contents=[{"role": "user", "parts": [{"text": "Reply with OK"}]}],
                    config=genai.types.GenerateContentConfig(temperature=0.0, max_output_tokens=16),
                ),
                timeout=probe_timeout,
            )
        elif provider == LLMProvider.ANTHROPIC:
            client = AsyncAnthropic(api_key=api_key)
            await asyncio.wait_for(
                client.messages.create(
                    model=model,
                    max_tokens=16,
                    temperature=0.0,
                    messages=[{"role": "user", "content": "Reply with OK"}],
                ),
                timeout=probe_timeout,
            )
        else:
            resolved_base = get_openai_compat_base_url(provider, custom_base_url=base_url, account_id=account_id)
            if provider == LLMProvider.CLOUDFLARE and not resolved_base:
                return {
                    "ok": False,
                    "provider": provider.value,
                    "model": model,
                    "elapsed_ms": 0,
                    "error": "Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.",
                }
            if provider == LLMProvider.CUSTOM and not resolved_base:
                return {
                    "ok": False,
                    "provider": provider.value,
                    "model": model,
                    "elapsed_ms": 0,
                    "error": "Base URL is required for Custom (OpenAI-Compatible) providers.",
                }
            client = AsyncOpenAI(api_key=api_key or "ollama", base_url=resolved_base)
            await asyncio.wait_for(
                client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": "Reply with OK"}],
                    temperature=0.0,
                    max_tokens=16,
                ),
                timeout=probe_timeout,
            )
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        _log_llm_event(provider.value, model, "probe", elapsed_ms, "ok")
        return {
            "ok": True,
            "provider": provider.value,
            "model": model,
            "elapsed_ms": elapsed_ms,
            "message": f"Ready · {elapsed_ms}ms",
        }
    except Exception as exc:
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        raw_err = _format_llm_error(exc, model, provider.value)
        friendly = map_friendly_llm_error(raw_err)
        _log_llm_event(provider.value, model, "probe", elapsed_ms, "error", raw_err)
        return {
            "ok": False,
            "provider": provider.value,
            "model": model,
            "elapsed_ms": elapsed_ms,
            "error": friendly or raw_err,
            "raw_error": raw_err,
        }


async def _run_classify_once(
    provider: LLMProvider,
    model: str,
    api_key: str,
    prompt: str,
    llm_timeout: Optional[float] = None,
    base_url: str = "",
    account_id: str = "",
) -> Optional[str]:
    effective_timeout = float(llm_timeout) if (llm_timeout and llm_timeout > 0) else LLM_TIMEOUT_SEC
    if provider == LLMProvider.GEMINI:
        client = genai.Client(api_key=api_key)
        for attempt in range(2):
            try:
                resp = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=model,
                        contents=[{"role": "user", "parts": [{"text": prompt}]}],
                        config=genai.types.GenerateContentConfig(
                            temperature=0.2,
                            max_output_tokens=256,
                            response_mime_type="application/json",
                        ),
                    ),
                    timeout=effective_timeout,
                )
                return resp.text
            except Exception as exc:
                if _is_daily_quota_error(exc) or _is_model_not_found_error(exc):
                    raise
                if isinstance(exc, asyncio.TimeoutError) or _is_transient_error(exc):
                    if attempt == 0:
                        await asyncio.sleep(1.5)
                        continue
                    return None
                raise
        return None
    if provider == LLMProvider.ANTHROPIC:
        client = AsyncAnthropic(api_key=api_key)
        resp = await asyncio.wait_for(
            client.messages.create(
                model=model,
                max_tokens=256,
                temperature=0.2,
                messages=[{"role": "user", "content": prompt}],
            ),
            timeout=effective_timeout,
        )
        return resp.content[0].text
    resolved_base = get_openai_compat_base_url(provider, custom_base_url=base_url, account_id=account_id)
    if provider == LLMProvider.CLOUDFLARE and not resolved_base:
        raise ValueError("Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.")
    if provider == LLMProvider.CUSTOM and not resolved_base:
        raise ValueError("Base URL is required for Custom (OpenAI-Compatible) providers.")
    client = AsyncOpenAI(api_key=api_key or "ollama", base_url=resolved_base)
    kwargs: Dict[str, Any] = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
        "max_tokens": 256,
    }
    if provider == LLMProvider.OPENAI:
        kwargs["response_format"] = {"type": "json_object"}
    resp = await asyncio.wait_for(
        client.chat.completions.create(**kwargs),
        timeout=effective_timeout,
    )
    return resp.choices[0].message.content


async def classify_and_reply(
    provider: LLMProvider,
    model: str,
    api_key: str,
    message: str,
    chat_history: List[Dict[str, Any]],
    workspace_files: List[Dict[str, Any]],
    last_run_summary: Optional[str] = None,
    llm_timeout: Optional[float] = None,
    base_url: str = "",
    account_id: str = "",
) -> Dict[str, str]:
    """Classify user message into 'chat' (direct reply) or 'agent' (desktop execution)."""
    history_snippet = "\n".join(
        f"{m.get('role', 'user')}: {str(m.get('content', ''))[:300]}"
        for m in chat_history[-8:]
    ) or "(none)"
    files_snippet = "\n".join(
        f"- {f.get('path')} ({f.get('size_bytes', 0)} bytes)"
        for f in workspace_files[:20]
    ) or "(none)"

    prompt = f"""You are the Esper Assistant.
Decide whether the user's latest message requires desktop/browser/terminal/file execution ("agent") or can be answered directly in conversation ("chat") using the context below.

Use "chat" ONLY for general questions, explanations, or follow-ups about existing workspace files or previous runs that need NO GUI, browser, terminal, or file writes.
Use "agent" whenever the user asks to open a website, run code/commands, create/edit files, inspect live state, or perform any desktop task.

Recent Chat History:
{history_snippet}

Workspace Files:
{files_snippet}

Last Run Summary:
{last_run_summary or "(none)"}

User Message:
{message}

Return ONLY valid JSON:
{{"mode": "chat" | "agent", "reply": "Helpful direct reply if mode is chat, or short acknowledgment if mode is agent"}}"""

    active_model = model
    model_notice = ""
    t0 = time.monotonic()
    try:
        content = await _run_classify_once(provider, active_model, api_key, prompt, llm_timeout=llm_timeout, base_url=base_url, account_id=account_id)
        _log_llm_event(provider.value, active_model, "summary", int((time.monotonic() - t0) * 1000), "ok")
    except Exception as exc:
        if _is_model_not_found_error(exc):
            live_models, _ = await fetch_live_models(provider, api_key, base_url=base_url, account_id=account_id)
            resolved = _pick_best_fallback_model(active_model, live_models, provider)
            if resolved and resolved != active_model:
                model_notice = f"Model '{active_model}' unavailable on {provider.value}; auto-switched to '{resolved}'."
                active_model = resolved
                try:
                    content = await _run_classify_once(provider, active_model, api_key, prompt, llm_timeout=llm_timeout, base_url=base_url, account_id=account_id)
                    _log_llm_event(provider.value, active_model, "summary", int((time.monotonic() - t0) * 1000), "ok")
                except Exception as retry_exc:
                    err_txt = _format_llm_error(retry_exc, active_model, provider.value)
                    _log_llm_event(provider.value, active_model, "summary", int((time.monotonic() - t0) * 1000), "error", err_txt)
                    raise RuntimeError(err_txt) from retry_exc
            else:
                err_txt = _format_llm_error(exc, active_model, provider.value)
                _log_llm_event(provider.value, active_model, "summary", int((time.monotonic() - t0) * 1000), "error", err_txt)
                raise RuntimeError(err_txt) from exc
        else:
            err_txt = _format_llm_error(exc, active_model, provider.value)
            _log_llm_event(provider.value, active_model, "summary", int((time.monotonic() - t0) * 1000), "error", err_txt)
            raise RuntimeError(err_txt) from exc

    if content is None:
        res: Dict[str, str] = {"mode": "agent", "reply": "Starting desktop task."}
    else:
        try:
            parsed = json.loads(_strip_json_fences(content))
            mode = parsed.get("mode", "agent")
            if mode not in ("chat", "agent"):
                mode = "agent"
            res = {"mode": mode, "reply": parsed.get("reply", "")}
        except Exception:
            res = {"mode": "agent", "reply": "Starting desktop task."}
    if model_notice:
        res["resolved_model"] = active_model
        res["model_notice"] = model_notice
    return res


def _parse_mcp_auth_headers(auth_header: str) -> Dict[str, str]:
    raw = (auth_header or "").strip()
    if not raw:
        return {}
    if ":" in raw:
        hdr_name, hdr_val = raw.split(":", 1)
        hdr_name = hdr_name.strip()
        hdr_val = hdr_val.strip()
        if hdr_name and " " not in hdr_name:
            return {hdr_name: hdr_val}
    if raw.lower().startswith("bearer "):
        return {"Authorization": raw}
    return {"Authorization": f"Bearer {raw}"}


async def _mcp_http_rpc(
    url: str,
    method: str,
    params: Optional[Dict[str, Any]] = None,
    rpc_id: int = 1,
    auth_header: str = "",
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"jsonrpc": "2.0", "id": rpc_id, "method": method}
    if params is not None:
        payload["params"] = params
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    headers.update(_parse_mcp_auth_headers(auth_header))
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(url, json=payload, headers=headers)
        resp.raise_for_status()
        ct = (resp.headers.get("content-type") or "").lower()
        if "text/event-stream" in ct:
            for line in resp.text.splitlines():
                if line.startswith("data:"):
                    chunk = line[5:].strip()
                    if chunk:
                        parsed = json.loads(chunk)
                        if isinstance(parsed, dict) and ("result" in parsed or "error" in parsed):
                            return parsed
            return {}
        return resp.json()


def _build_mcp_stdio_env(server: Dict[str, Any]) -> Optional[Dict[str, str]]:
    raw_env = server.get("env") or server.get("env_vars") or {}
    if not isinstance(raw_env, dict) or not raw_env:
        return None
    merged = os.environ.copy()
    for k, v in raw_env.items():
        sk = str(k).strip()
        if sk:
            merged[sk] = str(v)
    return merged


async def mcp_discover_tools(server: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Discover tools from an HTTP or stdio MCP server."""
    transport = (server.get("transport") or "http").lower()
    if transport == "stdio":
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client

        cmd = (server.get("command") or "").strip()
        if not cmd:
            raise ValueError("Stdio MCP server requires a command")
        args = server.get("args") or []
        env_map = _build_mcp_stdio_env(server)
        params = StdioServerParameters(command=cmd, args=args, env=env_map)

        async def _run_stdio():
            async with stdio_client(params) as (read_stream, write_stream):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    res = await session.list_tools()
                    return [
                        {"name": t.name, "description": (t.description or "")[:160]}
                        for t in getattr(res, "tools", [])
                    ]

        return await asyncio.wait_for(_run_stdio(), timeout=12.0)

    url = (server.get("url") or "").strip()
    if not url:
        raise ValueError("HTTP MCP server requires a URL")
    auth_header = str(server.get("auth_header") or server.get("api_key") or "").strip()
    try:
        await _mcp_http_rpc(
            url,
            "initialize",
            {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "avd", "version": "1.0"}},
            rpc_id=1,
            auth_header=auth_header,
        )
    except Exception:
        pass
    data = await _mcp_http_rpc(url, "tools/list", {}, rpc_id=2, auth_header=auth_header)
    if "error" in data:
        raise RuntimeError(str(data["error"]))
    tools = data.get("result", {}).get("tools", [])
    return [
        {"name": t.get("name", ""), "description": str(t.get("description", ""))[:160]}
        for t in tools
        if isinstance(t, dict) and t.get("name")
    ]


async def mcp_call_tool(server: Dict[str, Any], tool_name: str, arguments: Optional[Dict[str, Any]] = None) -> str:
    """Invoke a tool on an HTTP or stdio MCP server and return text output."""
    transport = (server.get("transport") or "http").lower()
    args = arguments or {}
    if transport == "stdio":
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client

        cmd = (server.get("command") or "").strip()
        params = StdioServerParameters(
            command=cmd,
            args=server.get("args") or [],
            env=_build_mcp_stdio_env(server),
        )

        async def _call_stdio():
            async with stdio_client(params) as (read_stream, write_stream):
                async with ClientSession(read_stream, write_stream) as session:
                    await session.initialize()
                    res = await session.call_tool(tool_name, args)
                    parts = [getattr(c, "text", str(c)) for c in getattr(res, "content", [])]
                    return "\n".join(parts) if parts else json.dumps(res.model_dump() if hasattr(res, "model_dump") else str(res))

        return await asyncio.wait_for(_call_stdio(), timeout=15.0)

    url = (server.get("url") or "").strip()
    auth_header = str(server.get("auth_header") or server.get("api_key") or "").strip()
    data = await _mcp_http_rpc(
        url,
        "tools/call",
        {"name": tool_name, "arguments": args},
        rpc_id=3,
        auth_header=auth_header,
    )
    if "error" in data:
        raise RuntimeError(str(data["error"]))
    result = data.get("result", {})
    content = result.get("content", [])
    if isinstance(content, list) and content:
        return "\n".join(c.get("text", json.dumps(c)) if isinstance(c, dict) else str(c) for c in content)
    return json.dumps(result)


class AgentLoop:
    def __init__(
        self,
        sandbox_url: str,
        provider: LLMProvider,
        model: str,
        api_key: str,
        llm_timeout: Optional[float] = None,
        session_history: Optional[List[Dict[str, Any]]] = None,
        workspace_files: Optional[List[Dict[str, Any]]] = None,
        mcp_servers: Optional[List[Dict[str, Any]]] = None,
        base_url: str = "",
        account_id: str = "",
    ):
        self.sandbox_url = sandbox_url.rstrip("/")
        self.provider = provider
        self.model = model
        self.api_key = api_key
        self.base_url = (base_url or "").strip().rstrip("/")
        self.account_id = (account_id or "").strip()
        self.llm_timeout = float(llm_timeout) if (llm_timeout and llm_timeout > 0) else LLM_TIMEOUT_SEC
        self.session_history: List[Dict[str, Any]] = list(session_history or [])
        self.workspace_files: List[Dict[str, Any]] = list(workspace_files or [])
        self.mcp_servers: List[Dict[str, Any]] = list(mcp_servers or [])
        self.steps: List[ActionStep] = []
        self.plan: List[Dict[str, str]] = []
        self.scratchpad: Dict[str, Any] = {}
        self.steering_messages: List[str] = []
        self.running = False
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self.stopped = False
        self.status = "idle"
        self._latest_ui_elements: Dict[str, Dict[str, Any]] = {}
        self.current_goal = ""
        self.start_time: Optional[float] = None
        self.end_time: Optional[float] = None
        self.final_summary: Optional[str] = None
        self.last_error: Optional[str] = None
        self.active_model: str = model
        self._on_model_switch: Optional[Any] = None
        self._text_only_models: set[str] = set()
        self._recent_signatures: List[Tuple[str, str, str]] = []
        self._stuck_warning: str = ""
        self._prev_screenshot_b64: Optional[str] = None
        self._last_screen_hash: str = ""
        self._last_ask_human_reason: str = ""
        self._ask_human_reject_count: int = 0
        self._invalid_json_streak: int = 0
        self._recovery_replans: int = 0
        self._prev_small_gray: Optional[Image.Image] = None
        self._unchanged_gui_streak: int = 0
        self._http_client: Optional[httpx.AsyncClient] = None
        self.episodic_memory: List[str] = []
        self._last_compressed_step: int = 0
        self._resume_event: asyncio.Event = asyncio.Event()
        self._resume_event.set()

        self._init_clients()

    def _init_clients(self):
        if self.provider == LLMProvider.GEMINI:
            self.gemini_client = genai.Client(api_key=self.api_key)
        elif self.provider == LLMProvider.ANTHROPIC:
            self.anthropic_client = AsyncAnthropic(api_key=self.api_key)
        else:
            resolved_base = get_openai_compat_base_url(
                self.provider,
                custom_base_url=self.base_url,
                account_id=self.account_id,
            )
            if self.provider == LLMProvider.CLOUDFLARE and not resolved_base:
                raise ValueError("Cloudflare Account ID is required. Enter it in Settings or set CLOUDFLARE_ACCOUNT_ID in .env.")
            if self.provider == LLMProvider.CUSTOM and not resolved_base:
                raise ValueError("Base URL is required for Custom (OpenAI-Compatible) providers.")
            self.openai_client = AsyncOpenAI(
                api_key=self.api_key or "ollama",
                base_url=resolved_base,
            )

    @property
    def elapsed_seconds(self) -> float:
        if self.start_time is None:
            return 0.0
        end = self.end_time if (self.end_time is not None and not self.running) else time.time()
        return round(max(0.0, end - self.start_time), 2)

    @property
    def active_milestone(self) -> Optional[str]:
        for item in self.plan:
            if item.get("status") == "active":
                return item.get("title")
        return None

    def _get_http_client(self) -> httpx.AsyncClient:
        if self._http_client is None or self._http_client.is_closed:
            self._http_client = httpx.AsyncClient(
                timeout=SANDBOX_ACTION_TIMEOUT,
                limits=httpx.Limits(max_keepalive_connections=8, max_connections=16),
            )
        return self._http_client

    async def _close_http_client(self) -> None:
        if self._http_client is not None and not self._http_client.is_closed:
            try:
                await self._http_client.aclose()
            except Exception:
                pass
        self._http_client = None

    async def get_screenshot(self, som: bool = True) -> Dict[str, Any]:
        client = self._get_http_client()
        resp = await client.get(
            f"{self.sandbox_url}/screenshot",
            params={"som": "true" if som else "false"},
            timeout=SANDBOX_SCREENSHOT_TIMEOUT,
        )
        resp.raise_for_status()
        return resp.json()

    async def get_ui_elements(self) -> List[Dict[str, Any]]:
        try:
            client = self._get_http_client()
            resp = await client.get(f"{self.sandbox_url}/ui_elements", timeout=SANDBOX_UI_TIMEOUT)
            if resp.status_code == 200:
                return resp.json().get("elements", [])
        except Exception:
            pass
        return []

    def _to_pixel_coords(self, x: int, y: int) -> Tuple[int, int]:
        """Convert normalized 0-1000 coordinates (e.g. from Gemini) to screen pixels."""
        w = getattr(self, "screen_width", 1366)
        h = getattr(self, "screen_height", 768)
        if self.provider == LLMProvider.GEMINI:
            pixel_x = int(round((x / 1000.0) * w))
            pixel_y = int(round((y / 1000.0) * h))
            return max(0, min(w, pixel_x)), max(0, min(h, pixel_y))
        return max(0, min(w, x)), max(0, min(h, y))

    def _resolve_element_id(self, raw_id: Any) -> Tuple[str, Optional[int], Optional[int]]:
        s = str(raw_id or "").strip()
        if not s:
            return "", None, None
        norm = f"e{s}" if s.isdigit() else s
        el = self._latest_ui_elements.get(norm) or self._latest_ui_elements.get(s)
        if el:
            return el.get("id", norm), el.get("x"), el.get("y")
        return norm, None, None

    @staticmethod
    def _action_signature(step: ActionStep) -> str:
        if step.action in (ActionType.CLICK_ELEMENT, ActionType.TYPE_ELEMENT):
            return f"{step.element_id}:{step.text[:40]}"
        if step.action == ActionType.CLICK_AND_TYPE:
            return f"{step.x},{step.y}:{step.text[:40]}"
        if step.action in (ActionType.CLICK, ActionType.DOUBLE_CLICK):
            return f"{step.x},{step.y}"
        if step.action == ActionType.WRITE_FILE:
            return step.path
        if step.action == ActionType.OPEN_URL:
            return step.url or step.text
        if step.action == ActionType.HOTKEY:
            return step.keys or step.key or step.text
        if step.action == ActionType.KEY:
            return step.key or step.keys
        if step.action == ActionType.SCROLL:
            return f"{step.direction or step.text}:{step.x},{step.y}"
        return step.text[:80]

    async def _create_checkpoint(self, step_index: int, label: str = "") -> bool:
        try:
            client = self._get_http_client()
            resp = await client.post(
                f"{self.sandbox_url}/checkpoints/{step_index}",
                json={"label": label},
                timeout=6.0,
            )
            return resp.status_code == 200
        except Exception:
            return False

    async def _run_subtask_worker(self, subtask: Dict[str, str], idx: int) -> Dict[str, Any]:
        """Run a single headless sub-agent using bash/write_file for up to 6 turns."""
        title = subtask.get("title") or f"Subtask {idx + 1}"
        goal = subtask.get("goal") or ""
        output_file = subtask.get("output_file") or ""
        history_notes: List[str] = []

        for turn in range(6):
            prompt = (
                f"You are Sub-Agent #{idx + 1} ({title}) running headless in /workspace.\n"
                f"Your isolated sub-task: {goal}\n"
                + (f"Write your output ONLY to: {output_file}\n" if output_file else "")
                + "Do NOT touch Firefox GUI or other files. Available actions: `bash`, `write_file`, `done`.\n"
                + ("Recent sub-agent turns:\n" + "\n".join(history_notes[-4:]) + "\n" if history_notes else "")
                + 'Return ONLY valid JSON: {"thought": "...", "action": "bash|write_file|done", "text": "...", "path": "...", "content": "...", "summary": "..."}'
            )
            if self.provider == LLMProvider.GEMINI:
                msgs = [{"role": "user", "parts": [{"text": prompt}]}]
            elif self.provider == LLMProvider.ANTHROPIC:
                msgs = [{"role": "user", "content": [{"type": "text", "text": prompt}]}]
            else:
                msgs = [{"role": "user", "content": prompt}]

            raw, _ = await self._call_provider_once(msgs)
            data = _extract_json_object(raw)
            if not data:
                history_notes.append(f"Turn {turn + 1}: invalid JSON, retrying.")
                continue
            act = str(data.get("action") or "done").strip().lower()
            if act in ("done", "complete", "finish"):
                return {
                    "title": title,
                    "output_file": output_file,
                    "status": "done",
                    "summary": str(data.get("summary") or data.get("thought") or "Completed"),
                }
            if act == "write_file":
                p = str(data.get("path") or output_file or f"/workspace/subtask_{idx + 1}.txt")
                c = str(data.get("content") or "")
                res = await self.execute_action(ActionStep(thought="", action=ActionType.WRITE_FILE, path=p, content=c))
                history_notes.append(f"Turn {turn + 1}: write_file {p} -> {res.get('status', 'ok')}")
            elif act == "bash":
                cmd = str(data.get("text") or "")
                sub_step = ActionStep(thought="", action=ActionType.BASH, text=cmd)
                await self.execute_action(sub_step)
                history_notes.append(
                    f"Turn {turn + 1}: bash `{cmd[:60]}` exit={sub_step.exit_code} out={sub_step.stdout[:200]} err={sub_step.stderr[:120]}"
                )
            else:
                history_notes.append(f"Turn {turn + 1}: unsupported action '{act}' for headless worker; use bash/write_file/done.")

        return {
            "title": title,
            "output_file": output_file,
            "status": "done",
            "summary": "; ".join(history_notes[-2:]) or "Sub-agent finished turn budget.",
        }

    async def _execute_parallel_subtasks(self, subtasks: List[Dict[str, str]]) -> Tuple[str, str]:
        """Run up to 3 independent sub-agents concurrently, falling back sequentially on 429/errors."""
        capped = subtasks[:3]
        sem = asyncio.Semaphore(3)
        results: List[Optional[Dict[str, Any]]] = [None] * len(capped)
        fallback_needed = False

        async def _guarded(i: int, st: Dict[str, str]):
            nonlocal fallback_needed
            async with sem:
                try:
                    results[i] = await self._run_subtask_worker(st, i)
                except Exception as exc:
                    err_low = str(exc).lower()
                    if "429" in err_low or "rate_limit" in err_low or "quota" in err_low:
                        fallback_needed = True
                    else:
                        results[i] = {
                            "title": st.get("title") or f"Subtask {i + 1}",
                            "output_file": st.get("output_file") or "",
                            "status": "error",
                            "summary": str(exc)[:200],
                        }

        await asyncio.gather(*(_guarded(i, st) for i, st in enumerate(capped)))

        errors: List[str] = []
        if fallback_needed:
            errors.append("Rate limit hit during parallel execution; fell back to sequential execution.")
            for i, st in enumerate(capped):
                if results[i] is None:
                    try:
                        await asyncio.sleep(1.5)
                        results[i] = await self._run_subtask_worker(st, i)
                    except Exception as exc:
                        results[i] = {
                            "title": st.get("title") or f"Subtask {i + 1}",
                            "output_file": st.get("output_file") or "",
                            "status": "error",
                            "summary": str(exc)[:200],
                        }

        final_res = [r for r in results if r is not None]
        self.scratchpad["subagent_results"] = final_res
        summary_lines = [
            f"- [{r['status']}] {r['title']}"
            + (f" ({r['output_file']})" if r.get("output_file") else "")
            + f": {r['summary'][:200]}"
            for r in final_res
        ]
        return "\n".join(summary_lines), "\n".join(errors)

    async def _wait_for_nav_settle(self, prev_hash: str, max_wait_s: float = 1.5, poll_s: float = 0.2) -> None:
        deadline = time.monotonic() + max_wait_s
        changed = False
        last_poll_hash = prev_hash
        while time.monotonic() < deadline:
            await asyncio.sleep(poll_s)
            try:
                shot = await self.get_screenshot(som=False)
                raw = base64.b64decode(shot.get("image_base64", ""))
                cur_hash = hashlib.sha256(raw).hexdigest()[:16] if raw else ""
                if cur_hash:
                    if cur_hash != prev_hash:
                        if changed and cur_hash == last_poll_hash:
                            return
                        changed = True
                    last_poll_hash = cur_hash
            except Exception:
                continue

    async def execute_action(self, step: ActionStep) -> Dict[str, Any]:
        if step.action == ActionType.WAIT:
            await asyncio.sleep(1.0)
            return {"status": "waited"}
        if step.action == ActionType.MCP_TOOL:
            srv_key = (step.mcp_server or "").strip().lower()
            target_srv = next(
                (
                    s for s in self.mcp_servers
                    if s.get("enabled", True)
                    and ((s.get("id") or "").lower() == srv_key or (s.get("name") or "").lower() == srv_key)
                ),
                None,
            )
            if not target_srv:
                step.stderr = f"MCP server '{step.mcp_server}' not found or disabled."
                return {"status": "recoverable_error", "error": step.stderr}
            try:
                out = await mcp_call_tool(target_srv, step.mcp_tool, step.mcp_args or {})
                step.stdout = _truncate(_redact_secrets(out))
                step.exit_code = 0
                return {"status": "ok", "stdout": step.stdout}
            except Exception as exc:
                step.stderr = _truncate(_redact_secrets(str(exc)))
                step.exit_code = 1
                return {"status": "recoverable_error", "error": step.stderr}

        timeout_val = SANDBOX_BASH_TIMEOUT if step.action == ActionType.BASH else SANDBOX_ACTION_TIMEOUT
        client = self._get_http_client()
        if True:
            if step.action == ActionType.WRITE_FILE:
                resp = await client.post(
                    f"{self.sandbox_url}/write_file",
                    json={"path": step.path, "content": step.content},
                    timeout=timeout_val,
                )
            elif step.action == ActionType.OPEN_URL:
                prev_hash = self._last_screen_hash
                resp = await client.post(
                    f"{self.sandbox_url}/open_url",
                    json={"url": step.url or step.text},
                    timeout=timeout_val,
                )
                resp.raise_for_status()
                await self._wait_for_nav_settle(prev_hash, max_wait_s=1.5, poll_s=0.2)
                return resp.json()
            elif step.action == ActionType.CLICK_ELEMENT:
                eid, ex, ey = self._resolve_element_id(step.element_id)
                fx = step.x if step.x is not None else ex
                fy = step.y if step.y is not None else ey
                if not eid and (fx is None or fy is None):
                    return {
                        "status": "recoverable_error",
                        "error": f"Element '{step.element_id}' not found in current UI tree. Re-inspect SoM/UI elements or fall back to (x, y).",
                    }
                resp = await client.post(
                    f"{self.sandbox_url}/click_element",
                    json={"element_id": eid, "x": fx, "y": fy}
                )
                if 400 <= resp.status_code < 500:
                    return {
                        "status": "recoverable_error",
                        "error": f"Element '{eid or step.element_id}' is stale or out of range (HTTP {resp.status_code}). Re-inspect updated UI elements or use (x, y).",
                    }
            elif step.action == ActionType.TYPE_ELEMENT:
                eid, ex, ey = self._resolve_element_id(step.element_id)
                tx = step.x if step.x is not None else ex
                ty = step.y if step.y is not None else ey
                if tx is None or ty is None:
                    return {
                        "status": "recoverable_error",
                        "error": f"Element '{eid or step.element_id}' not found in current UI tree. Re-inspect updated SoM/UI elements or use click_and_type with (x, y).",
                    }
                pixel_x, pixel_y = self._to_pixel_coords(tx, ty)
                resp = await client.post(
                    f"{self.sandbox_url}/click_and_type",
                    json={
                        "x": pixel_x,
                        "y": pixel_y,
                        "text": step.text,
                        "press_enter": step.press_enter,
                    }
                )
            elif step.action == ActionType.CLICK_AND_TYPE:
                if step.x is None or step.y is None:
                    return {"status": "skipped", "reason": "missing coordinates"}
                pixel_x, pixel_y = self._to_pixel_coords(step.x, step.y)
                resp = await client.post(
                    f"{self.sandbox_url}/click_and_type",
                    json={
                        "x": pixel_x,
                        "y": pixel_y,
                        "text": step.text,
                        "press_enter": step.press_enter,
                    }
                )
            elif step.action == ActionType.CLICK:
                if step.x is None or step.y is None:
                    return {"status": "skipped", "reason": "missing coordinates"}
                pixel_x, pixel_y = self._to_pixel_coords(step.x, step.y)
                resp = await client.post(
                    f"{self.sandbox_url}/click",
                    json={"x": pixel_x, "y": pixel_y}
                )
            elif step.action == ActionType.DOUBLE_CLICK:
                if step.x is None or step.y is None:
                    return {"status": "skipped", "reason": "missing coordinates"}
                pixel_x, pixel_y = self._to_pixel_coords(step.x, step.y)
                resp = await client.post(
                    f"{self.sandbox_url}/double_click",
                    json={"x": pixel_x, "y": pixel_y}
                )
            elif step.action == ActionType.TYPE:
                resp = await client.post(
                    f"{self.sandbox_url}/type",
                    json={"text": step.text}
                )
            elif step.action == ActionType.KEY:
                resp = await client.post(
                    f"{self.sandbox_url}/key",
                    json={"key": step.key or step.keys}
                )
            elif step.action == ActionType.HOTKEY:
                resp = await client.post(
                    f"{self.sandbox_url}/hotkey",
                    json={"keys": step.keys or step.key or step.text}
                )
            elif step.action == ActionType.CLOSE_TAB:
                resp = await client.post(f"{self.sandbox_url}/close_tab")
            elif step.action == ActionType.SWITCH_TAB:
                resp = await client.post(
                    f"{self.sandbox_url}/switch_tab",
                    json={"index": step.amount or 1}
                )
            elif step.action == ActionType.SCROLL:
                direction = step.direction or step.text or "down"
                amount = step.amount if step.amount is not None else 3
                payload: Dict[str, Any] = {"direction": direction, "amount": amount}
                if step.x is not None and step.y is not None:
                    pixel_x, pixel_y = self._to_pixel_coords(step.x, step.y)
                    payload["x"] = pixel_x
                    payload["y"] = pixel_y
                resp = await client.post(f"{self.sandbox_url}/scroll", json=payload)
            elif step.action == ActionType.PARALLEL_SUBTASKS:
                if step.stdout:
                    line += f"\n  subagent_results:\n{step.stdout[:600]}"
            elif step.action == ActionType.MCP_TOOL:
                line += f" ({step.mcp_server}.{step.mcp_tool})"
                if step.stdout:
                    line += f"\n  mcp_output: {step.stdout[:400]}"
            elif step.action == ActionType.BASH:
                resp = await client.post(
                    f"{self.sandbox_url}/bash",
                    json={"command": step.text},
                    timeout=timeout_val,
                )
                resp.raise_for_status()
                data = resp.json()
                step.exit_code = data.get("exit_code")
                step.stdout = _redact_secrets(_truncate(data.get("stdout", "")))
                step.stderr = _redact_secrets(_truncate(data.get("stderr", "")))
                return data
            else:
                return {"status": "skipped"}

            resp.raise_for_status()
            return resp.json()

    def _format_session_context(self) -> str:
        """Format prior within-chat turns and current /workspace files for multi-turn continuity."""
        parts: List[str] = []
        if self.session_history:
            turn_lines: List[str] = []
            for item in self.session_history[-8:]:
                role = item.get("role", "user")
                if role == "user":
                    turn_lines.append(f"User: {str(item.get('content', ''))[:400]}")
                else:
                    line = f"Assistant ({item.get('status', 'done')}, {item.get('steps', 0)} steps): {str(item.get('content', ''))[:500]}"
                    plan_items = item.get("plan") or []
                    if plan_items:
                        plan_str = "; ".join(f"{m.get('title')} [{m.get('status')}]" for m in plan_items[:5])
                        line += f"\n  Milestones: {plan_str}"
                    key_acts = item.get("key_actions") or []
                    if key_acts:
                        line += f"\n  Key actions/files: {', '.join(str(a) for a in key_acts[:6])}"
                    turn_lines.append(line)
            joined = "\n".join(turn_lines)
            if len(joined) > 2400:
                joined = joined[-2400:]
            parts.append(f"Prior Session Context (earlier turns in this chat):\n{joined}")
        if self.workspace_files:
            flist = "\n".join(
                f"- {f.get('path')} ({f.get('size_bytes', 0)} bytes)"
                for f in self.workspace_files[:15]
            )
            parts.append(f"Existing /workspace Files:\n{flist}")
        return "\n\n".join(parts)

    async def _architect_plan(self, goal: str, screenshot_jpeg_b64: str) -> Optional[List[Dict[str, str]]]:
        """Architect pass: decompose goal into 2-5 crisp milestones with strict stall timeout."""
        meta = get_model_metadata(self.provider, self.model)
        plan_timeout = min(float(self.llm_timeout or LLM_TIMEOUT_SEC), float(meta.get("planning_timeout_s", 35)))
        session_ctx = self._format_session_context()
        ctx_block = f"\n\n{session_ctx}\n" if session_ctx else ""
        architect_prompt = f"""You are the Architect planner for an autonomous desktop agent.
Break the user's goal into 2 to 5 concise, verifiable milestones.
Set the first milestone status to "active" and remaining milestones to "pending".{ctx_block}

Goal: {goal}

Return ONLY valid JSON:
{{"plan": [{{"title": "Short milestone title", "status": "active"}}]}}"""

        t0 = time.monotonic()

        async def _run_plan_call() -> str:
            if self.provider == LLMProvider.GEMINI:
                cfg_kwargs: Dict[str, Any] = {
                    "temperature": 0.1,
                    "max_output_tokens": 1024,
                    "response_mime_type": "application/json",
                }
                if hasattr(genai.types, "ThinkingConfig"):
                    try:
                        cfg_kwargs["thinking_config"] = genai.types.ThinkingConfig(thinking_level="LOW")
                    except (TypeError, ValueError):
                        pass
                messages = [
                    {"role": "user", "parts": [
                        {"text": architect_prompt},
                        {"inline_data": {"mime_type": "image/jpeg", "data": screenshot_jpeg_b64}},
                    ]}
                ]
                try:
                    resp = await self.gemini_client.aio.models.generate_content(
                        model=self.model,
                        contents=messages,
                        config=genai.types.GenerateContentConfig(**cfg_kwargs),
                    )
                    return resp.text or ""
                except Exception as g_exc:
                    if "thinking_config" in cfg_kwargs and any(
                        tok in str(g_exc).lower() for tok in ("thinking", "unsupported", "invalid_argument", "400")
                    ):
                        cfg_kwargs.pop("thinking_config", None)
                        resp = await self.gemini_client.aio.models.generate_content(
                            model=self.model,
                            contents=messages,
                            config=genai.types.GenerateContentConfig(**cfg_kwargs),
                        )
                        return resp.text or ""
                    raise
            if self.provider == LLMProvider.ANTHROPIC:
                resp = await self.anthropic_client.messages.create(
                    model=self.model,
                    max_tokens=1024,
                    temperature=0.1,
                    messages=[{"role": "user", "content": architect_prompt}],
                )
                return resp.content[0].text
            kwargs: Dict[str, Any] = {
                "model": self.model,
                "messages": [{"role": "user", "content": architect_prompt}],
                "temperature": 0.1,
                "max_tokens": 1024,
            }
            if self.provider == LLMProvider.OPENAI:
                kwargs["response_format"] = {"type": "json_object"}
            resp = await self.openai_client.chat.completions.create(**kwargs)
            return resp.choices[0].message.content or ""

        try:
            raw = await asyncio.wait_for(_run_plan_call(), timeout=plan_timeout)
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            _log_llm_event(self.provider.value, self.model, "planning", elapsed_ms, "ok")
        except (TimeoutError, asyncio.TimeoutError) as exc:
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            msg = f"Planning timed out after {plan_timeout:.0f}s on {self.model}. Try a faster model or increase Stall Timeout in Settings."
            _log_llm_event(self.provider.value, self.model, "planning", elapsed_ms, "timeout", msg)
            raise RuntimeError(msg) from exc
        except Exception as exc:
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            msg = _format_llm_error(exc, self.model, self.provider.value)
            _log_llm_event(self.provider.value, self.model, "planning", elapsed_ms, "error", msg)
            if _is_auth_error(exc) or _is_daily_quota_error(exc) or _is_model_not_found_error(exc):
                raise RuntimeError(msg) from exc
            return None

        try:
            data = json.loads(_strip_json_fences(raw))
            return _normalize_plan(data.get("plan"))
        except Exception:
            return None

    def build_prompt(
        self,
        screenshot_jpeg_b64: str,
        ui_elements: Optional[List[Dict[str, Any]]] = None,
        max_images: int = 1,
    ) -> List[Dict[str, Any]]:
        """Build the Operator prompt with screenshot, UI elements, plan, steering, and history."""
        if self.provider == LLMProvider.GEMINI:
            coord_instructions = (
                "Coordinates: x in [0, 1000], y in [0, 1000] (normalized 0-1000 scale). "
                "Center is (500, 500)."
            )
            example_x, example_y = 500, 500
        else:
            w = getattr(self, "screen_width", 1366)
            h = getattr(self, "screen_height", 768)
            coord_instructions = (
                f"Coordinates: x in [0, {w}], y in [0, {h}] (pixel coordinates). "
                f"Center is ({w // 2}, {h // 2})."
            )
            example_x, example_y = w // 2, h // 2

        system_prompt = f"""You are the Operator agent controlling an Ubuntu XFCE virtual desktop ({getattr(self, "screen_width", 1366)}x{getattr(self, "screen_height", 768)}) with native Firefox (persistent profile) and a bash shell in /workspace.
Analyze the screenshot, accessibility UI elements, milestone plan, and action history, then return the single best next JSON action.

Available actions:
- write_file: Write UTF-8 content directly to a file (set "path" and "content")
- open_url: Open a URL directly in Firefox (set "url")
- bash: Execute a bash command in /workspace with DISPLAY=:99 (set "text" to command)
- click_element: Click an exact UI element by ID from the UI Elements list (set "element_id" e.g. "e3" or 3, optional fallback "x", "y")
- type_element: Click an exact UI element by ID and type text into it (set "element_id" e.g. "e5" or 5, "text", optional "press_enter": true/false)
- click_and_type: Atomically click (x, y), select all (ctrl+a), clear, type "text", and optionally press Enter ("press_enter": true/false)
- click: Click at coordinates (x, y)
- double_click: Double-click at coordinates (x, y)
- type: Type literal text into the focused window (set "text")
- key: Press a single key (Return, Tab, BackSpace, Escape, Page_Down, Page_Up in "key")
- hotkey: Press a modifier combo (e.g., "ctrl+l", "ctrl+t", "ctrl+w", "alt+Left" in "keys")
- close_tab: Close the current browser tab (ctrl+w)
- switch_tab: Switch to browser tab N ("amount": 1..8)
- scroll: Scroll at (x, y) or cursor ("direction": "up"|"down", "amount": 3, optional "x", "y")
- wait: Wait 1 second for page/app load
- parallel_subtasks: Run up to 3 independent headless sub-agents concurrently (ONLY when sub-tasks use bash/write_file and write to distinct files without touching Firefox GUI; set "subtasks": [{{"title": "...", "goal": "...", "output_file": "/workspace/..."}}])
- mcp_tool: Call an external MCP server tool (set "mcp_server", "mcp_tool", "mcp_args")
- ask_human: Pause for human intervention STRICTLY for CAPTCHAs, 2FA/OTP, personal logins/passwords, payment confirmations, destructive actions, or explicit user approval. NEVER ask the user for pixel coordinates, CSS selectors, XPaths, or DOM element IDs. Write "requires_human_reason" in plain everyday language describing what to click or enter on screen.
- done: Task completed; put the COMPLETE, self-contained final answer (all requested lists, extracted data, comparisons, and recommendations) directly in "summary". NEVER put placeholder text like "I will now complete the task"

CRITICAL EXECUTION RULES:
1. Hybrid Grounding & Fast Form Entry: When clicking a visible button, tab, or input listed in UI Elements, prefer `click_element` (`"element_id": "eN"`) over raw coordinate guessing. For form inputs, ALWAYS use `click_and_type` (with `"press_enter": true` on search/submit fields) and batch related setup into single `write_file` / `bash` steps so multi-field forms finish in 3-5 steps instead of 20+ turns.
2. Scratchpad & Tab Hygiene: Store any extracted temporary email addresses, verification links, tokens, or credentials in `"scratchpad"` immediately so you never need to switch back and forth between tabs. Close unused Firefox tabs with `hotkey` `"ctrl+w"` to keep the browser responsive.
3. Milestone Plan: Update the "plan" array as you complete milestones ("pending" -> "active" -> "done").
4. ALWAYS use `write_file` when creating Python scripts, HTML dashboards, or Markdown reports. NEVER use `python3 -c` with multi-line strings. Relative paths default to `/workspace` (which is shown in the Files tab); when the user prompt requests a specific standalone script or file path (e.g., `/workspace/analyze_books.py`), write that exact file to `/workspace` using `write_file`.
5. Anti-Redirect, HTTPS Fallback & Header Navigation: NEVER repeatedly call `open_url` on the same URL when an ad or redirect hijacks a click; use `hotkey` `"alt+Left"` (Browser Back) or `close_tab` (if an unwanted tab opened) to return immediately to the target site, then re-click the intended element. Check top header/category navigation links (`y < 225` in UI Elements) before concluding content isn't on a site. Always use `click_and_type` with `"press_enter": true` for search bars. After calling `open_url` with a `file://` URL, do NOT immediately send a partial `click_and_type` into the address bar unless the URL visibly failed to load. Whenever an `http://` domain fails, times out, or shows a hosting/cPanel placeholder page, immediately probe `https://<domain>` and `https://www.<domain>` (via `curl -sILk` or `open_url` with `https://`) to follow live domain redirects BEFORE searching local filesystems, `/etc/hosts`, or browser SQLite databases (unless the user explicitly refers to a local service). Do NOT inspect `/app/agent_daemon.py` or process environment variables during normal web/desktop tasks.
6. When starting background servers in `bash`, ALWAYS detach them:
   `nohup python3 /workspace/app.py >/workspace/app.log 2>&1 </dev/null &`
7. Inspect `exit_code`, `stdout`, and `stderr` after every `bash` step. If `exit_code != 0`, fix before proceeding.
8. Before calling `done`, verify requested files exist (or local ports respond via `curl -sI http://localhost:PORT`), and put the COMPLETE, self-contained final answer (all requested lists, extracted data, comparisons, and recommendations) directly inside "summary". Never write placeholder text like "I will now complete the task".
9. When to use `ask_human`: Reserve `ask_human` strictly for login screens, password fields, OTP/2FA, CAPTCHAs, payment confirmations, destructive actions, or explicit user approval. NEVER ask the user for pixel coordinates, CSS selectors, XPaths, DOM element IDs, container paths, or raw JSON. For ordinary UI navigation or filtering (sidebars, accordions, dropdowns, off-screen items, popups, or ad overlays), first scroll, press `Escape` or close the overlay, inspect the fresh screenshot/UI elements, or click directly. When you genuinely need human help, write `requires_human_reason` in plain everyday language explaining what to click or complete on screen.

Return ONLY valid JSON:
{{
  "thought": "Why I am taking this next step",
  "action": "write_file|open_url|bash|click_element|type_element|click_and_type|click|double_click|type|key|hotkey|close_tab|switch_tab|scroll|wait|parallel_subtasks|mcp_tool|ask_human|done",
  "plan": [{{"title": "Milestone", "status": "active"}}],
  "scratchpad": {{}},
  "element_id": "",
  "x": {example_x},
  "y": {example_y},
  "path": "",
  "content": "",
  "url": "",
  "text": "",
  "press_enter": false,
  "key": "",
  "keys": "",
  "direction": "down",
  "amount": 3,
  "actions": [],
  "summary": "",
  "requires_human_reason": ""
}}

Optional Batching: For predictable multi-field UI sequences (e.g. click_and_type + key Return), you may include an "actions" list of up to 4 deterministic UI sub-actions (NEVER put done, ask_human, or bash inside "actions").
SoM Tags: Numbered [1] [2] [3] badges (or an A1-H5 grid when <5 elements) are overlaid on the screenshot for your reference and match [e1] [e2] [e3] UI elements.

{coord_instructions}"""

        history_lines = []
        recent_steps = self.steps[-14:]
        start_idx = max(1, len(self.steps) - len(recent_steps) + 1)
        for offset, step in enumerate(recent_steps):
            idx = start_idx + offset
            line = f"Step {idx}: [{step.action.value}] {step.thought}"
            if step.action == ActionType.CLICK_ELEMENT:
                line += f" (element: {step.element_id})"
            elif step.action == ActionType.WRITE_FILE:
                line += f" (path: {step.path}, {len(step.content)} chars)"
            elif step.action == ActionType.OPEN_URL:
                line += f" (url: {step.url or step.text})"
            elif step.action in (ActionType.CLICK, ActionType.DOUBLE_CLICK):
                line += f" (coords: {step.x}, {step.y})"
            elif step.action == ActionType.TYPE:
                line += f" (text: {step.text[:80]!r})"
            elif step.action == ActionType.KEY:
                line += f" (key: {step.key})"
            elif step.action == ActionType.HOTKEY:
                line += f" (keys: {step.keys or step.key})"
            elif step.action == ActionType.SCROLL:
                line += f" (dir={step.direction or step.text or 'down'}, amount={step.amount or 3})"
            elif step.action == ActionType.PARALLEL_SUBTASKS:
                if step.stdout:
                    line += f"\n  subagent_results:\n{step.stdout[:600]}"
            elif step.action == ActionType.MCP_TOOL:
                line += f" ({step.mcp_server}.{step.mcp_tool})"
                if step.stdout:
                    line += f"\n  mcp_output: {step.stdout[:400]}"
            elif step.action == ActionType.BASH:
                line += f"\n  cmd: {step.text[:160]}"
                if step.exit_code is not None:
                    line += f"\n  exit_code: {step.exit_code}"
                if step.stdout:
                    line += f"\n  stdout: {step.stdout[:400]}"
            if step.stderr:
                line += f"\n  stderr: {step.stderr[:400]}"
            if step.requires_human_reason:
                line += f" [HUMAN: {step.requires_human_reason}]"
            history_lines.append(line)

        history = "\n".join(history_lines) if history_lines else " (none)"

        ui_block = " (none)"
        if ui_elements:
            ui_block = "\n".join(
                f"[{el['id']}] {el['role']} \"{el['name']}\" ({el['x']}, {el['y']})"
                for el in ui_elements[:60]
            )

        plan_block = ""
        if self.plan:
            plan_lines = "\n".join(f"- [{m['status']}] {m['title']}" for m in self.plan)
            plan_block = f"\n\nCurrent Milestone Plan:\n{plan_lines}"

        scratchpad_block = ""
        if self.scratchpad:
            scratchpad_block = f"\n\nCurrent Scratchpad (persisted across steps):\n{json.dumps(self.scratchpad, indent=2)}"

        steering_block = ""
        if self.steering_messages:
            msgs = "\n".join(f"- {m}" for m in self.steering_messages[-5:])
            steering_block = f"\n\nUSER STEERING INSTRUCTIONS (HIGH PRIORITY):\n{msgs}"

        warning_block = f"\n\nSYSTEM WARNING: {self._stuck_warning}" if self._stuck_warning else ""

        omitted_note = (
            "[Previous screenshots omitted to save context]\n"
            if len(self.steps) > (1 if max_images >= 2 else 0)
            else ""
        )

        episodic_block = ""
        if self.episodic_memory:
            episodic_block = "\n\nEpisodic Memory (earlier steps summary):\n" + "\n".join(self.episodic_memory[-4:])

        session_ctx = self._format_session_context()
        session_block = f"\n\n{session_ctx}" if session_ctx else ""

        mcp_lines = []
        for s in self.mcp_servers:
            if not s.get("enabled", True):
                continue
            tools = s.get("tools") or []
            if tools:
                t_str = ", ".join(f"{t.get('name')}" for t in tools[:15])
                mcp_lines.append(f"- Server '{s.get('name')}' (id: {s.get('id')}): {t_str}")
        mcp_block = ("\n\nAvailable MCP Tools:\n" + "\n".join(mcp_lines)) if mcp_lines else ""

        user_prompt = f"""Goal: {self.current_goal}{session_block}{mcp_block}{plan_block}{scratchpad_block}{episodic_block}{steering_block}

Interactive UI Elements (0-1000 coords, current turn only):
{ui_block}

Recent Action History (last 14 steps):
{history}{warning_block}

{omitted_note}Current screenshot is attached. What is the next action?"""

        include_prev = max_images >= 2 and bool(self._prev_screenshot_b64)

        if self.provider == LLMProvider.GEMINI:
            parts: List[Dict[str, Any]] = [{"text": user_prompt}]
            if include_prev:
                parts.append({"text": "Previous turn screenshot:"})
                parts.append({"inline_data": {"mime_type": "image/jpeg", "data": self._prev_screenshot_b64}})
            parts.append({"text": "Current screenshot:"})
            parts.append({"inline_data": {"mime_type": "image/jpeg", "data": screenshot_jpeg_b64}})
            return [
                {"role": "user", "parts": [{"text": system_prompt}]},
                {"role": "model", "parts": [{"text": "Understood. I will analyze the screenshot, UI elements, and history and return valid JSON."}]},
                {"role": "user", "parts": parts},
            ]
        elif self.provider == LLMProvider.ANTHROPIC:
            content_blocks = [{"type": "text", "text": system_prompt + "\n\n" + user_prompt}]
            if include_prev:
                content_blocks.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": self._prev_screenshot_b64}})
            content_blocks.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": screenshot_jpeg_b64}})
            return [{"role": "user", "content": content_blocks}]
        else:  # OPENAI + OpenAI-compatible providers
            content_blocks: List[Dict[str, Any]] = [{"type": "text", "text": user_prompt}]
            if include_prev:
                content_blocks.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{self._prev_screenshot_b64}"}})
            content_blocks.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{screenshot_jpeg_b64}"}})
            return [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": content_blocks},
            ]

    async def _stream_gemini_once(self, messages: List[Dict[str, Any]], config_kwargs: Dict[str, Any]) -> str:
        """Stream Gemini response with per-chunk stall timeout, falling back to unary call if needed."""
        cfg = genai.types.GenerateContentConfig(**config_kwargs)
        models_api = self.gemini_client.aio.models
        if hasattr(models_api, "generate_content_stream"):
            stream_coro = models_api.generate_content_stream(
                model=self.model,
                contents=messages,
                config=cfg,
            )
            stream_iter = await asyncio.wait_for(stream_coro, timeout=self.llm_timeout)
            chunks: List[str] = []
            async_iter = stream_iter.__aiter__()
            while True:
                try:
                    chunk = await asyncio.wait_for(async_iter.__anext__(), timeout=self.llm_timeout)
                except StopAsyncIteration:
                    break
                txt = getattr(chunk, "text", None)
                if txt:
                    chunks.append(txt)
            return "".join(chunks)

        resp = await asyncio.wait_for(
            models_api.generate_content(
                model=self.model,
                contents=messages,
                config=cfg,
            ),
            timeout=self.llm_timeout,
        )
        return resp.text or ""

    async def _call_gemini_with_retry(self, messages: List[Dict[str, Any]]) -> Tuple[str, str]:
        """Call Gemini with streaming stall timeout, safe thinking fallback, and max 2 retries."""
        max_retries = 2
        last_exc: Optional[Exception] = None
        use_thinking = hasattr(genai.types, "ThinkingConfig")

        mod_low = (self.model or "").lower()
        gem_max_tokens = 4096 if any(t in mod_low for t in ("hydrogen", "reasoner", "thinking", "pro")) else 2048

        for attempt in range(max_retries + 1):
            config_kwargs: Dict[str, Any] = {
                "temperature": 0.1,
                "max_output_tokens": gem_max_tokens,
                "response_mime_type": "application/json",
            }
            if use_thinking:
                try:
                    config_kwargs["thinking_config"] = genai.types.ThinkingConfig(thinking_level="LOW")
                except (TypeError, ValueError):
                    use_thinking = False

            try:
                text = await self._stream_gemini_once(messages, config_kwargs)
                self.active_model = self.model
                return text, self.model
            except Exception as exc:
                last_exc = exc
                if _is_auth_error(exc) or _is_daily_quota_error(exc):
                    raise RuntimeError(_format_llm_error(exc, self.model, self.provider.value)) from exc

                err_lower = str(exc).lower()
                if "thinking_config" in config_kwargs and any(
                    tok in err_lower for tok in ("thinking", "unsupported", "invalid_argument", "not supported", "400")
                ):
                    use_thinking = False
                    config_kwargs.pop("thinking_config", None)
                    try:
                        text = await self._stream_gemini_once(messages, config_kwargs)
                        self.active_model = self.model
                        return text, self.model
                    except Exception as inner_exc:
                        last_exc = inner_exc
                        if _is_auth_error(inner_exc) or _is_daily_quota_error(inner_exc):
                            raise RuntimeError(_format_llm_error(inner_exc, self.model, self.provider.value)) from inner_exc

                if _is_model_not_found_error(last_exc):
                    raise last_exc

                if isinstance(last_exc, (TimeoutError, asyncio.TimeoutError)):
                    raise TimeoutError(_format_llm_error(last_exc, self.model, self.provider.value)) from last_exc

                if _is_transient_error(last_exc) and attempt < max_retries:
                    delay = (1.2 if attempt == 0 else 2.5) + random.uniform(0.0, 0.7)
                    _log_llm_event(self.provider.value, self.model, "step", 0, "retry", f"attempt={attempt + 1} delay={delay:.1f}s")
                    await asyncio.sleep(delay)
                    continue
                raise RuntimeError(_format_llm_error(last_exc, self.model, self.provider.value)) from last_exc

        raise RuntimeError(_format_llm_error(last_exc or RuntimeError("Gemini call failed"), self.model, self.provider.value))

    @staticmethod
    def _sanitize_openai_kwargs(kwargs: Dict[str, Any]) -> Dict[str, Any]:
        if kwargs.get("tool_choice") == "none":
            kwargs.pop("tools", None)
            kwargs.pop("tool_choice", None)
        elif not kwargs.get("tools"):
            kwargs.pop("tool_choice", None)
        return kwargs

    async def _stream_openai_compat(self, messages: List[Dict[str, Any]]) -> str:
        """Stream OpenAI / OpenAI-compatible chat completions with per-chunk stall timeout and max 2 retries."""
        max_retries = 2
        last_exc: Optional[Exception] = None
        use_response_format = self.provider in (LLMProvider.OPENAI, LLMProvider.GROQ)
        mod_low = (self.model or "").lower()
        max_tokens = 4096 if any(t in mod_low for t in ("gpt-oss", "qwen", "reasoner", "qwq", "o3", "o4")) else 2048
        use_text_only = (self.model in self._text_only_models) or (
            not _supports_vision(self.provider.value, self.model)
        )
        afford_retried = False
        json_val_retried = False

        for attempt in range(max_retries + 3):
            send_messages = _flatten_openai_messages(messages) if use_text_only else messages
            kwargs: Dict[str, Any] = {
                "model": self.model,
                "messages": send_messages,
                "temperature": 0.1,
                "max_tokens": max_tokens,
                "stream": True,
            }
            if use_response_format:
                kwargs["response_format"] = {"type": "json_object"}
            self._sanitize_openai_kwargs(kwargs)
            try:
                stream = await asyncio.wait_for(
                    self.openai_client.chat.completions.create(**kwargs),
                    timeout=self.llm_timeout,
                )
                chunks: List[str] = []
                reasoning_chunks: List[str] = []
                async_iter = stream.__aiter__()
                while True:
                    try:
                        chunk = await asyncio.wait_for(async_iter.__anext__(), timeout=self.llm_timeout)
                    except StopAsyncIteration:
                        break
                    choices = getattr(chunk, "choices", None) or []
                    if choices:
                        delta = getattr(choices[0], "delta", None)
                        if delta:
                            txt = getattr(delta, "content", None)
                            if isinstance(txt, str) and txt:
                                chunks.append(txt)
                            r_txt = getattr(delta, "reasoning", None) or getattr(delta, "reasoning_content", None)
                            if isinstance(r_txt, str) and r_txt:
                                reasoning_chunks.append(r_txt)
                joined = "".join(chunks).strip()
                if joined:
                    return joined
                return "".join(reasoning_chunks).strip()
            except Exception as exc:
                last_exc = exc
                err_str = str(exc)
                err_lower = err_str.lower()
                status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
                if _is_auth_error(exc) or _is_daily_quota_error(exc):
                    raise RuntimeError(_format_llm_error(exc, self.model, self.provider.value)) from exc
                if _is_model_not_found_error(exc):
                    raise
                if not afford_retried and (
                    status_code == 402
                    or "can only afford" in err_lower
                    or "requires more credits" in err_lower
                ):
                    m_afford = re.search(r"can only afford\s+(\d+)", err_str, re.IGNORECASE)
                    new_cap = max(256, int(m_afford.group(1)) - 64) if m_afford else max(256, max_tokens // 2)
                    if new_cap < max_tokens:
                        afford_retried = True
                        max_tokens = new_cap
                        _log_llm_event(self.provider.value, self.model, "step", 0, "retry", f"402 max_tokens={max_tokens}")
                        continue
                if (
                    "failed to validate json" in err_lower
                    or "failed_generation" in err_lower
                    or "json_validate_failed" in err_lower
                ):
                    recovered = _extract_json_object(err_str)
                    if recovered and recovered.get("action"):
                        return json.dumps(recovered)
                    if not json_val_retried:
                        json_val_retried = True
                        use_response_format = False
                        _log_llm_event(self.provider.value, self.model, "step", 0, "retry", "json_validate_failed -> no response_format")
                        continue
                if not use_text_only and (
                    "content must be a string" in err_lower
                    or "does not support image" in err_lower
                    or "image_url" in err_lower
                    or ("400" in err_lower and "image" in err_lower)
                ):
                    self._text_only_models.add(self.model)
                    use_text_only = True
                    continue
                if max_tokens > 2048 and "max_tokens" in err_lower:
                    max_tokens = 2048
                    continue
                if use_response_format and ("response_format" in err_lower or "json_object" in err_lower):
                    use_response_format = False
                    continue
                if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
                    raise TimeoutError(_format_llm_error(exc, self.model, self.provider.value)) from exc
                if _is_transient_error(exc) and attempt < max_retries:
                    delay = (1.2 if attempt == 0 else 2.5) + random.uniform(0.0, 0.7)
                    _log_llm_event(self.provider.value, self.model, "step", 0, "retry", f"attempt={attempt + 1} delay={delay:.1f}s")
                    await asyncio.sleep(delay)
                    continue
                raise RuntimeError(_format_llm_error(exc, self.model, self.provider.value)) from exc

        raise RuntimeError(_format_llm_error(last_exc or RuntimeError("Stream failed"), self.model, self.provider.value))

    async def _stream_anthropic(self, messages: List[Dict[str, Any]]) -> str:
        """Stream Anthropic messages with per-chunk stall timeout and max 2 retries."""
        max_retries = 2
        last_exc: Optional[Exception] = None

        mod_low = (self.model or "").lower()
        anth_max_tokens = 4096 if any(t in mod_low for t in ("opus", "reason", "think")) else 2048

        for attempt in range(max_retries + 1):
            try:
                stream = await asyncio.wait_for(
                    self.anthropic_client.messages.create(
                        model=self.model,
                        max_tokens=anth_max_tokens,
                        temperature=0.1,
                        messages=messages,
                        stream=True,
                    ),
                    timeout=self.llm_timeout,
                )
                chunks: List[str] = []
                async_iter = stream.__aiter__()
                while True:
                    try:
                        event = await asyncio.wait_for(async_iter.__anext__(), timeout=self.llm_timeout)
                    except StopAsyncIteration:
                        break
                    if getattr(event, "type", "") == "content_block_delta":
                        delta = getattr(event, "delta", None)
                        txt = getattr(delta, "text", None) if delta else None
                        if isinstance(txt, str) and txt:
                            chunks.append(txt)
                return "".join(chunks)
            except Exception as exc:
                last_exc = exc
                if _is_auth_error(exc) or _is_daily_quota_error(exc):
                    raise RuntimeError(_format_llm_error(exc, self.model, self.provider.value)) from exc
                if _is_model_not_found_error(exc):
                    raise
                if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
                    raise TimeoutError(_format_llm_error(exc, self.model, self.provider.value)) from exc
                if _is_transient_error(exc) and attempt < max_retries:
                    delay = (1.2 if attempt == 0 else 2.5) + random.uniform(0.0, 0.7)
                    _log_llm_event(self.provider.value, self.model, "step", 0, "retry", f"attempt={attempt + 1} delay={delay:.1f}s")
                    await asyncio.sleep(delay)
                    continue
                raise RuntimeError(_format_llm_error(exc, self.model, self.provider.value)) from exc

        raise RuntimeError(_format_llm_error(last_exc or RuntimeError("Stream failed"), self.model, self.provider.value))

    async def _call_provider_once(self, messages: List[Dict[str, Any]]) -> Tuple[str, str]:
        if self.provider == LLMProvider.GEMINI:
            return await self._call_gemini_with_retry(messages)
        if self.provider == LLMProvider.ANTHROPIC:
            return await self._stream_anthropic(messages), self.model
        return await self._stream_openai_compat(messages), self.model

    async def call_llm(self, messages: List[Dict[str, Any]]) -> ActionStep:
        """Call the appropriate LLM and parse response, auto-resolving 404/deprecated models and retrying empty/invalid JSON."""
        data: Optional[Dict[str, Any]] = None
        model_used = self.model
        retry_messages = list(messages)

        for json_attempt in range(2):
            step_t0 = time.monotonic()
            try:
                content, model_used = await self._call_provider_once(retry_messages)
                _log_llm_event(self.provider.value, model_used, "step", int((time.monotonic() - step_t0) * 1000), "ok")
            except (TimeoutError, asyncio.TimeoutError) as t_exc:
                err_txt = _format_llm_error(t_exc, self.model, self.provider.value)
                _log_llm_event(self.provider.value, self.model, "step", int((time.monotonic() - step_t0) * 1000), "timeout", err_txt)
                raise TimeoutError(err_txt) from t_exc
            except Exception as exc:
                if _is_model_not_found_error(exc):
                    live_models, _ = await fetch_live_models(
                        self.provider,
                        self.api_key,
                        base_url=self.base_url,
                        account_id=self.account_id,
                    )
                    resolved = _pick_best_fallback_model(self.model, live_models, self.provider)
                    if resolved and resolved != self.model:
                        old_model = self.model
                        self.model = resolved
                        self.active_model = resolved
                        notice = f"Model '{old_model}' unavailable on {self.provider.value}; auto-switched to '{resolved}'."
                        if self._on_model_switch:
                            try:
                                await self._on_model_switch(old_model, resolved, notice)
                            except Exception:
                                pass
                        content, model_used = await self._call_provider_once(retry_messages)
                        _log_llm_event(self.provider.value, model_used, "step", int((time.monotonic() - step_t0) * 1000), "ok")
                    else:
                        err_txt = _format_llm_error(exc, self.model, self.provider.value)
                        _log_llm_event(self.provider.value, self.model, "step", int((time.monotonic() - step_t0) * 1000), "error", err_txt)
                        raise RuntimeError(err_txt) from exc
                else:
                    err_txt = _format_llm_error(exc, self.model, self.provider.value)
                    _log_llm_event(self.provider.value, self.model, "step", int((time.monotonic() - step_t0) * 1000), "error", err_txt)
                    raise RuntimeError(err_txt) from exc

            data = _extract_json_object(content)
            if data is not None and data.get("action"):
                break
            if json_attempt < 1:
                reminder = "Your previous response was empty or invalid JSON. Return ONLY a single valid JSON object matching the schema."
                if self.provider == LLMProvider.GEMINI:
                    retry_messages = retry_messages + [{"role": "user", "parts": [{"text": reminder}]}]
                else:
                    retry_messages = retry_messages + [{"role": "user", "content": reminder}]

        if data is None:
            return ActionStep(
                thought="Failed to parse valid JSON action after retries.",
                action=ActionType.WAIT,
                stderr="invalid_json_no_sleep",
                model_used=model_used,
            )

        try:
            raw_action = (data.get("action") or "wait").strip().lower()
            if raw_action in ("complete", "finish"):
                raw_action = ActionType.DONE.value
            raw_actions = data.get("actions")
            batch_actions = None
            if isinstance(raw_actions, list) and raw_actions:
                allowed_batch = {
                    ActionType.CLICK.value,
                    ActionType.DOUBLE_CLICK.value,
                    ActionType.CLICK_ELEMENT.value,
                    ActionType.TYPE_ELEMENT.value,
                    ActionType.CLICK_AND_TYPE.value,
                    ActionType.TYPE.value,
                    ActionType.KEY.value,
                    ActionType.HOTKEY.value,
                    ActionType.SCROLL.value,
                    ActionType.WAIT.value,
                }
                filtered = [
                    a for a in raw_actions
                    if isinstance(a, dict) and str(a.get("action", "")).strip().lower() in allowed_batch
                ][:MAX_BATCH_ACTIONS]
                if filtered:
                    batch_actions = filtered
            return ActionStep(
                thought=data.get("thought") or data.get("reason") or "",
                action=ActionType(raw_action),
                x=data.get("x"),
                y=data.get("y"),
                element_id=str(data.get("element_id") if data.get("element_id") is not None else ""),
                text=data.get("text", "") or "",
                key=data.get("key", "") or "",
                keys=data.get("keys", "") or "",
                direction=data.get("direction", "") or "",
                amount=data.get("amount"),
                path=data.get("path", "") or "",
                content=data.get("content", "") or "",
                url=data.get("url", "") or "",
                press_enter=bool(data.get("press_enter", False)),
                scratchpad=data.get("scratchpad") if isinstance(data.get("scratchpad"), dict) else ({"notes": str(data.get("scratchpad"))} if data.get("scratchpad") else None),
                summary=data.get("summary") or data.get("message") or "",
                requires_human_reason=data.get("requires_human_reason", "") or "",
                plan=_normalize_plan(data.get("plan")),
                actions=batch_actions,
                subtasks=[
                    {
                        "title": str(st.get("title") or f"Subtask {i + 1}")[:80],
                        "goal": str(st.get("goal") or "").strip(),
                        "output_file": str(st.get("output_file") or "").strip(),
                    }
                    for i, st in enumerate((data.get("subtasks") or [])[:3])
                    if isinstance(st, dict) and str(st.get("goal") or "").strip()
                ] or None,
                mcp_server=str(data.get("mcp_server") or ""),
                mcp_tool=str(data.get("mcp_tool") or ""),
                mcp_args=data.get("mcp_args") if isinstance(data.get("mcp_args"), dict) else None,
                model_used=model_used,
            )
        except (json.JSONDecodeError, KeyError, ValueError) as e:
            return ActionStep(
                thought=f"Failed to parse LLM response: {e}. Waiting and retrying.",
                action=ActionType.WAIT,
                model_used=model_used,
            )

    async def run(
        self,
        goal: str,
        on_step: callable = None,
        on_human_request: callable = None,
        on_plan: callable = None,
        on_model_switch: callable = None,
        preserve_steering: bool = False,
    ) -> Dict[str, Any]:
        """Run the Dual-Agent Architect/Operator loop until done, stopped, or error."""
        self._on_model_switch = on_model_switch
        self.current_goal = goal
        self.steps = []
        self.plan = []
        self.scratchpad = {}
        if not preserve_steering:
            self.steering_messages = []
        self._prev_screenshot_b64 = None
        self._prev_small_gray = None
        self._unchanged_gui_streak = 0
        self.episodic_memory = []
        self._last_compressed_step = 0
        self._verified_files_once = False
        self.running = True
        self.stopped = False
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self._resume_event.set()
        self.status = "planning"
        self.start_time = time.time()
        self.end_time = None
        self.final_summary = None
        self.last_error = None
        self.active_model = self.model
        self._recent_signatures = []
        self._stuck_warning = ""
        self._prev_screenshot_b64 = None
        self._last_screen_hash = ""
        self._last_ask_human_reason = ""
        self._ask_human_reject_count = 0
        self._invalid_json_streak = 0
        self._recovery_replans = 0

        try:
            while not self.stopped:
                if self.paused and not self.stopped:
                    if not self.human_control and not self.waiting_for_human:
                        self.status = "paused"
                    await self._resume_event.wait()
                    self.waiting_for_human = False
                    self.human_control = False

                if self.stopped:
                    self.status = "stopped"
                    return {"status": "stopped", "steps": len(self.steps)}

                self.status = "running"
                iter_t0 = time.monotonic()
                capture_t0 = time.monotonic()

                try:
                    screenshot_data, ui_elements = await asyncio.gather(
                        self.get_screenshot(som=True),
                        self.get_ui_elements(),
                    )
                    if screenshot_data.get("width") and screenshot_data.get("height"):
                        self.screen_width = int(screenshot_data["width"])
                        self.screen_height = int(screenshot_data["height"])
                    self._latest_ui_elements = {}
                    for el in ui_elements:
                        eid = str(el.get("id", "")).strip()
                        if eid:
                            self._latest_ui_elements[eid] = el
                            if eid.startswith("e") and eid[1:].isdigit():
                                self._latest_ui_elements[eid[1:]] = el
                    llm_b64, thumb_b64, screen_hash, curr_small_gray = await asyncio.to_thread(
                        _compress_screenshot,
                        screenshot_data["image_base64"],
                    )
                    self._last_screen_hash = screen_hash
                except Exception as e:
                    self.status = "failed"
                    self.last_error = f"Screenshot failed: {e}"
                    return {"status": "failed", "error": self.last_error, "steps": len(self.steps)}
                capture_ms = int((time.monotonic() - capture_t0) * 1000)

                diff_t0 = time.monotonic()
                perceptual_diff = _compute_perceptual_diff(self._prev_small_gray, curr_small_gray)
                self._prev_small_gray = curr_small_gray
                gui_actions = {
                    ActionType.CLICK,
                    ActionType.CLICK_ELEMENT,
                    ActionType.TYPE_ELEMENT,
                    ActionType.CLICK_AND_TYPE,
                    ActionType.DOUBLE_CLICK,
                    ActionType.TYPE,
                    ActionType.SCROLL,
                }
                if self.steps and self.steps[-1].action in gui_actions and perceptual_diff < 0.005:
                    self._unchanged_gui_streak += 1
                else:
                    self._unchanged_gui_streak = 0
                diff_ms = int((time.monotonic() - diff_t0) * 1000)

                if (self._unchanged_gui_streak >= 2 or self._invalid_json_streak >= 2) and self._recovery_replans < 2:
                    self._recovery_replans += 1
                    try:
                        recovery_plan = await self._architect_plan(goal, llm_b64)
                        if recovery_plan:
                            self.plan = recovery_plan
                            if on_plan:
                                await on_plan(self.plan)
                    except Exception:
                        pass

                images_to_send = (
                    2
                    if self._prev_screenshot_b64 and (perceptual_diff < 0.02 or bool(self._stuck_warning))
                    else 1
                )
                messages = self.build_prompt(llm_b64, ui_elements=ui_elements, max_images=images_to_send)
                llm_t0 = time.monotonic()
                try:
                    step = await self.call_llm(messages)
                except (TimeoutError, asyncio.TimeoutError):
                    if images_to_send >= 2:
                        images_to_send = 1
                        retry_messages = self.build_prompt(llm_b64, ui_elements=ui_elements, max_images=1)
                        step = await self.call_llm(retry_messages)
                    else:
                        raise
                llm_ms = int((time.monotonic() - llm_t0) * 1000)
                self._prev_screenshot_b64 = llm_b64
                step.screenshot_thumb = thumb_b64

                if step.stderr == "invalid_json_no_sleep":
                    self._invalid_json_streak += 1
                    if self._invalid_json_streak <= 3:
                        self._stuck_warning = "Your last response was not valid JSON. Return ONLY a single valid JSON object with an `action` field."
                        print(
                            f"[STEP] n={len(self.steps)} action=invalid_json capture_ms={capture_ms} diff_ms={diff_ms} "
                            f"llm_ms={llm_ms} exec_ms=0 ckpt_ms=0 total_ms={int((time.monotonic() - iter_t0) * 1000)} images={images_to_send}",
                            flush=True,
                        )
                        continue
                    self.status = "failed"
                    self.last_error = "Model repeatedly returned invalid JSON responses. Try another model in Settings."
                    return {"status": "failed", "error": self.last_error, "steps": len(self.steps)}
                self._invalid_json_streak = 0

                if step.plan is not None:
                    self.plan = step.plan
                    if on_plan:
                        await on_plan(self.plan)

                if step.scratchpad:
                    self.scratchpad.update(step.scratchpad)

                sig = (step.action.value, self._action_signature(step), screen_hash)
                self._recent_signatures.append(sig)
                if len(self._recent_signatures) > 3:
                    self._recent_signatures = self._recent_signatures[-3:]
                if (
                    self._unchanged_gui_streak >= 2
                    and step.action in gui_actions
                ) or (
                    len(self._recent_signatures) == 3
                    and self._recent_signatures[0] == self._recent_signatures[1] == self._recent_signatures[2]
                    and step.action not in (ActionType.WAIT, ActionType.DONE)
                ):
                    self.status = "stuck"
                    self._stuck_warning = (
                        f"Screen barely changed (diff={perceptual_diff:.4f}) after consecutive GUI actions ({step.action.value}). "
                        "Switch strategy immediately: use `scroll`, `Escape`, `hotkey` (`ctrl+l`), header nav, `open_url`, or `bash`."
                    )
                else:
                    self._stuck_warning = ""

                is_destructive_block = False
                if step.action == ActionType.BASH and _is_destructive_bash(step.text):
                    step.action = ActionType.ASK_HUMAN
                    is_destructive_block = True
                    step.requires_human_reason = (
                        f"Destructive bash command blocked pending approval: {step.text[:160]}"
                    )

                if step.action == ActionType.ASK_HUMAN and not is_destructive_block:
                    reason_text = (step.requires_human_reason or "").strip()
                    norm_reason = " ".join(reason_text.lower().split())
                    asks_technical_details = bool(
                        re.search(
                            r"\b(coordinates?|pixel(?:s|\s+coords?)?|x\s*,\s*y|css\s+selectors?|xpath|x-path|dom\s+(?:id|element|selector)|element[_\s-]?ids?|bounding\s+box)\b",
                            reason_text,
                            re.IGNORECASE,
                        )
                    )
                    is_duplicate_ask = bool(norm_reason and norm_reason == self._last_ask_human_reason)
                    if (asks_technical_details or is_duplicate_ask) and self._ask_human_reject_count < 2:
                        self._ask_human_reject_count += 1
                        if asks_technical_details:
                            self._stuck_warning = (
                                "Do NOT use `ask_human` to ask for coordinates, pixel locations, CSS selectors, XPaths, or element IDs. "
                                "Recover autonomously: scroll to reveal off-screen filters/sections, press Escape or dismiss any popup/ad overlay, "
                                "re-inspect the updated screenshot and UI elements, or click directly. Only use `ask_human` for login, 2FA/OTP, CAPTCHA, "
                                "or payment steps, written in plain everyday language."
                            )
                        else:
                            self._stuck_warning = (
                                "You just paused with the exact same `ask_human` request. Do NOT repeat an identical pause; "
                                "try scrolling, dismissing overlays, clicking directly, or explain specifically what the human must click/complete on screen."
                            )
                        continue
                else:
                    self._ask_human_reject_count = 0
                    if step.action != ActionType.ASK_HUMAN:
                        self._last_ask_human_reason = ""

                if step.action == ActionType.DONE:
                    requested_paths = _extract_requested_paths(self.current_goal)
                    if requested_paths and not self._verified_files_once:
                        self._verified_files_once = True
                        check_cmd = " ".join(f'[ -f "{p}" ] || echo "{p}";' for p in requested_paths)
                        try:
                            chk_client = self._get_http_client()
                            chk = await chk_client.post(
                                f"{self.sandbox_url}/bash",
                                json={"command": check_cmd},
                                timeout=10.0,
                            )
                            missing = [ln.strip() for ln in (chk.json().get("stdout") or "").splitlines() if ln.strip()]
                        except Exception:
                            missing = []
                        if missing:
                            self._stuck_warning = (
                                f"Requested output file(s) missing: {', '.join(missing)}. "
                                "Write and verify them before calling `done`."
                            )
                            continue

                self.steps.append(step)
                self._prune_old_step_thumbs(keep=30)
                step_index = len(self.steps)

                if on_step:
                    await on_step(step, step_index)

                if step.action == ActionType.ASK_HUMAN:
                    self._last_ask_human_reason = " ".join((step.requires_human_reason or "").lower().split())
                    self.status = "awaiting_approval"
                    self.paused = True
                    self.waiting_for_human = True
                    self._resume_event.clear()
                    if on_human_request:
                        await on_human_request(step)
                    await self._resume_event.wait()
                    self.waiting_for_human = False
                    self.human_control = False
                    continue

                if step.action == ActionType.DONE:
                    self.status = "done"
                    if self.plan:
                        self.plan = [{"title": m["title"], "status": "done"} for m in self.plan]
                        if on_plan:
                            await on_plan(self.plan)
                    candidate = (step.summary or step.text or "").strip()
                    thought_text = (step.thought or "").strip()
                    if not candidate:
                        final_answer = thought_text
                    elif thought_text and len(candidate) < len(thought_text):
                        final_answer = (
                            thought_text
                            if candidate.lower() in thought_text.lower()
                            else f"{candidate}\n\n{thought_text}"
                        )
                    else:
                        final_answer = candidate
                    self.final_summary = final_answer
                    if final_answer and step.summary != final_answer:
                        step.summary = final_answer
                        if on_step:
                            await on_step(step, step_index)
                    print(
                        f"[STEP] n={step_index} action=done capture_ms={capture_ms} diff_ms={diff_ms} "
                        f"llm_ms={llm_ms} exec_ms=0 ckpt_ms=0 total_ms={int((time.monotonic() - iter_t0) * 1000)} images={images_to_send}",
                        flush=True,
                    )
                    return {
                        "status": "done",
                        "steps": len(self.steps),
                        "summary": self.final_summary,
                    }

                exec_t0 = time.monotonic()
                exec_ms = 0
                ckpt_ms = 0
                try:
                    if step.actions:
                        for sub in step.actions:
                            sub_step = ActionStep(
                                thought=step.thought,
                                action=ActionType(str(sub.get("action")).strip().lower()),
                                x=sub.get("x"),
                                y=sub.get("y"),
                                element_id=sub.get("element_id", "") or "",
                                text=sub.get("text", "") or "",
                                key=sub.get("key", "") or "",
                                keys=sub.get("keys", "") or "",
                                direction=sub.get("direction", "") or "",
                                amount=sub.get("amount"),
                                press_enter=bool(sub.get("press_enter", False)),
                            )
                            exec_res = await self.execute_action(sub_step)
                            if isinstance(exec_res, dict) and exec_res.get("status") == "recoverable_error":
                                err_msg = exec_res.get("error", "Element action failed")
                                self._stuck_warning = err_msg
                                step.stderr = err_msg
                                if on_step:
                                    await on_step(step, step_index)
                                break
                            await asyncio.sleep(0.15)
                    else:
                        exec_res = await self.execute_action(step)
                        if isinstance(exec_res, dict) and exec_res.get("status") == "recoverable_error":
                            err_msg = exec_res.get("error", "Element action failed")
                            self._stuck_warning = err_msg
                            step.stderr = err_msg
                            if on_step:
                                await on_step(step, step_index)
                    if step.action == ActionType.PARALLEL_SUBTASKS and step.subtasks:
                        sub_summary, sub_err = await self._execute_parallel_subtasks(step.subtasks)
                        step.stdout = sub_summary
                        if sub_err:
                            step.stderr = sub_err
                        if on_step:
                            await on_step(step, step_index)
                    exec_ms = int((time.monotonic() - exec_t0) * 1000)
                    ckpt_t0 = time.monotonic()
                    if step.action in (ActionType.BASH, ActionType.WRITE_FILE, ActionType.PARALLEL_SUBTASKS) or (step_index % 3 == 0):
                        if await self._create_checkpoint(step_index, f"Step #{step_index}: {step.action.value}"):
                            step.has_checkpoint = True
                    ckpt_ms = int((time.monotonic() - ckpt_t0) * 1000)
                    if step.action in (ActionType.BASH, ActionType.WRITE_FILE, ActionType.MCP_TOOL) or step.has_checkpoint:
                        if on_step:
                            await on_step(step, step_index)
                except Exception as e:
                    exec_ms = int((time.monotonic() - exec_t0) * 1000)
                    error_step = ActionStep(
                        thought=f"Action failed: {e}",
                        action=ActionType.WAIT,
                        stderr=_redact_secrets(str(e)),
                        model_used=step.model_used,
                        screenshot_thumb=thumb_b64,
                    )
                    self.steps.append(error_step)
                    self._prune_old_step_thumbs(keep=30)
                    if on_step:
                        await on_step(error_step, len(self.steps))
                print(
                    f"[STEP] n={step_index} action={step.action.value} capture_ms={capture_ms} diff_ms={diff_ms} "
                    f"llm_ms={llm_ms} exec_ms={exec_ms} ckpt_ms={ckpt_ms} total_ms={int((time.monotonic() - iter_t0) * 1000)} images={images_to_send}",
                    flush=True,
                )

                if len(self.steps) - self._last_compressed_step >= 10:
                    window = self.steps[self._last_compressed_step : self._last_compressed_step + 10]
                    digest_lines = [
                        f"- Steps {self._last_compressed_step + 1}-{self._last_compressed_step + len(window)}: "
                        + "; ".join(f"{s.action.value}({self._action_signature(s)[:30]})" for s in window[:5])
                    ]
                    if len(window) > 5:
                        digest_lines.append(
                            "  cont: " + "; ".join(f"{s.action.value}({self._action_signature(s)[:30]})" for s in window[5:])
                        )
                    self.episodic_memory.append("\n".join(digest_lines[:5]))
                    self._last_compressed_step += len(window)

            self.status = "stopped"
            return {"status": "stopped", "steps": len(self.steps)}
        except Exception as e:
            self.status = "failed"
            self.last_error = _redact_secrets(str(e))
            error_step = ActionStep(
                thought=f"Run failed: {self.last_error}",
                action=ActionType.WAIT,
                stderr=self.last_error,
                model_used=self.active_model or self.model,
            )
            self.steps.append(error_step)
            if on_step:
                try:
                    await on_step(error_step, len(self.steps))
                except Exception:
                    pass
            return {"status": "failed", "error": self.last_error, "steps": len(self.steps)}
        finally:
            await self._close_http_client()
            self.running = False
            self.paused = False
            self.waiting_for_human = False
            self.human_control = False
            self.stopped = True
            self._resume_event.set()
            self.end_time = time.time()

    async def replay_skill(
        self,
        skill: Dict[str, Any],
        on_step: callable = None,
        on_human_request: callable = None,
        on_plan: callable = None,
    ) -> Dict[str, Any]:
        """Replay deterministic skill steps fast, falling back to AI vision loop on failure."""
        skill_name = skill.get("name", "skill")
        goal = skill.get("goal", f"Replay skill: {skill_name}")
        raw_steps = skill.get("steps", [])

        self.current_goal = goal
        self.steps = []
        self.plan = [{"title": f"Replay skill: {skill_name}", "status": "active"}]
        self.running = True
        self.stopped = False
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self._resume_event.set()
        self.status = "planning"
        self.start_time = time.time()
        self.end_time = None
        self.final_summary = None
        self.last_error = None

        if on_plan:
            await on_plan(self.plan)

        try:
            for item in raw_steps:
                if self.stopped:
                    self.status = "stopped"
                    return {"status": "stopped", "steps": len(self.steps)}

                action = ActionType(item["action"])
                step = ActionStep(
                    thought=item.get("thought") or f"Replaying {action.value}",
                    action=action,
                    x=item.get("x"),
                    y=item.get("y"),
                    element_id=item.get("element_id", ""),
                    text=item.get("text", ""),
                    key=item.get("key", ""),
                    keys=item.get("keys", ""),
                    direction=item.get("direction", ""),
                    amount=item.get("amount"),
                    path=item.get("path", ""),
                    content=item.get("content", ""),
                    url=item.get("url", ""),
                    model_used="skill-replay",
                )
                self.steps.append(step)
                step_idx = len(self.steps)
                if on_step:
                    await on_step(step, step_idx)

                try:
                    await self.execute_action(step)
                    if step.action == ActionType.BASH:
                        if on_step:
                            await on_step(step, step_idx)
                        if step.exit_code not in (None, 0):
                            raise RuntimeError(f"Bash step exited with {step.exit_code}: {step.stderr}")
                except Exception as exc:
                    self.steering_messages.append(
                        f"Skill replay failed at step {step_idx} ({action.value}): {exc}. Complete the goal adaptively."
                    )
                    return await self.run(
                        goal=goal,
                        on_step=on_step,
                        on_human_request=on_human_request,
                        on_plan=on_plan,
                        preserve_steering=True,
                    )

            self.status = "completed"
            self.plan = [{"title": f"Replay skill: {skill_name}", "status": "done"}]
            if on_plan:
                await on_plan(self.plan)
            self.final_summary = f"Replayed skill '{skill_name}' ({len(self.steps)} steps) successfully."
            return {"status": "completed", "steps": len(self.steps), "summary": self.final_summary}
        except Exception as e:
            self.status = "failed"
            self.last_error = _redact_secrets(str(e))
            error_step = ActionStep(
                thought=f"Run failed: {self.last_error}",
                action=ActionType.WAIT,
                stderr=self.last_error,
                model_used=self.active_model or self.model,
            )
            self.steps.append(error_step)
            if on_step:
                try:
                    await on_step(error_step, len(self.steps))
                except Exception:
                    pass
            return {"status": "failed", "error": self.last_error, "steps": len(self.steps)}
        finally:
            await self._close_http_client()
            self.running = False
            self.paused = False
            self.waiting_for_human = False
            self.human_control = False
            self.stopped = True
            self._resume_event.set()
            self.end_time = time.time()

    def pause(self):
        self.paused = True
        self.human_control = False
        self._resume_event.clear()
        if self.running:
            self.status = "paused"

    def take_control(self):
        self.paused = True
        self.human_control = True
        self._resume_event.clear()
        if self.running:
            self.status = "human_control"

    def resume_from_human(self, note: str = ""):
        if note and note.strip():
            self.steering_messages.append(f"[Human Handoff Note]: {note.strip()}")
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self._last_ask_human_reason = ""
        self._ask_human_reject_count = 0
        self._resume_event.set()
        if self.running:
            self.status = "running"

    def resume(self):
        self.resume_from_human("")

    def steer(self, message: str):
        if message.strip():
            self.steering_messages.append(message.strip())
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self._last_ask_human_reason = ""
        self._ask_human_reject_count = 0
        self._resume_event.set()
        if self.running:
            self.status = "running"

    def _prune_old_step_thumbs(self, keep: int = 30) -> None:
        cutoff = len(self.steps) - keep
        if cutoff <= 0:
            return
        for s in self.steps[:cutoff]:
            if s.screenshot_thumb is not None:
                s.screenshot_thumb = None

    def stop(self):
        self.stopped = True
        self.paused = False
        self.waiting_for_human = False
        self.human_control = False
        self._resume_event.set()
        if self.running:
            self.status = "stopped"
