"""Contrôle qualité IA d'une affiche : lecture du prix et des textes, comparaison à la demande."""

from __future__ import annotations

import base64
import io
import json
import re
from datetime import datetime
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.services import storage

SYSTEM = (
    "Tu es contrôleur qualité pour une enseigne de bricolage tunisienne (Bricodari). "
    "On te montre une affiche générée par IA. Lis TOUS les textes visibles, de façon littérale "
    "(chiffres, devise, orthographe). Compare avec ce qui était demandé. "
    "Réponds UNIQUEMENT par un objet JSON valide, sans markdown."
)


def _prompt(request: str, product_name: str, offer_text: str) -> str:
    return (
        "Demande d'origine : " + (request.strip() or "(non précisée)") + "\n"
        f"Produit attendu : {product_name.strip() or '(non précisé)'}\n"
        f"Prix / offre attendu : {offer_text.strip() or '(à déduire de la demande, sinon aucun)'}\n\n"
        "Contrôle :\n"
        "1. Lis tous les textes de l'affiche.\n"
        "2. Prix : identifie le prix affiché et compare au prix attendu (même nombre, même devise). "
        "Si aucun prix n'était attendu, price_ok = null.\n"
        "3. Orthographe : repère les fautes ou mots déformés (français).\n"
        "4. Textes inattendus : autre produit, faux logo de marque non demandé, texte inventé, "
        "numéro de téléphone différent de 55 59 56 56 / 56 64 41 12 si un pied de page est présent. "
        "L'enseigne légitime est « STE Brico Bouhlel » (marque Bricodari, site bricodari.tn) : ces noms et "
        "le logo « Brico Bouhlel Online Store » sont NORMAUX, ne les signale pas.\n"
        "5. Le produit visible correspond-il au produit attendu ? (product_ok : true/false/null)\n\n"
        "JSON attendu :\n"
        '{"texts": ["..."], "price_found": "", "price_expected": "", "price_ok": true|false|null, '
        '"product_ok": true|false|null, "spelling_issues": ["..."], "unexpected": ["..."], '
        '"issues": ["phrase courte en français par problème"], '
        '"verdict": "ok|warning|error", "summary": "une phrase en français"}\n'
        "verdict = error si le prix est faux ou absent alors qu'attendu, ou si le produit est faux ; "
        "warning si faute d'orthographe, texte inattendu ou doute ; sinon ok."
    )


def _prepare_image(data: bytes) -> tuple[str, str]:
    """Réduit l'image (max 1568 px) et renvoie (base64, media_type)."""
    try:
        from PIL import Image

        img = Image.open(io.BytesIO(data))
        img = img.convert("RGB")
        img.thumbnail((1568, 1568))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=88)
        return base64.b64encode(buf.getvalue()).decode(), "image/jpeg"
    except Exception:  # noqa: BLE001
        return base64.b64encode(data).decode(), "image/jpeg"


async def _load(url: str) -> bytes:
    if storage.is_local(url):
        got = storage.read_image(url)
        if not got:
            raise HTTPException(status_code=404, detail="Image introuvable sur le serveur")
        return got[0]
    got = await storage.download(url)
    if not got:
        raise HTTPException(status_code=502, detail="Impossible de lire l'image (lien expiré ?)")
    return got[0]


def _parse(text: str) -> dict[str, Any] | None:
    raw = (text or "").strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", raw, re.IGNORECASE)
    if fence:
        raw = fence.group(1).strip()
    start, end = raw.find("{"), raw.rfind("}")
    if start >= 0 and end > start:
        raw = raw[start : end + 1]
    raw = re.sub(r",\s*([}\]])", r"\1", raw)
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _list(v: Any) -> list[str]:
    if not isinstance(v, list):
        return []
    return [str(x).strip() for x in v if str(x).strip()][:12]


def _normalize(data: dict[str, Any], provider: str) -> dict[str, Any]:
    verdict = str(data.get("verdict") or "").lower()
    price_ok = data.get("price_ok")
    product_ok = data.get("product_ok")
    issues = _list(data.get("issues"))
    if verdict not in {"ok", "warning", "error"}:
        verdict = "ok"
    # Cohérence : on ne laisse pas passer un prix faux
    if price_ok is False or product_ok is False:
        verdict = "error"
    elif verdict == "ok" and (issues or _list(data.get("spelling_issues")) or _list(data.get("unexpected"))):
        verdict = "warning"
    return {
        "verdict": verdict,
        "summary": str(data.get("summary") or "").strip(),
        "price_found": str(data.get("price_found") or "").strip(),
        "price_expected": str(data.get("price_expected") or "").strip(),
        "price_ok": price_ok if isinstance(price_ok, bool) else None,
        "product_ok": product_ok if isinstance(product_ok, bool) else None,
        "texts": _list(data.get("texts")),
        "spelling_issues": _list(data.get("spelling_issues")),
        "unexpected": _list(data.get("unexpected")),
        "issues": issues,
        "provider": provider,
        "checked_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
    }


async def _ask_claude(b64: str, media: str, prompt: str) -> str:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=90) as client:
        resp = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.anthropic_api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": settings.anthropic_model,
                "max_tokens": 1200,
                "system": SYSTEM,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "image", "source": {"type": "base64", "media_type": media, "data": b64}},
                            {"type": "text", "text": prompt},
                        ],
                    }
                ],
            },
        )
    if resp.status_code in {401, 403}:
        raise HTTPException(status_code=400, detail="Clé Claude refusée — vérifiez Paramètres")
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Erreur Claude ({resp.status_code}) {resp.text[:160]}")
    data = resp.json()
    return "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")


async def _ask_openai(b64: str, media: str, prompt: str) -> str:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=90) as client:
        resp = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.openai_api_key}"},
            json={
                "model": settings.openai_text_model or "gpt-4o-mini",
                "max_tokens": 1200,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {"type": "image_url", "image_url": {"url": f"data:{media};base64,{b64}"}},
                        ],
                    },
                ],
            },
        )
    if resp.status_code in {401, 403}:
        raise HTTPException(status_code=400, detail="Clé OpenAI refusée — vérifiez Paramètres")
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Erreur OpenAI ({resp.status_code}) {resp.text[:160]}")
    return (resp.json().get("choices") or [{}])[0].get("message", {}).get("content", "")


async def check_poster(
    image_url: str,
    *,
    request: str = "",
    product_name: str = "",
    offer_text: str = "",
) -> dict[str, Any]:
    settings = get_settings()
    if not settings.anthropic_api_key and not settings.openai_api_key:
        raise HTTPException(
            status_code=400,
            detail="Contrôle IA indisponible : ajoutez une clé Claude ou OpenAI dans Paramètres",
        )
    data = await _load(image_url)
    b64, media = _prepare_image(data)
    prompt = _prompt(request, product_name, offer_text)

    errors: list[str] = []
    for provider, key, ask in (
        ("claude", settings.anthropic_api_key, _ask_claude),
        ("openai", settings.openai_api_key, _ask_openai),
    ):
        if not key:
            continue
        try:
            text = await ask(b64, media, prompt)
            parsed = _parse(text)
            if parsed:
                return _normalize(parsed, provider)
            errors.append(f"{provider}: réponse illisible")
        except HTTPException as exc:
            errors.append(f"{provider}: {exc.detail}")
        except httpx.TimeoutException:
            errors.append(f"{provider}: délai dépassé")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{provider}: {exc}")
    raise HTTPException(status_code=502, detail="Contrôle impossible — " + " | ".join(errors))
