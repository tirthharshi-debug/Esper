import os
import re
import io
import json
import time
import shutil
import signal
import base64
import subprocess
import asyncio
import urllib.request
from urllib.parse import urlparse
from contextlib import asynccontextmanager
from typing import Optional, List, Dict
from fastapi import FastAPI, HTTPException, Query, Body
from pydantic import BaseModel
from PIL import Image, ImageDraw, ImageFont

def _ensure_firefox_cdp_prefs():
    """Ensure Firefox profile user.js enables CDP (remote.active-protocols = 3) on 9222."""
    import glob
    for prof_dir in glob.glob("/root/.mozilla/firefox/*.default*"):
        if not os.path.isdir(prof_dir):
            continue
        user_js = os.path.join(prof_dir, "user.js")
        existing = ""
        if os.path.isfile(user_js):
            try:
                with open(user_js, "r", encoding="utf-8") as f:
                    existing = f.read()
            except Exception:
                existing = ""
        additions = []
        if 'remote.active-protocols' not in existing:
            additions.append('user_pref("remote.active-protocols", 3);')
        if 'remote.enabled' not in existing:
            additions.append('user_pref("remote.enabled", true);')
        if additions:
            try:
                with open(user_js, "a", encoding="utf-8") as f:
                    if existing and not existing.endswith("\n"):
                        f.write("\n")
                    f.write("\n".join(additions) + "\n")
            except Exception:
                pass


def _ensure_desktop_session() -> dict:
    """Ensure xfwm4/xfce4 and the persistent wallpaper setter are alive on DISPLAY=:99."""
    env = _sandbox_env()
    env["HOME"] = "/root"
    started = []

    # 1. Ensure Firefox CDP prefs exist in profile
    _ensure_firefox_cdp_prefs()

    # 2. Ensure Xfce4 / xfwm4 window manager and panel are running
    wm_alive = subprocess.run(["pgrep", "-x", "xfwm4"], capture_output=True).returncode == 0
    if not wm_alive:
        subprocess.Popen(
            ["/usr/bin/dbus-run-session", "--", "/usr/bin/startxfce4"],
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        time.sleep(1.0)
        started.append("xfce4")
    else:
        panel_alive = subprocess.run(["pgrep", "-x", "xfce4-panel"], capture_output=True).returncode == 0
        if not panel_alive:
            subprocess.Popen(
                ["/usr/bin/dbus-run-session", "--", "/usr/bin/xfce4-panel"],
                start_new_session=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                env=env,
            )
            time.sleep(0.5)
            started.append("xfce4-panel")

    # 2. Ensure root background is never uninitialized black
    subprocess.run(["xsetroot", "-solid", "#1e293b"], capture_output=True, env=env, timeout=5)
    wp_alive = subprocess.run(["pgrep", "-f", "set_wallpaper.py"], capture_output=True).returncode == 0
    if not wp_alive and os.path.isfile("/usr/local/bin/set_wallpaper.py"):
        subprocess.Popen(
            ["/usr/bin/python3", "/usr/local/bin/set_wallpaper.py"],
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        time.sleep(0.5)
        started.append("wallpaper")

    return {"wm_alive": wm_alive, "wp_alive": wp_alive, "started": started}


@asynccontextmanager
async def lifespan(app: FastAPI):
    await asyncio.to_thread(_ensure_desktop_session)
    yield


app = FastAPI(title="Virtual Desktop Agent Daemon", lifespan=lifespan)

def _parse_resolution() -> tuple[int, int]:
    raw = os.environ.get("RESOLUTION", "1366x768x24")
    parts = raw.lower().split("x")
    try:
        return int(parts[0]), int(parts[1])
    except Exception:
        return 1366, 768


DISPLAY = os.environ.get("DISPLAY", ":99")
RESOLUTION = _parse_resolution()
ALLOWED_FILE_ROOTS = ("/root/Desktop", "/tmp/work")
MAX_FILE_PREVIEW_BYTES = 32 * 1024
MAX_UI_ELEMENTS = 80
ATSPI_TIMEOUT_SEC = 2.5
ATSPI_MAX_DEPTH = 12
AD_FRAME_KEYWORDS = (
    "doubleclick",
    "googlesyndication",
    "adservice",
    "taboola",
    "outbrain",
    "adnxs",
    "criteo",
    "pubmatic",
    "rubiconproject",
    "openx",
    "amazon-adsystem",
    "analytics",
    "tracker",
    "sponsor",
)
WALLPAPER_PATH = "/usr/share/backgrounds/studio-wallpaper.png"

INTERACTIVE_ROLES = {
    "push button",
    "toggle button",
    "check box",
    "radio button",
    "text",
    "entry",
    "password text",
    "combo box",
    "menu item",
    "link",
    "page tab",
    "list item",
    "spin button",
    "slider",
    "icon",
}

LAST_UI_ELEMENTS: Dict[str, dict] = {}


class ClickRequest(BaseModel):
    x: int
    y: int
    button: int = 1


class ClickAndTypeRequest(BaseModel):
    x: int
    y: int
    text: str
    press_enter: bool = False


class ClickElementRequest(BaseModel):
    element_id: str
    x: Optional[int] = None
    y: Optional[int] = None


class DoubleClickRequest(BaseModel):
    x: int
    y: int


class TypeRequest(BaseModel):
    text: str


class KeyRequest(BaseModel):
    key: str


class HotkeyRequest(BaseModel):
    keys: str


class ScrollRequest(BaseModel):
    x: Optional[int] = None
    y: Optional[int] = None
    direction: str = "down"
    amount: int = 3


class BashRequest(BaseModel):
    command: str


class WriteFileRequest(BaseModel):
    path: str
    content: str


class OpenUrlRequest(BaseModel):
    url: str


class SwitchTabRequest(BaseModel):
    index: int = 1


class TimezoneRequest(BaseModel):
    timezone: str


class ClipboardRequest(BaseModel):
    text: str


def _sandbox_env() -> dict:
    env = os.environ.copy()
    env["DISPLAY"] = DISPLAY
    return env


def run_xdotool(args: list) -> subprocess.CompletedProcess:
    """Run xdotool command with proper display."""
    return subprocess.run(
        ["xdotool"] + args,
        capture_output=True,
        text=True,
        env=_sandbox_env(),
        timeout=10,
    )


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


def _redact_secrets(text: str) -> str:
    if not text:
        return ""
    out = text
    for pattern, repl in _SECRET_PATTERNS:
        out = pattern.sub(repl, out)
    return out


def run_bash(command: str) -> dict:
    """Run bash command in /workspace (symlinked to /tmp/work) using a detached process group."""
    os.makedirs("/tmp/work", exist_ok=True)
    if not os.path.exists("/workspace"):
        try:
            os.symlink("/tmp/work", "/workspace")
        except OSError:
            pass
    proc = subprocess.Popen(
        command,
        shell=True,
        cwd="/workspace" if os.path.exists("/workspace") else "/tmp/work",
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        start_new_session=True,
        env=_sandbox_env(),
    )
    try:
        stdout, stderr = proc.communicate(timeout=30)
        return {
            "exit_code": proc.returncode,
            "stdout": _redact_secrets(stdout or ""),
            "stderr": _redact_secrets(stderr or ""),
        }
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        stdout, _ = proc.communicate()
        return {
            "exit_code": 124,
            "stdout": _redact_secrets(stdout or ""),
            "stderr": "Command timed out after 30s",
        }


def _norm_x(px: int) -> int:
    return max(0, min(1000, int(round((px / float(RESOLUTION[0])) * 1000))))


def _norm_y(py: int) -> int:
    return max(0, min(1000, int(round((py / float(RESOLUTION[1])) * 1000))))


_ATSPI_SUBPROCESS_CODE = r"""
import json, time
deadline = time.monotonic() + 2.2
elements = []
try:
    import gi
    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi
    desktop = Atspi.get_desktop(0)
    if desktop is not None:
        roles = {
            "push button", "toggle button", "check box", "radio button",
            "text", "entry", "password text", "combo box", "menu item",
            "link", "page tab", "list item", "spin button", "slider", "icon",
        }
        ad_kw = (
            "doubleclick", "googlesyndication", "adservice", "taboola",
            "outbrain", "adnxs", "criteo", "pubmatic", "rubiconproject",
            "openx", "amazon-adsystem", "analytics", "tracker", "sponsor",
        )
        stack = [(desktop.get_child_at_index(i), 1) for i in range(min(desktop.get_child_count(), 30) - 1, -1, -1)]
        visited = 0
        while stack and len(elements) < 80 and visited < 800 and time.monotonic() < deadline:
            node, depth = stack.pop()
            visited += 1
            if node is None or depth > 12:
                continue
            try:
                role = (node.get_role_name() or "").lower()
                name = (node.get_name() or "").strip()
                nl = name.lower()
                if role in ("document frame", "internal frame", "iframe"):
                    if any(k in nl for k in ad_kw) or len(elements) >= 12:
                        continue
                if role in roles:
                    comp = node.get_component_iface()
                    if comp is not None:
                        ext = comp.get_extents(Atspi.CoordType.SCREEN)
                        w_px, h_px = RESOLUTION
                        if ext.width > 1 and ext.height > 1 and -50 <= ext.y <= 2500 and 0 <= ext.x < w_px and 0 <= ext.y < h_px:
                            cx = min(w_px - 1, max(0, ext.x + ext.width // 2))
                            cy = min(h_px - 1, max(0, ext.y + ext.height // 2))
                            elements.append({
                                "role": role,
                                "name": name[:80] if name else role,
                                "x": max(0, min(1000, int(round((cx / float(w_px)) * 1000)))),
                                "y": max(0, min(1000, int(round((cy / float(h_px)) * 1000)))),
                                "width": max(0, min(1000, int(round((ext.width / float(w_px)) * 1000)))),
                                "height": max(0, min(1000, int(round((ext.height / float(h_px)) * 1000)))),
                                "pixel_x": cx,
                                "pixel_y": cy,
                            })
                if depth < 12:
                    cc = min(node.get_child_count(), 50)
                    for i in range(cc - 1, -1, -1):
                        if time.monotonic() >= deadline:
                            break
                        stack.append((node.get_child_at_index(i), depth + 1))
            except Exception:
                continue
except Exception:
    pass
# Prioritize top header/nav links (y < 180 in 800px = normalized y < 225) first
nav_roles = {"link", "menu item", "push button", "page tab"}
elements.sort(key=lambda el: (0 if (el["pixel_y"] < 180 and el["role"] in nav_roles) else 1))
print(json.dumps(elements))
"""


def _collect_atspi_elements() -> List[dict]:
    """Collect interactive UI elements via AT-SPI2 in an isolated subprocess (2.5s hard timeout)."""
    try:
        res = subprocess.run(
            ["python3", "-c", _ATSPI_SUBPROCESS_CODE],
            capture_output=True,
            text=True,
            env=_sandbox_env(),
            timeout=ATSPI_TIMEOUT_SEC,
        )
        if res.returncode == 0 and res.stdout.strip():
            data = json.loads(res.stdout.strip())
            if isinstance(data, list):
                return data
    except Exception:
        pass
    return []


def _collect_wmctrl_windows() -> List[dict]:
    """Fallback: collect active X11 window geometry via wmctrl -lG."""
    elements: List[dict] = []
    try:
        res = subprocess.run(
            ["wmctrl", "-lG"],
            capture_output=True,
            text=True,
            env=_sandbox_env(),
            timeout=5,
        )
        if res.returncode != 0:
            return []
        for line in res.stdout.splitlines():
            parts = line.split(None, 7)
            if len(parts) < 8:
                continue
            _, desktop_id, x_s, y_s, w_s, h_s, _, title = parts
            if desktop_id == "-1":
                continue
            x, y, w, h = int(x_s), int(y_s), int(w_s), int(h_s)
            if w <= 0 or h <= 0:
                continue
            cx = min(RESOLUTION[0] - 1, max(0, x + w // 2))
            cy = min(RESOLUTION[1] - 1, max(0, y + h // 2))
            elements.append({
                "role": "window",
                "name": title.strip()[:80],
                "x": _norm_x(cx),
                "y": _norm_y(cy),
                "width": _norm_x(w),
                "height": _norm_y(h),
                "pixel_x": cx,
                "pixel_y": cy,
            })
            if len(elements) >= MAX_UI_ELEMENTS:
                break
    except Exception:
        return []
    return elements


def _refresh_ui_elements() -> List[dict]:
    global LAST_UI_ELEMENTS
    raw = _collect_atspi_elements()
    source = "atspi"
    if not raw:
        raw = _collect_wmctrl_windows()
        source = "wmctrl"

    indexed: List[dict] = []
    new_cache: Dict[str, dict] = {}
    for idx, item in enumerate(raw[:MAX_UI_ELEMENTS], start=1):
        eid = f"e{idx}"
        entry = {
            "id": eid,
            "role": item["role"],
            "name": item["name"],
            "x": item["x"],
            "y": item["y"],
            "width": item["width"],
            "height": item["height"],
            "source": source,
        }
        indexed.append(entry)
        new_cache[eid] = {**entry, "pixel_x": item["pixel_x"], "pixel_y": item["pixel_y"]}

    LAST_UI_ELEMENTS = new_cache
    return indexed


@app.get("/health")
async def health():
    return {"status": "ok", "display": DISPLAY}


@app.get("/ui_elements")
async def get_ui_elements():
    elements = await asyncio.to_thread(_refresh_ui_elements)
    return {"elements": elements, "count": len(elements)}


@app.get("/state")
async def get_state():
    elements = await asyncio.to_thread(_refresh_ui_elements)
    return {"status": "ok", "display": DISPLAY, "elements": elements, "count": len(elements)}


def _capture_screenshot_bytes() -> bytes:
    """Capture root X11 screenshot with retry and scrot/import fallback."""
    last_err = "unknown error"
    for attempt in range(3):
        for cmd in (
            ["scrot", "-o", "/tmp/screen.png"],
            ["import", "-window", "root", "/tmp/screen.png"],
        ):
            try:
                res = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    env=_sandbox_env(),
                    timeout=10,
                )
                if res.returncode == 0 and os.path.isfile("/tmp/screen.png") and os.path.getsize("/tmp/screen.png") > 0:
                    with open("/tmp/screen.png", "rb") as f:
                        return f.read()
                last_err = res.stderr.strip() or f"{cmd[0]} exited with {res.returncode}"
            except Exception as exc:
                last_err = str(exc)
        if attempt < 2:
            import time
            time.sleep(0.3)
    raise RuntimeError(last_err)


def _render_som_overlay(img_bytes: bytes, elements: List[dict]) -> bytes:
    """Draw numbered [1] [2] badges or an 8x5 grid onto an in-memory VLM-only screenshot copy."""
    with Image.open(io.BytesIO(img_bytes)) as raw_img:
        img = raw_img.convert("RGB")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    w_img, h_img = img.size

    if len(elements) >= 5:
        for idx, el in enumerate(elements[:40], start=1):
            cx = int(round((el.get("x", 0) / 1000.0) * w_img))
            cy = int(round((el.get("y", 0) / 1000.0) * h_img))
            bw = max(16, int(round((el.get("width", 20) / 1000.0) * w_img)))
            bh = max(14, int(round((el.get("height", 20) / 1000.0) * h_img)))
            x1 = max(0, cx - bw // 2)
            y1 = max(0, cy - bh // 2)
            x2 = min(w_img - 1, cx + bw // 2)
            y2 = min(h_img - 1, cy + bh // 2)
            draw.rectangle([x1, y1, x2, y2], outline=(245, 158, 11), width=2)

            label = f"[{idx}]"
            tx = max(2, min(w_img - 36, x1))
            ty = max(2, y1 - 14 if y1 >= 16 else y1 + 2)
            pad_w = len(label) * 7 + 6
            draw.rectangle([tx, ty, tx + pad_w, ty + 14], fill=(26, 25, 23), outline=(245, 158, 11), width=1)
            draw.text((tx + 3, ty + 2), label, fill=(255, 255, 255), font=font)
    else:
        cols, rows = 8, 5
        cell_w = w_img / cols
        cell_h = h_img / rows
        for c in range(1, cols):
            gx = int(round(c * cell_w))
            draw.line([(gx, 0), (gx, h_img)], fill=(245, 158, 11), width=1)
        for r in range(1, rows):
            gy = int(round(r * cell_h))
            draw.line([(0, gy), (w_img, gy)], fill=(245, 158, 11), width=1)
        for r in range(rows):
            for c in range(cols):
                label = f"{chr(65 + c)}{r + 1}"
                lx = int(round(c * cell_w)) + 4
                ly = int(round(r * cell_h)) + 4
                draw.rectangle([lx, ly, lx + 24, ly + 14], fill=(26, 25, 23), outline=(245, 158, 11), width=1)
                draw.text((lx + 4, ly + 2), label, fill=(255, 255, 255), font=font)

    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


@app.get("/screenshot")
async def screenshot(som: bool = Query(False)):
    """Capture screenshot and return as base64 (optionally with VLM-only SoM overlay)."""
    try:
        img_data = await asyncio.to_thread(_capture_screenshot_bytes)
        som_count = 0
        if som:
            elements = await asyncio.to_thread(_refresh_ui_elements)
            som_count = len(elements)
            img_data = await asyncio.to_thread(_render_som_overlay, img_data, elements)
        return {
            "width": RESOLUTION[0],
            "height": RESOLUTION[1],
            "som": som,
            "som_count": som_count,
            "image_base64": base64.b64encode(img_data).decode("utf-8"),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Screenshot failed: {str(e)}")


@app.post("/click")
async def click(request: ClickRequest):
    result = run_xdotool(["mousemove", str(request.x), str(request.y), "click", str(request.button)])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Click failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/click_and_type")
async def click_and_type(request: ClickAndTypeRequest):
    r1 = run_xdotool(["mousemove", str(request.x), str(request.y), "click", "1"])
    if r1.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Click failed: {r1.stderr}")
    run_xdotool(["key", "--clearmodifiers", "ctrl+a"])
    run_xdotool(["key", "BackSpace"])
    if request.text:
        r2 = run_xdotool(["type", "--delay", "25", "--", request.text])
        if r2.returncode != 0:
            raise HTTPException(status_code=500, detail=f"Type failed: {r2.stderr}")
    if request.press_enter:
        r3 = run_xdotool(["key", "Return"])
        if r3.returncode != 0:
            raise HTTPException(status_code=500, detail=f"Enter key failed: {r3.stderr}")
    return {"status": "ok"}


@app.post("/click_element")
async def click_element(request: ClickElementRequest):
    target = LAST_UI_ELEMENTS.get(request.element_id)
    if not target:
        await asyncio.to_thread(_refresh_ui_elements)
        target = LAST_UI_ELEMENTS.get(request.element_id)

    if target:
        px, py = target["pixel_x"], target["pixel_y"]
    elif request.x is not None and request.y is not None:
        px = max(0, min(RESOLUTION[0] - 1, int(round((request.x / 1000.0) * RESOLUTION[0]))))
        py = max(0, min(RESOLUTION[1] - 1, int(round((request.y / 1000.0) * RESOLUTION[1]))))
    else:
        raise HTTPException(status_code=404, detail=f"UI element '{request.element_id}' not found")

    result = run_xdotool(["mousemove", str(px), str(py), "click", "1"])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Click element failed: {result.stderr}")
    return {"status": "ok", "element_id": request.element_id, "pixel_x": px, "pixel_y": py}


@app.post("/double_click")
async def double_click(request: DoubleClickRequest):
    result = run_xdotool(["mousemove", str(request.x), str(request.y), "click", "--repeat", "2", "1"])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Double click failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/type")
async def type_text(request: TypeRequest):
    result = run_xdotool(["type", "--delay", "25", "--", request.text])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Type failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/key")
async def key(request: KeyRequest):
    result = run_xdotool(["key", request.key])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Key failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/hotkey")
async def hotkey(request: HotkeyRequest):
    result = run_xdotool(["key", "--clearmodifiers", request.keys])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Hotkey failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/scroll")
async def scroll(request: ScrollRequest):
    button = "4" if request.direction == "up" else "5"
    args = []
    if request.x is not None and request.y is not None:
        args.extend(["mousemove", str(request.x), str(request.y)])
    args.extend(["click", "--repeat", str(max(1, request.amount)), button])
    result = run_xdotool(args)
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Scroll failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/bash")
async def bash(request: BashRequest):
    return await asyncio.to_thread(run_bash, request.command)


@app.post("/write_file")
async def write_file(request: WriteFileRequest):
    target_path = request.path.strip()
    if not target_path:
        raise HTTPException(status_code=400, detail="Path is required")
    if not os.path.isabs(target_path):
        base_dir = "/workspace" if os.path.exists("/workspace") else "/tmp/work"
        target_path = os.path.join(base_dir, target_path)
    real_path = os.path.realpath(target_path)
    allowed = any(
        real_path == root or real_path.startswith(root + os.sep)
        for root in ALLOWED_FILE_ROOTS
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="Access denied outside /root/Desktop and /tmp/work")
    parent = os.path.dirname(real_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    try:
        with open(real_path, "w", encoding="utf-8") as f:
            f.write(request.content)
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"Cannot write file {real_path}: {exc}")
    return {
        "status": "written",
        "path": real_path,
        "bytes": len(request.content.encode("utf-8")),
    }


@app.post("/open_url")
async def open_url(request: OpenUrlRequest):
    url = request.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")
    parsed = urlparse(url)
    if parsed.scheme.lower() not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Only http and https URLs are allowed")

    def _open_or_reuse() -> bool:
        _ensure_firefox_cdp_prefs()
        env = _sandbox_env()
        env["HOME"] = "/root"
        # Check if an existing Firefox window is open
        win_check = subprocess.run(
            ["xdotool", "search", "--onlyvisible", "--class", "firefox"],
            capture_output=True,
            text=True,
            env=env,
            timeout=5,
        )
        wids = [w.strip() for w in win_check.stdout.splitlines() if w.strip()]
        if wids:
            wid = wids[-1]
            subprocess.run(["xdotool", "windowactivate", "--sync", wid], capture_output=True, env=env, timeout=5)
            subprocess.run(["xdotool", "key", "--clearmodifiers", "ctrl+l"], capture_output=True, env=env, timeout=5)
            time.sleep(0.15)
            subprocess.run(["xdotool", "key", "--clearmodifiers", "ctrl+a"], capture_output=True, env=env, timeout=5)
            subprocess.run(["xdotool", "type", "--delay", "12", "--", url], capture_output=True, env=env, timeout=10)
            subprocess.run(["xdotool", "key", "Return"], capture_output=True, env=env, timeout=5)
            return True

        subprocess.Popen(
            ["firefox", "--remote-debugging-port=9222", url],
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        return False

    reused = await asyncio.to_thread(_open_or_reuse)
    return {"status": "ok", "url": url, "reused_tab": reused}


def _bidi_browser_context() -> Optional[dict]:
    """Query Firefox 120+ WebDriver BiDi on ws://127.0.0.1:9222/session via stdlib socket."""
    import socket
    import struct

    def _ws_send(sock, text: str):
        payload = text.encode("utf-8")
        mask = os.urandom(4)
        hdr = bytearray([0x81])
        if len(payload) < 126:
            hdr.append(0x80 | len(payload))
        elif len(payload) < 65536:
            hdr.extend([0x80 | 126])
            hdr.extend(struct.pack("!H", len(payload)))
        else:
            hdr.extend([0x80 | 127])
            hdr.extend(struct.pack("!Q", len(payload)))
        hdr.extend(mask)
        masked = bytes(payload[i] ^ mask[i % 4] for i in range(len(payload)))
        sock.sendall(bytes(hdr) + masked)

    def _ws_recv(sock) -> str:
        def _exact(n: int) -> bytes:
            buf = b""
            while len(buf) < n:
                chunk = sock.recv(n - len(buf))
                if not chunk:
                    raise EOFError("WebSocket closed")
                buf += chunk
            return buf

        msg_chunks: List[bytes] = []
        while True:
            b1, b2 = _exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            ln = b2 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", _exact(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", _exact(8))[0]
            if b2 & 0x80:
                mask_k = _exact(4)
                raw_pl = _exact(ln)
                payload_b = bytes(raw_pl[i] ^ mask_k[i % 4] for i in range(ln))
            else:
                payload_b = _exact(ln)

            if opcode == 0x8:
                raise EOFError("WebSocket closed by peer")
            if opcode == 0x9:
                # Pong back
                _ws_send(sock, payload_b.decode("utf-8", errors="ignore"))
                continue
            if opcode == 0xA:
                continue
            msg_chunks.append(payload_b)
            if fin:
                break
        return b"".join(msg_chunks).decode("utf-8", errors="replace")

    def _ws_recv_id(sock, expected_id: int) -> dict:
        for _ in range(10):
            raw = _ws_recv(sock)
            parsed = json.loads(raw)
            if parsed.get("id") == expected_id:
                return parsed
        return {}

    sock = None
    try:
        sock = socket.create_connection(("127.0.0.1", 9222), timeout=1.5)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        sock.sendall(
            (
                "GET /session HTTP/1.1\r\n"
                "Host: 127.0.0.1:9222\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Key: {key}\r\n"
                "Sec-WebSocket-Version: 13\r\n\r\n"
            ).encode("ascii")
        )
        hs = sock.recv(4096)
        if b"101" not in hs.splitlines()[0]:
            return None

        _ws_send(sock, json.dumps({"id": 1, "method": "session.new", "params": {"capabilities": {}}}))
        _ws_recv_id(sock, 1)
        _ws_send(sock, json.dumps({"id": 2, "method": "browsingContext.getTree", "params": {}}))
        tree_msg = _ws_recv_id(sock, 2)
        try:
            _ws_send(sock, json.dumps({"id": 3, "method": "session.end", "params": {}}))
            _ws_recv_id(sock, 3)
        except Exception:
            pass
        contexts = tree_msg.get("result", {}).get("contexts", [])

        # Get active Firefox window title via wmctrl -l
        win_title = ""
        try:
            wm = subprocess.run(["wmctrl", "-l"], capture_output=True, text=True, env=_sandbox_env(), timeout=1.0)
            for line in wm.stdout.splitlines():
                if "Mozilla Firefox" in line:
                    parts = line.split(None, 3)
                    if len(parts) == 4:
                        win_title = parts[3].replace(" — Mozilla Firefox", "").replace(" - Mozilla Firefox", "").strip()
                        break
        except Exception:
            pass

        pages = [c for c in contexts if not str(c.get("url", "")).startswith("moz-extension://")]
        real_pages = [c for c in pages if not str(c.get("url", "")).startswith("about:")]
        ordered = real_pages if real_pages else pages
        tabs = [
            {
                "title": win_title if i == 0 and win_title else str(c.get("url", ""))[:80],
                "url": str(c.get("url", ""))[:300],
            }
            for i, c in enumerate(ordered[:10])
        ]
        active = tabs[0] if tabs else {"title": win_title, "url": ""}
        return {
            "online": True,
            "available": True,
            "url": active["url"],
            "title": active["title"],
            "tab_count": len(pages),
            "tabs": tabs,
        }
    except Exception:
        return None
    finally:
        if sock:
            try:
                sock.close()
            except Exception:
                pass


def _fetch_browser_context_sync() -> dict:
    """Query local Firefox (WebDriver BiDi on 9222, with legacy CDP /json/list fallback)."""
    bidi = _bidi_browser_context()
    if bidi is not None:
        return bidi

    targets = None
    for endpoint in ("http://127.0.0.1:9222/json/list", "http://127.0.0.1:9222/json"):
        try:
            req = urllib.request.Request(endpoint)
            with urllib.request.urlopen(req, timeout=1.5) as resp:
                raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                targets = parsed
                break
        except Exception:
            continue

    if targets is None:
        return {"online": False, "available": False, "url": "", "title": "", "tab_count": 0, "tabs": []}

    pages = [
        t for t in targets
        if t.get("type") == "page" and not str(t.get("url", "")).startswith("moz-extension://")
    ]
    real_pages = [t for t in pages if not str(t.get("url", "")).startswith("about:")]
    ordered_pages = real_pages if real_pages else pages
    tabs = [
        {"title": str(t.get("title", ""))[:120], "url": str(t.get("url", ""))[:300]}
        for t in ordered_pages[:10]
    ]
    active = tabs[0] if tabs else {"title": "", "url": ""}
    return {
        "online": True,
        "available": True,
        "url": active["url"],
        "title": active["title"],
        "tab_count": len(pages),
        "tabs": tabs,
    }


@app.get("/browser_context")
async def browser_context():
    return await asyncio.to_thread(_fetch_browser_context_sync)


@app.post("/close_tab")
async def close_tab():
    result = run_xdotool(["key", "--clearmodifiers", "ctrl+w"])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Close tab failed: {result.stderr}")
    return {"status": "ok"}


@app.post("/switch_tab")
async def switch_tab(request: SwitchTabRequest):
    idx = max(1, min(8, request.index))
    result = run_xdotool(["key", "--clearmodifiers", f"ctrl+{idx}"])
    if result.returncode != 0:
        raise HTTPException(status_code=500, detail=f"Switch tab failed: {result.stderr}")
    return {"status": "ok", "index": idx}


@app.get("/files")
async def list_files():
    items = []
    for root_dir in ALLOWED_FILE_ROOTS:
        os.makedirs(root_dir, exist_ok=True)
        folder_label = "Desktop" if root_dir == "/root/Desktop" else "work"
        for dirpath, dirnames, filenames in os.walk(root_dir):
            dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("__pycache__", "node_modules")]
            for fname in sorted(filenames):
                if fname.startswith("."):
                    continue
                full_path = os.path.join(dirpath, fname)
                try:
                    stat = os.stat(full_path)
                    rel_name = os.path.relpath(full_path, root_dir).replace("\\", "/")
                    items.append({
                        "name": rel_name,
                        "path": full_path,
                        "folder": folder_label,
                        "size_bytes": stat.st_size,
                        "modified_ts": stat.st_mtime,
                    })
                except OSError:
                    continue
    items.sort(key=lambda x: x["modified_ts"], reverse=True)
    return {"files": items}


@app.get("/file_content")
async def file_content(path: str = Query(...)):
    real_path = os.path.realpath(path)
    allowed = any(
        real_path == root or real_path.startswith(root + os.sep)
        for root in ALLOWED_FILE_ROOTS
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="Access denied outside /root/Desktop and /tmp/work")
    if not os.path.isfile(real_path):
        raise HTTPException(status_code=404, detail="File not found")

    size_bytes = os.path.getsize(real_path)
    with open(real_path, "rb") as f:
        raw = f.read(MAX_FILE_PREVIEW_BYTES)
    return {
        "path": real_path,
        "name": os.path.basename(real_path),
        "size_bytes": size_bytes,
        "truncated": size_bytes > MAX_FILE_PREVIEW_BYTES,
        "content": raw.decode("utf-8", errors="replace"),
    }


def ensure_studio_wallpaper() -> str:
    """Generate a smooth 1280x800 deep-slate gradient wallpaper if missing and apply to xfce4-desktop."""
    os.makedirs(os.path.dirname(WALLPAPER_PATH), exist_ok=True)
    if not os.path.isfile(WALLPAPER_PATH):
        try:
            from PIL import Image
            w, h = RESOLUTION
            img = Image.new("RGB", (w, h))
            px = img.load()
            for y in range(h):
                ty = y / float(max(1, h - 1))
                for x in range(w):
                    tx = x / float(max(1, w - 1))
                    # Smooth deep-slate gradient (#0b1120 -> #1e293b) with subtle center-top ambient lift
                    dx = (tx - 0.5) * 1.4
                    dy = (ty - 0.25) * 1.4
                    glow = max(0.0, 1.0 - (dx * dx + dy * dy)) * 0.25
                    r = int(min(255, 11 + 19 * ty + 14 * glow))
                    g = int(min(255, 17 + 24 * ty + 20 * glow))
                    b = int(min(255, 32 + 27 * ty + 36 * glow))
                    px[x, y] = (r, g, b)
            img.save(WALLPAPER_PATH, format="PNG")
        except Exception:
            pass

    try:
        env = _sandbox_env()
        props = subprocess.run(
            ["xfconf-query", "-c", "xfce4-desktop", "-l"],
            capture_output=True,
            text=True,
            env=env,
            timeout=5,
        )
        if props.returncode == 0:
            for line in props.stdout.splitlines():
                prop = line.strip()
                if prop.endswith("/last-image"):
                    subprocess.run(
                        ["xfconf-query", "-c", "xfce4-desktop", "-p", prop, "-s", WALLPAPER_PATH],
                        capture_output=True,
                        env=env,
                        timeout=5,
                    )
                    style_prop = prop[: -len("last-image")] + "image-style"
                    subprocess.run(
                        ["xfconf-query", "-c", "xfce4-desktop", "-p", style_prop, "-s", "5"],
                        capture_output=True,
                        env=env,
                        timeout=5,
                    )
    except Exception:
        pass
    return WALLPAPER_PATH


_TZ_PATTERN = re.compile(r"^(?:UTC|[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+)+)$")


@app.get("/clipboard")
async def get_clipboard():
    def _read_clip() -> str:
        env = _sandbox_env()
        for sel in ("clipboard", "primary"):
            try:
                res = subprocess.run(
                    ["xclip", "-o", "-selection", sel],
                    capture_output=True,
                    env=env,
                    timeout=2.0,
                )
                if res.returncode == 0 and res.stdout:
                    text = res.stdout[: 50 * 1024].decode("utf-8", errors="replace")
                    if text:
                        return _redact_secrets(text)
            except Exception:
                continue
        return ""

    text = await asyncio.to_thread(_read_clip)
    return {"text": text}


@app.post("/clipboard")
async def set_clipboard(request: ClipboardRequest):
    def _write_clip(payload: str):
        env = _sandbox_env()
        data = payload[: 50 * 1024].encode("utf-8", errors="replace")
        for sel in ("clipboard", "primary"):
            proc = subprocess.Popen(
                ["xclip", "-i", "-selection", sel],
                stdin=subprocess.PIPE,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                env=env,
            )
            proc.communicate(input=data, timeout=2.0)

    await asyncio.to_thread(_write_clip, request.text)
    return {"status": "ok"}


_TIMEZONE_ALIASES = {
    "Asia/Calcutta": "Asia/Kolkata",
    "US/Eastern": "America/New_York",
    "US/Central": "America/Chicago",
    "US/Mountain": "America/Denver",
    "US/Pacific": "America/Los_Angeles",
    "Etc/UTC": "UTC",
    "GMT": "UTC",
}


@app.post("/set_timezone")
async def set_timezone(request: TimezoneRequest):
    tz = request.timezone.strip()
    tz = _TIMEZONE_ALIASES.get(tz, tz)
    if not tz or ".." in tz or not _TZ_PATTERN.match(tz):
        raise HTTPException(status_code=400, detail="Invalid IANA timezone")

    zone_root = os.path.realpath("/usr/share/zoneinfo")
    zone_file = os.path.realpath(os.path.join(zone_root, tz))
    if not (zone_file.startswith(zone_root + os.sep) and os.path.isfile(zone_file)):
        raise HTTPException(status_code=400, detail=f"Unknown timezone: {tz}")

    current_tz = ""
    if os.path.isfile("/etc/timezone"):
        with open("/etc/timezone", "r", encoding="utf-8") as f:
            current_tz = f.read().strip()

    if current_tz == tz and os.environ.get("TZ") == tz:
        return {"status": "ok", "timezone": tz, "changed": False}

    def _apply_tz():
        subprocess.run(["ln", "-snf", zone_file, "/etc/localtime"], check=True)
        with open("/etc/timezone", "w", encoding="utf-8") as f:
            f.write(tz + "\n")
        os.environ["TZ"] = tz
        if hasattr(time, "tzset"):
            time.tzset()

        env = _sandbox_env()
        env["HOME"] = "/root"
        env["TZ"] = tz
        subprocess.run(["pkill", "-x", "xfce4-panel"], capture_output=True)
        time.sleep(0.2)
        subprocess.Popen(
            ["/usr/bin/dbus-run-session", "--", "/usr/bin/xfce4-panel"],
            start_new_session=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )

    await asyncio.to_thread(_apply_tz)
    return {"status": "ok", "timezone": tz, "changed": True}


CHECKPOINTS_ROOT = "/tmp/.avd_checkpoints"
MAX_CHECKPOINTS = 20
_CHECKPOINT_SKIP_NAMES = {"skills", "__pycache__", "node_modules", ".git"}


class CheckpointRequest(BaseModel):
    label: str = ""


def _copy_work_to(src_root: str, dst_root: str) -> int:
    os.makedirs(dst_root, exist_ok=True)
    count = 0
    if not os.path.isdir(src_root):
        return 0
    for entry in os.listdir(src_root):
        if entry in _CHECKPOINT_SKIP_NAMES or entry.startswith(".avd_state.db"):
            continue
        src_path = os.path.join(src_root, entry)
        dst_path = os.path.join(dst_root, entry)
        try:
            if os.path.isdir(src_path):
                shutil.copytree(
                    src_path,
                    dst_path,
                    dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("skills", "__pycache__", "node_modules", ".git", ".avd_state.db*"),
                )
                count += 1
            elif os.path.isfile(src_path) and os.path.getsize(src_path) <= 10 * 1024 * 1024:
                shutil.copy2(src_path, dst_path)
                count += 1
        except OSError:
            continue
    return count


def _prune_old_checkpoints():
    if not os.path.isdir(CHECKPOINTS_ROOT):
        return
    dirs = []
    for name in os.listdir(CHECKPOINTS_ROOT):
        if name.startswith("step_"):
            full = os.path.join(CHECKPOINTS_ROOT, name)
            if os.path.isdir(full):
                try:
                    step_num = int(name.split("_", 1)[1])
                    dirs.append((step_num, full))
                except ValueError:
                    continue
    dirs.sort(key=lambda x: x[0])
    while len(dirs) > MAX_CHECKPOINTS:
        _, oldest = dirs.pop(0)
        shutil.rmtree(oldest, ignore_errors=True)


@app.post("/checkpoints/{step_index}")
async def create_checkpoint(step_index: int, request: Optional[CheckpointRequest] = Body(default=None)):
    if step_index < 1:
        raise HTTPException(status_code=400, detail="step_index must be >= 1")

    def _create():
        os.makedirs(CHECKPOINTS_ROOT, exist_ok=True)
        snap_dir = os.path.join(CHECKPOINTS_ROOT, f"step_{step_index}")
        if os.path.isdir(snap_dir):
            shutil.rmtree(snap_dir, ignore_errors=True)
        files_dir = os.path.join(snap_dir, "files")
        file_count = _copy_work_to("/tmp/work", files_dir)
        meta = {
            "step": step_index,
            "label": (request.label if request else "") or f"Step #{step_index}",
            "timestamp": time.time(),
            "file_count": file_count,
        }
        with open(os.path.join(snap_dir, "meta.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f)
        _prune_old_checkpoints()
        return meta

    meta = await asyncio.to_thread(_create)
    return {"status": "ok", "checkpoint": meta}


@app.get("/checkpoints")
async def list_checkpoints():
    def _list():
        if not os.path.isdir(CHECKPOINTS_ROOT):
            return []
        items = []
        for name in os.listdir(CHECKPOINTS_ROOT):
            if not name.startswith("step_"):
                continue
            meta_path = os.path.join(CHECKPOINTS_ROOT, name, "meta.json")
            if os.path.isfile(meta_path):
                try:
                    with open(meta_path, "r", encoding="utf-8") as f:
                        items.append(json.load(f))
                except Exception:
                    continue
        items.sort(key=lambda x: int(x.get("step", 0)))
        return items

    return {"checkpoints": await asyncio.to_thread(_list)}


@app.post("/checkpoints/{step_index}/restore")
async def restore_checkpoint(step_index: int):
    snap_dir = os.path.join(CHECKPOINTS_ROOT, f"step_{step_index}")
    files_dir = os.path.join(snap_dir, "files")
    if not os.path.isdir(files_dir):
        raise HTTPException(status_code=404, detail=f"Checkpoint for step {step_index} not found")

    def _restore():
        os.makedirs("/tmp/work", exist_ok=True)
        for entry in os.listdir("/tmp/work"):
            if entry in _CHECKPOINT_SKIP_NAMES or entry.startswith(".avd_state.db"):
                continue
            target = os.path.join("/tmp/work", entry)
            try:
                if os.path.isdir(target):
                    shutil.rmtree(target, ignore_errors=True)
                else:
                    os.remove(target)
            except OSError:
                continue
        restored_count = _copy_work_to(files_dir, "/tmp/work")
        return restored_count

    count = await asyncio.to_thread(_restore)
    return {"status": "restored", "step": step_index, "file_count": count}


@app.delete("/checkpoints")
async def clear_checkpoints():
    await asyncio.to_thread(lambda: shutil.rmtree(CHECKPOINTS_ROOT, ignore_errors=True))
    return {"status": "cleared"}


@app.post("/reset_desktop")
async def reset_desktop():
    def _clean_procs_and_work():
        for bin_name in ("firefox", "firefox-esr", "firefox-bin", "Web Content"):
            subprocess.run(["pkill", "-9", "-x", bin_name], capture_output=True)
        try:
            import psutil
            for proc in psutil.process_iter(["pid", "cmdline"]):
                cmdline = proc.info.get("cmdline") or []
                if len(cmdline) >= 2 and os.path.basename(str(cmdline[1])) == "set_wallpaper.py":
                    try:
                        os.kill(proc.info["pid"], signal.SIGKILL)
                    except OSError:
                        pass
        except Exception:
            pass
        shutil.rmtree(CHECKPOINTS_ROOT, ignore_errors=True)
        return run_bash(
            "rm -f /root/.mozilla/firefox/*/lock /root/.mozilla/firefox/*/.parentlock /tmp/screen.png 2>/dev/null || true; "
            "find /tmp/work -mindepth 1 -maxdepth 1 ! -name skills -exec rm -rf {} + 2>/dev/null || true"
        )

    res = await asyncio.to_thread(_clean_procs_and_work)
    session_info = await asyncio.to_thread(_ensure_desktop_session)
    return {"status": "ok", "exit_code": res["exit_code"], "desktop": session_info}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
