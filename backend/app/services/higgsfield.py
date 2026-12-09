"""Génération visuelle via API Higgsfield. Stub placeholder si pas de clés."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from app.core.config import get_settings

ASPECT_BY_FORMAT = {
    "feed": "1:1",
    "story": "9:16",
    "reel": "9:16",
    "landscape": "16:9",
}

# Variantes DANS le style choisi par le client (pas 4 univers totalement différents)
STYLE_VARIANTS_BY_MODE = {
    "studio": [
        {
            "label": "Studio face",
            "prompt": (
                "Photorealistic ecommerce catalog photo of {base}. Centered on pure white seamless background, "
                "softbox studio lighting, sharp focus, realistic materials, square 1:1. "
                "NO text, NO letters, NO logos, NO price, NO watermark, NO fake packaging typography."
            ),
        },
        {
            "label": "Studio 3/4",
            "prompt": (
                "Photorealistic studio product shot of {base}, slight 3/4 angle, white background, "
                "soft shadow under object, premium hardware catalog look. "
                "NO text overlays, NO gibberish letters, NO banners."
            ),
        },
        {
            "label": "Studio détail",
            "prompt": (
                "Close-up photorealistic detail of {base} on white studio backdrop, "
                "crisp edges, commercial product photography. NO text, NO logos drawn by AI."
            ),
        },
        {
            "label": "Studio hero",
            "prompt": (
                "Hero product photo of {base}, centered, generous negative space, white seamless, "
                "soft daylight studio. Photoreal only. Absolutely no readable text in the image."
            ),
        },
    ],
    "magasin": [
        {
            "label": "Rayon",
            "prompt": (
                "Photorealistic photo of {base} in a Tunisian hardware store aisle, natural daylight, "
                "shelves softly blurred behind, documentary retail look. NO text overlays, NO fake signs with gibberish."
            ),
        },
        {
            "label": "Atelier",
            "prompt": (
                "Photorealistic scene: {base} on a workbench in a real workshop, tools around, "
                "warm practical light. No posters, no AI text, no watermarks."
            ),
        },
        {
            "label": "Chantier",
            "prompt": (
                "Photorealistic on-site construction / plumbing context with {base} as the hero object, "
                "natural light, authentic materials. No text graphics."
            ),
        },
        {
            "label": "Main pro",
            "prompt": (
                "Photorealistic hands of a professional holding or installing {base}, shallow depth of field, "
                "hardware-store realism. No text, no logos invented by AI."
            ),
        },
    ],
    "promo": [
        {
            "label": "Promo clean",
            "prompt": (
                "Clean modern retail promo visual of {base} on navy background with subtle orange accent light. "
                "Product is photorealistic and sharp. Prefer NO text; if any mark appears keep blank shapes only. "
                "No misspelled brand names, no gibberish typography."
            ),
        },
        {
            "label": "Promo contraste",
            "prompt": (
                "High-contrast promotional product shot of {base}, dark background, rim light, "
                "premium ecommerce look. Absolutely no readable text or fake logos."
            ),
        },
        {
            "label": "Promo orange",
            "prompt": (
                "Bricodari-inspired promo frame: photoreal {base} centered, soft orange glow accents, "
                "navy depth. No letters, no price stickers, no AI text artifacts."
            ),
        },
        {
            "label": "Promo minimal",
            "prompt": (
                "Minimal promotional composition with {base} as hero, simple geometric color blocks navy/orange, "
                "photoreal product only. Zero typography in the image."
            ),
        },
    ],
    "pack": [
        {
            "label": "Pack rangé",
            "prompt": (
                "Photorealistic neat pack composition of {base} on light grey seamless, "
                "products aligned, soft shadows, ecommerce catalog. NO text, NO fake labels."
            ),
        },
        {
            "label": "Pack groupé",
            "prompt": (
                "Photorealistic grouped product pack shot for {base}, light background, "
                "balanced arrangement. No typography, no gibberish packaging text invented by AI."
            ),
        },
        {
            "label": "Pack premium",
            "prompt": (
                "Premium catalog pack photo of {base}, soft gradient backdrop, elegant spacing. "
                "Photoreal materials only. No readable text overlays."
            ),
        },
        {
            "label": "Pack rayon",
            "prompt": (
                "Photorealistic hardware-store display of the pack items for {base}, natural light. "
                "No AI text, no misspelled signs."
            ),
        },
    ],
}


def _placeholder_images(prompt: str, count: int = 4, *, visual_style: str = "studio") -> list[dict[str, str]]:
    styles = STYLE_VARIANTS_BY_MODE.get(visual_style) or STYLE_VARIANTS_BY_MODE["studio"]
    out = []
    for i in range(count):
        seed = quote(f"{prompt[:40]}-{visual_style}-{i}")
        style = styles[i % len(styles)]
        out.append(
            {
                "url": f"https://picsum.photos/seed/{seed}/1080/1080",
                "source": "demo",
                "style": style["label"],
            }
        )
    return out


def _product_subject(base_prompt: str) -> str:
    """Extrait un sujet produit court pour Higgsfield (évite les longs prompts qui partent en vrille)."""
    text = (base_prompt or "Bricodari hardware product").strip()
    # Garder la 1re phrase utile
    for sep in (". ", " — ", " | ", "\n"):
        if sep in text:
            text = text.split(sep, 1)[0]
            break
    text = text.strip(" ,.-–—")[:180]
    return text or "Bricodari hardware product"


def _styled_prompts(
    base_prompt: str,
    count: int,
    *,
    content_type: str = "product",
    visual_style: str = "studio",
) -> list[dict[str, str]]:
    style_key = (visual_style or "studio").strip().lower()
    if (content_type or "").strip().lower() == "pack" and style_key not in STYLE_VARIANTS_BY_MODE:
        style_key = "pack"
    if style_key not in STYLE_VARIANTS_BY_MODE:
        style_key = "studio"

    styles = STYLE_VARIANTS_BY_MODE[style_key]
    base = _product_subject(base_prompt)
    variants = []
    for i in range(count):
        style = styles[i % len(styles)]
        variants.append(
            {
                "label": style["label"],
                "prompt": (
                    style["prompt"].format(base=base)
                    + " Photorealistic hardware product only. Do not invent brand spellings. "
                    "Do not render unreadable text."
                ),
            }
        )
    return variants


def _http_error(resp: httpx.Response) -> HTTPException:
    detail = ""
    try:
        detail = str(resp.json())[:200]
    except Exception:
        detail = resp.text[:200]
    blob = detail.lower()
    if resp.status_code == 402 or "credit" in blob or "balance" in blob:
        return HTTPException(
            status_code=402,
            detail="Crédits Higgsfield insuffisants — recharge sur open.higgsfield.ai/billing",
        )
    if resp.status_code in {401, 403}:
        return HTTPException(status_code=400, detail="Clés Studio visuel refusées — vérifie Paramètres")
    return HTTPException(status_code=502, detail=f"Erreur Higgsfield ({resp.status_code}) {detail}".strip())


async def _generate_one(
    client: httpx.AsyncClient,
    *,
    endpoint: str,
    auth_headers: dict[str, str],
    prompt: str,
    aspect: str,
    style_label: str,
) -> dict[str, str]:
    headers = {
        **auth_headers,
        "Idempotency-Key": str(uuid.uuid4()),
    }
    submit = await client.post(
        endpoint,
        headers=headers,
        json={
            "prompt": prompt,
            "aspect_ratio": aspect,
            "resolution": "1080p",
            # False = respecte mieux le style choisi (évite dérives texte / posters)
            "enhance_prompt": False,
            "batch_size": 1,
        },
    )
    if submit.status_code >= 400:
        raise _http_error(submit)

    handle = submit.json()
    settings = get_settings()
    status_url = handle.get("status_url") or f"{settings.hf_api_base}/requests/{handle.get('request_id')}/status"

    for _ in range(60):
        status_resp = await client.get(status_url, headers=headers)
        if status_resp.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"Erreur statut Higgsfield ({status_resp.status_code})",
            )
        body = status_resp.json()
        state = body.get("status")
        if state == "completed":
            images = body.get("images") or []
            url = ""
            if images:
                url = images[0].get("url") or ""
            if not url:
                raise HTTPException(status_code=502, detail=f"Higgsfield sans URL ({style_label})")
            return {"url": url, "source": "higgsfield", "style": style_label}
        if state in {"failed", "nsfw", "canceled"}:
            raise HTTPException(
                status_code=502,
                detail=f"Génération Higgsfield échouée ({style_label}): {state}",
            )
        await asyncio.sleep(2)

    raise HTTPException(status_code=504, detail=f"Timeout Higgsfield ({style_label})")


async def generate_images(
    prompt: str,
    *,
    format: str = "feed",
    batch_size: int = 4,
    content_type: str = "product",
    visual_style: str = "studio",
) -> dict[str, Any]:
    settings = get_settings()
    aspect = ASPECT_BY_FORMAT.get(format, "1:1")
    batch_size = max(1, min(4, int(batch_size or 4)))
    variants = _styled_prompts(
        prompt,
        batch_size,
        content_type=content_type,
        visual_style=visual_style,
    )

    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        return {
            "mode": "demo",
            "status": "completed",
            "images": _placeholder_images(
                prompt or "bricodari",
                batch_size,
                visual_style=visual_style or "studio",
            ),
            "message": "",
        }

    auth_headers = {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }
    endpoint = f"{settings.hf_api_base}/{settings.hf_model_endpoint.lstrip('/')}"

    try:
        async with httpx.AsyncClient(timeout=180) as client:
            # Appels séparés = styles vraiment différents (pas un batch clone)
            tasks = [
                _generate_one(
                    client,
                    endpoint=endpoint,
                    auth_headers=auth_headers,
                    prompt=v["prompt"],
                    aspect=aspect,
                    style_label=v["label"],
                )
                for v in variants
            ]
            results = await asyncio.gather(*tasks, return_exceptions=True)
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Délai dépassé vers Higgsfield") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Erreur Higgsfield: {exc}") from exc

    images: list[dict[str, str]] = []
    errors: list[str] = []
    for item in results:
        if isinstance(item, HTTPException):
            # Si tout échoue on remonte ; sinon on garde les réussites
            errors.append(item.detail if isinstance(item.detail, str) else str(item.detail))
        elif isinstance(item, Exception):
            errors.append(str(item)[:160])
        elif item:
            images.append(item)

    if not images:
        msg = errors[0] if errors else "Échec génération Higgsfield"
        if any(x in msg.lower() for x in ("crédit", "credit", "balance", "402")):
            raise HTTPException(
                status_code=402,
                detail="Crédits Higgsfield insuffisants — recharge sur open.higgsfield.ai/billing",
            )
        raise HTTPException(status_code=502, detail=msg)

    return {
        "mode": "higgsfield",
        "status": "completed",
        "images": images,
        "message": "" if len(images) == batch_size else f"{len(images)}/{batch_size} styles générés",
    }
