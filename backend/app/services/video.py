"""Animation d'une affiche en clip vidéo (Reel / TikTok) via Higgsfield image-to-video.

La génération prend 1 à 3 minutes : on soumet la requête, on garde son
`request_id`, puis le frontend interroge le statut jusqu'à la fin.
"""

from __future__ import annotations

import uuid
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.services import storage
from app.services.ads_studio import _hf_error, public_ref

MOTION_PRESETS: dict[str, str] = {
    "push_in": "Slow cinematic push-in towards the product, gentle depth of field.",
    "orbit": "Smooth slow camera orbit around the product, studio lighting.",
    "light_sweep": "Static camera, a soft light sweep glides across the product surface.",
    "float": "The product floats gently up and down with a subtle shadow, static camera.",
}

# Les vidéos IA déforment facilement les textes : on demande de figer prix et écritures.
_KEEP_POSTER = (
    " Keep all text, prices, logos and banners perfectly static, sharp and readable."
    " Do not add, remove or change any text. No distortion of the product."
)

DURATIONS = (5, 10)


def _auth() -> dict[str, str]:
    settings = get_settings()
    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        raise HTTPException(status_code=400, detail="Clés Higgsfield absentes — configurez-les dans Paramètres")
    return {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }


def build_prompt(motion: str, extra: str = "") -> str:
    base = MOTION_PRESETS.get(motion) or MOTION_PRESETS["push_in"]
    extra = (extra or "").strip()
    return f"{base} {extra}".strip() + _KEEP_POSTER


async def start(image_url: str, prompt: str, duration: int = 5) -> str:
    """Soumet l'animation et renvoie le `request_id` Higgsfield."""
    settings = get_settings()
    auth = _auth()
    public = await public_ref(image_url)
    if not public:
        raise HTTPException(status_code=400, detail="Image de l'affiche introuvable pour l'animation")
    duration = duration if duration in DURATIONS else 5
    endpoint = f"{settings.hf_api_base}/{settings.hf_video_endpoint.lstrip('/')}"
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            endpoint,
            headers={**auth, "Idempotency-Key": str(uuid.uuid4())},
            json={
                "prompt": prompt,
                "image_url": public,
                "duration": duration,
                "negative_prompt": "blurry text, warped letters, changed prices, extra logos, distortion",
            },
        )
    if resp.status_code >= 400:
        raise _hf_error(resp)
    request_id = (resp.json() or {}).get("request_id")
    if not request_id:
        raise HTTPException(status_code=502, detail="Higgsfield n'a pas renvoyé d'identifiant de requête")
    return str(request_id)


async def check(request_id: str) -> dict[str, Any]:
    """Statut de la génération. Une fois terminée, le MP4 est copié dans `uploads/videos`."""
    settings = get_settings()
    auth = _auth()
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
        resp = await client.get(f"{settings.hf_api_base}/requests/{request_id}/status", headers=auth)
        if resp.status_code >= 400:
            raise _hf_error(resp)
        body = resp.json() or {}
        state = body.get("status") or ""
        if state == "completed":
            remote = ((body.get("video") or {}).get("url")) or ""
            if not remote:
                return {"status": "failed", "error": "Higgsfield n'a pas renvoyé de vidéo"}
            got = await client.get(remote)
            if got.status_code >= 400:
                # Lien distant temporaire, mais mieux que rien
                return {"status": "completed", "url": remote}
            try:
                return {"status": "completed", "url": storage.save_video_bytes(got.content)}
            except ValueError:
                return {"status": "completed", "url": remote}
        if state in {"failed", "nsfw", "canceled"}:
            msg = {"nsfw": "Contenu refusé par le filtre Higgsfield", "canceled": "Génération annulée"}.get(
                state, "La génération vidéo a échoué"
            )
            return {"status": "failed", "error": msg}
        return {"status": "processing"}
