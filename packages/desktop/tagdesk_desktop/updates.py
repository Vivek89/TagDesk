"""Update check: reads latest.json ({"version": "1.2.0", "installer": "<path or URL>"}) from a share or URL."""
import json
from pathlib import Path

import httpx


def check(location: str, current: str) -> dict | None:
    if location.startswith(("http://", "https://")):
        data = httpx.get(f"{location.rstrip('/')}/latest.json", timeout=5).json()
    else:
        data = json.loads((Path(location) / "latest.json").read_text(encoding="utf-8"))
    return data if _version(data["version"]) > _version(current) else None


def _version(v: str) -> tuple[int, ...]:
    return tuple(int(p) for p in v.split("."))
