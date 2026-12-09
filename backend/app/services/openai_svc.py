"""Textes et images via OpenAI (ChatGPT). Stub démo si pas de clé."""

from __future__ import annotations

import asyncio
import base64
import json
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from app.core.config import get_settings


def _openai_http_error(resp: httpx.Response) -> HTTPException:
    detail = ""
    code = ""
    err_type = ""
    try:
        err = resp.json().get("error") or {}
        detail = str(err.get("message") or "")[:220]
        code = str(err.get("code") or "")
        err_type = str(err.get("type") or "")
    except Exception:
        detail = (resp.text or "")[:220]

    blob = f"{detail} {code} {err_type}".lower()
    if (
        resp.status_code == 429
        or "insufficient_quota" in blob
        or "credit_balance" in blob
        or "billing" in blob
    ):
        return HTTPException(
            status_code=402,
            detail="Crédits OpenAI épuisés — ajoute des crédits sur platform.openai.com → Billing",
        )
    if resp.status_code in {401, 403}:
        return HTTPException(status_code=400, detail="Clé ChatGPT refusée — vérifie Paramètres")
    if "does not exist" in blob or "model" in blob and "not" in blob:
        return HTTPException(
            status_code=400,
            detail=f"Modèle image invalide — utilise gpt-image-2.6-flare ({detail[:120]})",
        )
    return HTTPException(
        status_code=502,
        detail=f"Erreur OpenAI ({resp.status_code}) {detail}".strip(),
    )


# Tailles GPT Image (dall-e-3 retiré mai 2026)
ASPECT_SIZE = {
    "feed": "1024x1024",
    "story": "1024x1536",
    "reel": "1024x1536",
    "landscape": "1536x1024",
}


def _demo_variants(brief: dict[str, Any]) -> dict[str, Any]:
    # Réutilise les démos Claude (pack + produit)
    from app.services.claude import _demo_variants as claude_demo

    return claude_demo(brief)


def _placeholder_images(prompt: str, count: int = 4) -> list[dict[str, str]]:
    out = []
    for i in range(count):
        seed = quote(f"{prompt[:40]}-{i}")
        out.append({"url": f"https://picsum.photos/seed/{seed}/1080/1080", "source": "demo"})
    return out


async def generate_copy(brief: dict[str, Any]) -> dict[str, Any]:
    settings = get_settings()
    if not settings.openai_api_key:
        return _demo_variants(brief)

    networks = brief.get("networks") or []
    if isinstance(networks, str):
        networks = [n.strip() for n in networks.split(",") if n.strip()]
    if not networks:
        networks = [brief.get("network") or "instagram"]

    is_pack = (brief.get("content_type") or "product").strip().lower() == "pack"
    if is_pack:
        system = (
            "Tu es un copywriter retail pour Bricodari.tn (STE Brico Bouhlel, Tunisie). "
            "Posts OFFRE FLASH PACK multi-produits. JSON uniquement: variants "
            "(caption, hashtags, image_prompt). Caption FR, image_prompt EN flyer Facebook."
        )
        user = (
            f"PACK: {brief.get('product_name')}\n"
            f"Prix: {brief.get('offer_text')}\n"
            f"Items:\n{brief.get('pack_items')}\n"
            f"Ton: {brief.get('tone')}\n"
            f"Réseaux: {', '.join(networks)}\n"
            "3 variantes. image_prompt = affiche OFFRE FLASH + liste + badge prix + footer Bricodari."
        )
    else:
        system = (
            "Tu es un copywriter retail pour Bricodari (bricolage, Tunisie). "
            "Réponds uniquement en JSON valide avec la clé variants (liste de 3 objets: "
            "caption, hashtags, image_prompt). Français. Pas de markdown."
        )
        user = (
            f"Produit: {brief.get('product_name')}\n"
            f"Offre: {brief.get('offer_text')}\n"
            f"Ton: {brief.get('tone')}\n"
            f"Réseaux: {', '.join(networks)}\n"
            f"Format: {brief.get('format')}\n"
            "Génère 3 variantes + hashtags + prompt image détaillé (anglais pour l'image)."
        )

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.openai_text_model,
                    "temperature": 0.8,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                },
            )
            if resp.status_code >= 400:
                raise _openai_http_error(resp)
            content = resp.json()["choices"][0]["message"]["content"]
            parsed = json.loads(content)
            parsed["mode"] = "openai"
            return parsed
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Délai dépassé vers OpenAI") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Erreur ChatGPT: {exc}") from exc


def _persist_b64_image(b64_data: str) -> str:
    settings = get_settings()
    upload_root = Path(settings.upload_dir)
    upload_root.mkdir(parents=True, exist_ok=True)
    name = f"openai-{uuid.uuid4().hex}.png"
    path = upload_root / name
    path.write_bytes(base64.b64decode(b64_data))
    return f"/uploads/{name}"


async def _one_image(client: httpx.AsyncClient, prompt: str, size: str, api_key: str, model: str) -> str:
    payload: dict[str, Any] = {
        "model": model,
        "prompt": prompt,
        "size": size,
        "n": 1,
    }
    # Les modèles GPT Image renvoient surtout du b64 ; dall-e (legacy) utilisait url
    if not str(model).startswith("dall-e"):
        payload["output_format"] = "png"

    resp = await client.post(
        "https://api.openai.com/v1/images/generations",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json=payload,
    )
    if resp.status_code >= 400:
        raise _openai_http_error(resp)
    data = resp.json()["data"][0]
    if data.get("b64_json"):
        return _persist_b64_image(data["b64_json"])
    if data.get("url"):
        return data["url"]
    raise HTTPException(status_code=502, detail="Réponse image OpenAI vide")


async def generate_images(
    prompt: str,
    *,
    format: str = "feed",
    batch_size: int = 4,
) -> dict[str, Any]:
    settings = get_settings()
    batch_size = max(1, min(4, batch_size))
    size = ASPECT_SIZE.get(format, "1024x1024")

    if not settings.openai_api_key:
        return {
            "mode": "demo",
            "status": "completed",
            "images": _placeholder_images(prompt or "bricodari", batch_size),
            "message": "",
        }

    from app.services.higgsfield import STYLE_VARIANTS, _styled_prompts

    variants = _styled_prompts(prompt, batch_size)
    async with httpx.AsyncClient(timeout=180) as client:
        tasks = [
            _one_image(
                client,
                v["prompt"],
                size,
                settings.openai_api_key,
                settings.openai_image_model,
            )
            for v in variants
        ]
        urls = await asyncio.gather(*tasks, return_exceptions=True)

    images = []
    errors = []
    for idx, item in enumerate(urls):
        label = variants[idx]["label"] if idx < len(variants) else STYLE_VARIANTS[0]["label"]
        if isinstance(item, HTTPException):
            raise item
        if isinstance(item, Exception):
            errors.append(str(item)[:160])
        elif item:
            images.append({"url": item, "source": "openai", "style": label})

    if not images:
        msg = errors[0] if errors else "Échec génération image OpenAI"
        if any(x in msg.lower() for x in ("quota", "credit", "billing", "429")):
            raise HTTPException(
                status_code=402,
                detail="Crédits OpenAI épuisés — ajoute des crédits sur platform.openai.com → Billing",
            )
        raise HTTPException(status_code=502, detail=msg)

    return {
        "mode": "openai",
        "status": "completed",
        "images": images,
        "message": "",
    }


async def test_connection() -> dict[str, Any]:
    settings = get_settings()
    if not settings.openai_api_key:
        return {"ok": False, "status": "missing", "message": "Clé ChatGPT absente"}
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.get(
                "https://api.openai.com/v1/models",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
            )
            if resp.status_code in {401, 403}:
                return {"ok": False, "status": "invalid", "message": "Clé ChatGPT refusée"}
            if resp.status_code != 200:
                detail = ""
                try:
                    detail = str(resp.json().get("error", {}).get("message") or resp.text)[:160]
                except Exception:
                    detail = resp.text[:160]
                if "insufficient_quota" in detail or "billing" in detail.lower() or "credit" in detail.lower():
                    return {
                        "ok": False,
                        "status": "no_credits",
                        "message": "Clé OK — crédits OpenAI insuffisants (Billing)",
                    }
                return {
                    "ok": False,
                    "status": "error",
                    "message": f"Échec ChatGPT ({resp.status_code}) {detail}".strip(),
                }

            # /models peut réussir sans crédits — mini appel pour détecter le solde
            probe = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.openai_text_model,
                    "max_tokens": 1,
                    "messages": [{"role": "user", "content": "ok"}],
                },
            )
            if probe.status_code == 200:
                return {"ok": True, "status": "verified", "message": "Connexion ChatGPT vérifiée"}
            try:
                err = probe.json().get("error") or {}
                probe_detail = str(err.get("message") or probe.text)[:160]
                probe_code = str(err.get("code") or "")
            except Exception:
                probe_detail = probe.text[:160]
                probe_code = ""
            blob = f"{probe_detail} {probe_code}".lower()
            if (
                probe.status_code == 429
                or "insufficient_quota" in blob
                or "credit" in blob
                or "billing" in blob
            ):
                return {
                    "ok": False,
                    "status": "no_credits",
                    "message": "Clé OK — crédits OpenAI épuisés (Billing → Add credits)",
                }
            if probe.status_code in {401, 403}:
                return {"ok": False, "status": "invalid", "message": "Clé ChatGPT refusée"}
            return {
                "ok": False,
                "status": "error",
                "message": f"Échec ChatGPT ({probe.status_code}) {probe_detail}".strip(),
            }
    except httpx.TimeoutException:
        return {"ok": False, "status": "error", "message": "Délai dépassé vers OpenAI"}
    except Exception as exc:
        return {"ok": False, "status": "error", "message": f"Erreur ChatGPT: {exc}"}
