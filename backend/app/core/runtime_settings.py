"""Overrides plateforme (JSON) — prioritaire sur le .env pour les intégrations."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.core.config import ROOT_DIR, get_settings

RUNTIME_PATH = ROOT_DIR / "data" / "platform_settings.json"

ALLOWED_KEYS = {
    "anthropic_api_key",
    "anthropic_model",
    "openai_api_key",
    "openai_text_model",
    "openai_image_model",
    "hf_api_key_id",
    "hf_api_key_secret",
    "hf_model_endpoint",
    "meta_app_id",
    "meta_app_secret",
    "meta_page_access_token",
    "tiktok_client_key",
    "tiktok_client_secret",
    "tiktok_access_token",
    "public_base_url",
    "frontend_base_url",
    "pinterest_app_id",
    "pinterest_app_secret",
    "tumblr_consumer_key",
    "tumblr_consumer_secret",
    "reddit_client_id",
    "reddit_client_secret",
    "quora_profile_url",
}

SECRET_KEYS = {
    "anthropic_api_key",
    "openai_api_key",
    "hf_api_key_secret",
    "meta_app_secret",
    "meta_page_access_token",
    "tiktok_client_secret",
    "tiktok_access_token",
    "pinterest_app_secret",
    "tumblr_consumer_secret",
    "reddit_client_secret",
}


def _read_file() -> dict[str, Any]:
    if not RUNTIME_PATH.exists():
        return {}
    try:
        data = json.loads(RUNTIME_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def load_runtime_overrides() -> dict[str, Any]:
    raw = _read_file()
    out: dict[str, Any] = {}
    for key, value in raw.items():
        if key not in ALLOWED_KEYS or value is None:
            continue
        out[key] = str(value).strip()
    return out


def save_runtime_overrides(patch: dict[str, Any]) -> dict[str, Any]:
    current = _read_file()
    for key, value in patch.items():
        if key not in ALLOWED_KEYS:
            continue
        if value is None:
            continue
        if isinstance(value, str) and value.strip() == "":
            # Champ secret vide = garder la valeur existante
            continue
        current[key] = str(value).strip()

    RUNTIME_PATH.parent.mkdir(parents=True, exist_ok=True)
    RUNTIME_PATH.write_text(
        json.dumps(current, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    if hasattr(get_settings, "cache_clear"):
        get_settings.cache_clear()
    try:
        from app.core.config import _base_settings

        _base_settings.cache_clear()
    except Exception:
        pass
    return load_runtime_overrides()


def mask_secret(value: str | None) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "••••••••"
    return f"{value[:4]}…{value[-4:]}"


def clear_runtime_key(key: str) -> None:
    if key not in ALLOWED_KEYS:
        return
    current = _read_file()
    if key in current:
        del current[key]
        RUNTIME_PATH.parent.mkdir(parents=True, exist_ok=True)
        RUNTIME_PATH.write_text(
            json.dumps(current, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        if hasattr(get_settings, "cache_clear"):
            get_settings.cache_clear()
        try:
            from app.core.config import _base_settings

            _base_settings.cache_clear()
        except Exception:
            pass
