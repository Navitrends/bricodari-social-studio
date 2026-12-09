"""Helpers placements / réseaux partagés (évite imports circulaires)."""

from __future__ import annotations

import json
from typing import Optional

ALLOWED_NETWORKS = ("instagram", "facebook", "tiktok")
ALLOWED_PLACEMENTS = {
    "instagram": ("feed", "story", "reel"),
    "facebook": ("feed", "story", "reel"),
    "tiktok": ("video", "story"),
}
DEFAULT_PLACEMENT = {
    "instagram": "feed",
    "facebook": "feed",
    "tiktok": "video",
}


def networks_list(value: Optional[str]) -> list[str]:
    return [n.strip() for n in (value or "").split(",") if n.strip()]


def parse_placements(raw: Optional[str]) -> dict[str, list[str]]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return {str(k): [str(x) for x in (v or [])] for k, v in data.items()}
    except (TypeError, json.JSONDecodeError):
        pass
    return {}


def normalize_placements(
    placements: Optional[dict[str, list[str]]] = None,
    networks: Optional[list[str]] = None,
    creative_format: str = "feed",
) -> dict[str, list[str]]:
    nets = [n for n in (networks or []) if n in ALLOWED_NETWORKS]
    raw = placements if isinstance(placements, dict) else {}
    fmt = (creative_format or "feed").lower()
    fmt_to_place = {"feed": "feed", "landscape": "feed", "story": "story", "reel": "reel"}
    prefer = fmt_to_place.get(fmt, "feed")
    out: dict[str, list[str]] = {}
    for net in nets:
        allowed = ALLOWED_PLACEMENTS[net]
        chosen: list[str] = []
        for p in raw.get(net) or []:
            p = str(p).strip().lower()
            if net == "tiktok" and p == "reel":
                p = "video"
            if net != "tiktok" and p == "video":
                p = "reel"
            if p in allowed and p not in chosen:
                chosen.append(p)
        if not chosen:
            fallback = prefer if prefer in allowed else DEFAULT_PLACEMENT[net]
            chosen = [fallback]
        out[net] = chosen
    return out


def placements_json(placements: Optional[dict[str, list[str]]] = None, **kwargs) -> str:
    return json.dumps(normalize_placements(placements, **kwargs), ensure_ascii=False)
