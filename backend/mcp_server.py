import os
import base64
import httpx
from typing import Any
from mcp.server.fastmcp import FastMCP

# Initialize MCP server
mcp = FastMCP("Esper")

SANDBOX_URL = os.environ.get("SANDBOX_URL", "http://localhost:8000")


async def _call_sandbox(endpoint: str, method: str = "GET", json_data: dict = None) -> dict:
    """Call sandbox API endpoint."""
    async with httpx.AsyncClient(timeout=30.0) as client:
        url = f"{SANDBOX_URL}{endpoint}"
        if method == "GET":
            resp = await client.get(url)
        else:
            resp = await client.post(url, json=json_data)
        resp.raise_for_status()
        return resp.json()


@mcp.tool()
async def desktop_screenshot() -> dict:
    """Take a screenshot of the virtual desktop and return as base64."""
    return await _call_sandbox("/screenshot")


@mcp.tool()
async def desktop_click(x: int, y: int, button: int = 1) -> dict:
    """Click at coordinates (x, y) on the virtual desktop.

    Args:
        x: X coordinate (0-1280)
        y: Y coordinate (0-800)
        button: Mouse button (1=left, 2=middle, 3=right)
    """
    return await _call_sandbox("/click", "POST", {"x": x, "y": y, "button": button})


@mcp.tool()
async def desktop_double_click(x: int, y: int) -> dict:
    """Double-click at coordinates (x, y) on the virtual desktop.

    Args:
        x: X coordinate (0-1280)
        y: Y coordinate (0-800)
    """
    return await _call_sandbox("/double_click", "POST", {"x": x, "y": y})


@mcp.tool()
async def desktop_type(text: str) -> dict:
    """Type text on the virtual desktop.

    Args:
        text: Text to type
    """
    return await _call_sandbox("/type", "POST", {"text": text})


@mcp.tool()
async def desktop_key(key: str) -> dict:
    """Press a key on the virtual desktop.

    Args:
        key: Key to press (e.g., "Return", "Tab", "BackSpace", "Escape", "ctrl+l", "ctrl+c", "ctrl+v")
    """
    return await _call_sandbox("/key", "POST", {"key": key})


@mcp.tool()
async def desktop_scroll(direction: str, amount: int = 3) -> dict:
    """Scroll on the virtual desktop.

    Args:
        direction: "up" or "down"
        amount: Number of scroll clicks (default 3)
    """
    return await _call_sandbox("/scroll", "POST", {"direction": direction, "amount": amount})


@mcp.tool()
async def desktop_bash(command: str) -> dict:
    """Execute a bash command in the virtual desktop.

    Args:
        command: Bash command to execute
    """
    return await _call_sandbox("/bash", "POST", {"command": command})


if __name__ == "__main__":
    mcp.run()