import os
import time
import ctypes
from ctypes import c_char_p, c_int, c_uint, c_ulong, c_void_p
from PIL import Image

WALLPAPER_PATH = "/usr/share/backgrounds/studio-wallpaper.png"
def _parse_wh():
    raw = os.environ.get("RESOLUTION", "1366x768x24")
    parts = raw.lower().split("x")
    try:
        return int(parts[0]), int(parts[1])
    except Exception:
        return 1366, 768


WIDTH, HEIGHT = _parse_wh()
ZPIXMAP = 2
XA_PIXMAP = 20
PROP_MODE_REPLACE = 0


def ensure_wallpaper_png(path: str = WALLPAPER_PATH) -> str:
    """Generate a smooth 1280x800 slate-indigo gradient PNG if missing."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not os.path.isfile(path):
        img = Image.new("RGB", (WIDTH, HEIGHT))
        px = img.load()
        for y in range(HEIGHT):
            ty = y / float(HEIGHT - 1)
            for x in range(WIDTH):
                tx = x / float(WIDTH - 1)
                # Smooth slate-indigo gradient (#1E293B -> #334155 / #2B3F5E)
                r = int(30 + 16 * ty + 6 * tx)
                g = int(41 + 21 * ty + 6 * tx)
                b = int(59 + 30 * ty + 14 * tx)
                px[x, y] = (min(255, r), min(255, g), min(255, b))
        img.save(path, format="PNG")
    return path


def load_x11():
    x11 = ctypes.cdll.LoadLibrary("libX11.so.6")
    x11.XOpenDisplay.argtypes = [c_char_p]
    x11.XOpenDisplay.restype = c_void_p

    x11.XDefaultScreen.argtypes = [c_void_p]
    x11.XDefaultScreen.restype = c_int

    x11.XRootWindow.argtypes = [c_void_p, c_int]
    x11.XRootWindow.restype = c_ulong

    x11.XDefaultVisual.argtypes = [c_void_p, c_int]
    x11.XDefaultVisual.restype = c_void_p

    x11.XDefaultDepth.argtypes = [c_void_p, c_int]
    x11.XDefaultDepth.restype = c_int

    x11.XCreatePixmap.argtypes = [c_void_p, c_ulong, c_uint, c_uint, c_uint]
    x11.XCreatePixmap.restype = c_ulong

    x11.XCreateGC.argtypes = [c_void_p, c_ulong, c_ulong, c_void_p]
    x11.XCreateGC.restype = c_void_p

    x11.XCreateImage.argtypes = [
        c_void_p, c_void_p, c_uint, c_int, c_int,
        c_void_p, c_uint, c_uint, c_int, c_int,
    ]
    x11.XCreateImage.restype = c_void_p

    x11.XPutImage.argtypes = [
        c_void_p, c_ulong, c_void_p, c_void_p,
        c_int, c_int, c_int, c_int, c_uint, c_uint,
    ]
    x11.XPutImage.restype = c_int

    x11.XInternAtom.argtypes = [c_void_p, c_char_p, c_int]
    x11.XInternAtom.restype = c_ulong

    x11.XChangeProperty.argtypes = [
        c_void_p, c_ulong, c_ulong, c_ulong, c_int, c_int, c_void_p, c_int,
    ]
    x11.XChangeProperty.restype = c_int

    x11.XSetWindowBackgroundPixmap.argtypes = [c_void_p, c_ulong, c_ulong]
    x11.XSetWindowBackgroundPixmap.restype = c_int

    x11.XClearWindow.argtypes = [c_void_p, c_ulong]
    x11.XClearWindow.restype = c_int

    x11.XFlush.argtypes = [c_void_p]
    x11.XFlush.restype = c_int

    x11.XFreeGC.argtypes = [c_void_p, c_void_p]
    x11.XFreeGC.restype = c_int
    return x11


def main():
    ensure_wallpaper_png(WALLPAPER_PATH)
    display_name = os.environ.get("DISPLAY", ":99").encode("utf-8")
    x11 = load_x11()

    dpy = None
    for _ in range(15):
        dpy = x11.XOpenDisplay(display_name)
        if dpy:
            break
        time.sleep(1.0)
    if not dpy:
        raise RuntimeError(f"Could not open X display {display_name.decode('utf-8')}")

    screen = x11.XDefaultScreen(dpy)
    root = x11.XRootWindow(dpy, screen)
    visual = x11.XDefaultVisual(dpy, screen)
    depth = x11.XDefaultDepth(dpy, screen)

    with Image.open(WALLPAPER_PATH) as im:
        rgba = im.convert("RGBA").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
        bgra_bytes = rgba.tobytes("raw", "BGRA")

    buf = ctypes.create_string_buffer(bgra_bytes, len(bgra_bytes))
    pixmap = x11.XCreatePixmap(dpy, root, WIDTH, HEIGHT, depth)
    gc = x11.XCreateGC(dpy, pixmap, 0, None)
    ximage = x11.XCreateImage(
        dpy, visual, depth, ZPIXMAP, 0,
        ctypes.addressof(buf), WIDTH, HEIGHT, 32, WIDTH * 4,
    )
    if not ximage:
        raise RuntimeError("XCreateImage failed")

    x11.XPutImage(dpy, pixmap, gc, ximage, 0, 0, 0, 0, WIDTH, HEIGHT)

    # Publish root pixmap atoms so xfwm4's compositor renders the wallpaper
    pm_val = c_ulong(pixmap)
    for atom_name in (b"_XROOTPMAP_ID", b"ESETROOT_PMAP_ID"):
        atom = x11.XInternAtom(dpy, atom_name, 0)
        if atom:
            x11.XChangeProperty(
                dpy, root, atom, XA_PIXMAP, 32, PROP_MODE_REPLACE,
                ctypes.byref(pm_val), 1,
            )

    x11.XSetWindowBackgroundPixmap(dpy, root, pixmap)
    x11.XClearWindow(dpy, root)
    x11.XFlush(dpy)
    x11.XFreeGC(dpy, gc)

    # Keep X11 client connection alive so Xvfb retains the root pixmap
    while True:
        time.sleep(60)


if __name__ == "__main__":
    main()
