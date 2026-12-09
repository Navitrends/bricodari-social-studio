"""Génération de textes / prompts image via Claude. Stub si pas de clé API."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import get_settings


def _extract_json_object(text: str) -> dict[str, Any] | None:
    """Récupère un objet JSON même si Claude ajoute du markdown / coupe un peu."""
    raw = (text or "").strip()
    if not raw:
        return None

    # Enlever fences ```json ... ```
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", raw, re.IGNORECASE)
    if fence:
        raw = fence.group(1).strip()

    candidates = [raw]
    start = raw.find("{")
    end = raw.rfind("}")
    if start >= 0 and end > start:
        candidates.append(raw[start : end + 1])

    for cand in candidates:
        try:
            data = json.loads(cand)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass

    # Réparations légères : trailing commas, newlines brutes dans strings
    repaired = candidates[-1] if candidates else raw
    repaired = re.sub(r",\s*([}\]])", r"\1", repaired)
    try:
        data = json.loads(repaired)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass

    # Dernier recours : reconstruire variants via regex
    variants: list[dict[str, str]] = []
    for block in re.finditer(
        r'"caption"\s*:\s*"(.*?)"\s*,\s*"hashtags"\s*:\s*"(.*?)"\s*,\s*"image_prompt"\s*:\s*"(.*?)"',
        repaired,
        re.DOTALL,
    ):
        cap, tags, prompt = block.groups()
        variants.append(
            {
                "caption": bytes(cap, "utf-8").decode("unicode_escape", errors="ignore"),
                "hashtags": bytes(tags, "utf-8").decode("unicode_escape", errors="ignore"),
                "image_prompt": bytes(prompt, "utf-8").decode("unicode_escape", errors="ignore"),
            }
        )
    if variants:
        return {"variants": variants[:3]}
    return None


def _normalize_variants(parsed: dict[str, Any] | None, brief: dict[str, Any]) -> dict[str, Any]:
    if not parsed or not isinstance(parsed.get("variants"), list) or not parsed["variants"]:
        return _demo_variants(brief)
    clean = []
    for item in parsed["variants"][:3]:
        if not isinstance(item, dict):
            continue
        clean.append(
            {
                "caption": str(item.get("caption") or "").strip(),
                "hashtags": str(item.get("hashtags") or "").strip(),
                "image_prompt": str(item.get("image_prompt") or "").strip(),
            }
        )
    if not clean or not any(v["caption"] for v in clean):
        return _demo_variants(brief)
    return {"variants": clean}


def _is_pack(brief: dict[str, Any]) -> bool:
    return (brief.get("content_type") or "product").strip().lower() == "pack"


def _pack_image_prompt(title: str, offer: str, items: str) -> str:
    items_clean = (items or "").strip() or "pack contents listed"
    return (
        f"Clean ecommerce pack composition for Bricodari pack '{title}'. "
        f"Neat product photography collage on light grey background ({items_clean}). "
        f"Subtle quantity labels, elegant price mention '{offer}', soft Bricodari branding. "
        f"Square 1:1 premium retail catalog style. "
        f"NOT a Facebook post, NOT a newsfeed screenshot, NOT a copied social UI layout, no watermark."
    )


def _demo_variants(brief: dict[str, Any]) -> dict[str, Any]:
    product = brief.get("product_name") or "Produit Bricodari"
    offer = brief.get("offer_text") or "Offre limitée"
    tone = brief.get("tone") or "promo"
    networks = brief.get("networks") or []
    if isinstance(networks, str):
        networks = [n.strip() for n in networks.split(",") if n.strip()]
    if not networks:
        networks = [brief.get("network") or "instagram"]
    network = ", ".join(networks)
    items = (brief.get("pack_items") or "").strip()

    if _is_pack(brief):
        title = product or "PACK BRICODARI"
        return {
            "mode": "demo",
            "variants": [
                {
                    "caption": f"{title}\n\n{items or 'Pack complet'}\n\n💰 {offer} — dispo chez Bricodari.\nbricodari.tn · 55 59 56 56",
                    "hashtags": "#Bricodari #Pack #Promo #Tunisie #BricoBouhlel",
                    "image_prompt": _pack_image_prompt(title, offer, items),
                },
                {
                    "caption": f"{title}\nTout inclus pour {offer}.\n{items or ''}\nSTE Brico Bouhlel — bricodari.tn",
                    "hashtags": "#Bricodari #BonPlan #PackComplet #Maison",
                    "image_prompt": _pack_image_prompt(title, offer, items),
                },
                {
                    "caption": f"{title} à {offer}. Contenu du pack détaillé. Commandez chez Bricodari.",
                    "hashtags": "#Bricodari #Promo #Hardware #Tunisie",
                    "image_prompt": _pack_image_prompt(title, offer, items),
                },
            ],
        }

    return {
        "mode": "demo",
        "variants": [
            {
                "caption": f"🔥 {product} — {offer}. Dispo chez Bricodari, stock limité.",
                "hashtags": "#Bricodari #Bricolage #Promo #Tunisie #Outillage",
                "image_prompt": (
                    f"Professional retail social media poster for {product}, "
                    f"offer '{offer}', clean navy and orange brand colors, "
                    f"modern hardware store aesthetic, high quality product photography, "
                    f"{network} {tone} campaign, no watermark"
                ),
            },
            {
                "caption": f"{product} : {offer}. Qualité pro, prix malin — Bricodari.tn",
                "hashtags": "#Bricodari #PromoDuWeekEnd #DIY #Maison",
                "image_prompt": (
                    f"Lifestyle product shot of {product} with bold price badge '{offer}', "
                    f"Bricodari brand look, sharp studio lighting, social-ready composition"
                ),
            },
            {
                "caption": f"Ne ratez pas {product}. {offer}. Passez chez Bricodari ou commandez en ligne.",
                "hashtags": "#Bricodari #BonPlan #Outillage #Jardin",
                "image_prompt": (
                    f"Bold promotional graphic for {product}, '{offer}' callout, "
                    f"navy background, orange accents, retail poster style for {network}"
                ),
            },
        ],
    }


def _looks_like_openai_key(key: str) -> bool:
    k = (key or "").strip()
    if k.startswith("sk-ant-"):
        return False
    return k.startswith("sk-proj-") or k.startswith("sk-")


async def generate_copy(brief: dict[str, Any]) -> dict[str, Any]:
    settings = get_settings()
    if not settings.anthropic_api_key:
        return _demo_variants(brief)

    if _looks_like_openai_key(settings.anthropic_api_key):
        raise HTTPException(
            status_code=400,
            detail="Clé Claude invalide (clé OpenAI détectée) — utilise le bloc ChatGPT",
        )

    if _is_pack(brief):
        system = (
            "Tu es un copywriter retail pour Bricodari.tn / STE Brico Bouhlel (Tunisie). "
            "Tu crées des posts Instagram/Facebook pour des PACKS multi-produits. "
            "Réponds uniquement en JSON valide avec la clé variants (liste de 3 objets: "
            "caption, hashtags, image_prompt). Français pour caption/hashtags. "
            "image_prompt en anglais: composition catalogue ecommerce propre, "
            "PAS un faux post Facebook / PAS de chrome réseau social. Pas de markdown."
        )
        user = (
            f"Type: PACK\n"
            f"Titre du pack: {brief.get('product_name')}\n"
            f"Prix / offre: {brief.get('offer_text')}\n"
            f"Contenu du pack (une ligne = un item):\n{brief.get('pack_items') or '(non précisé)'}\n"
            f"Ton: {brief.get('tone')}\n"
            f"Réseaux: {', '.join((brief.get('networks') or []) or [brief.get('network') or 'instagram'])}\n"
            f"Format: {brief.get('format')}\n"
            "Pour chaque variante: caption promo claire (emojis OK, bricodari.tn), hashtags, "
            "et image_prompt = collage produits propre + prix, style catalogue — "
            "interdire explicitement Facebook UI / newsfeed mockup / bannière OFFRE FLASH copiée."
        )
    else:
        system = (
            "Tu es un copywriter retail pour Bricodari (bricolage, Tunisie). "
            "Réponds UNIQUEMENT un objet JSON valide (pas de markdown, pas de texte autour) "
            "avec la clé variants: liste de 3 objets {caption, hashtags, image_prompt}. "
            "caption/hashtags en français. image_prompt en anglais, MAX 240 caractères. "
            "Pas de retours à la ligne dans les chaînes JSON (utilise \\n si besoin)."
        )
        user = (
            f"Produit: {brief.get('product_name')}\n"
            f"Offre: {brief.get('offer_text')}\n"
            f"Ton: {brief.get('tone')}\n"
            f"Réseaux: {', '.join((brief.get('networks') or []) or [brief.get('network') or 'instagram'])}\n"
            f"Format: {brief.get('format')}\n"
            "Génère 3 variantes courtes + hashtags + prompt image compact."
        )

    # Même contrainte de compacité pour les packs
    if _is_pack(brief):
        system = (
            "Tu es un copywriter retail pour Bricodari.tn. "
            "Réponds UNIQUEMENT un objet JSON valide (pas de markdown) "
            "avec variants: 3 objets {caption, hashtags, image_prompt}. "
            "caption/hashtags FR. image_prompt EN, MAX 240 caractères, style catalogue. "
            "Pas de chrome Facebook. Pas de retours à la ligne bruts dans le JSON."
        )

    try:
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
                    "max_tokens": 2500,
                    "system": system,
                    "messages": [{"role": "user", "content": user}],
                },
            )
            if resp.status_code in {401, 403}:
                raise HTTPException(status_code=400, detail="Clé Claude refusée — vérifie Paramètres")
            if resp.status_code >= 400:
                detail = ""
                try:
                    detail = str(resp.json())[:180]
                except Exception:
                    detail = resp.text[:180]
                raise HTTPException(
                    status_code=502,
                    detail=f"Erreur Claude ({resp.status_code}) {detail}".strip(),
                )
            data = resp.json()
            text = "".join(
                block.get("text", "")
                for block in data.get("content", [])
                if block.get("type") == "text"
            )
            parsed = _normalize_variants(_extract_json_object(text), brief)
            parsed["mode"] = "claude"
            return parsed
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Délai dépassé vers Claude") from exc
    except Exception as exc:
        # Ne pas remonter une erreur JSON brute au client
        fallback = _demo_variants(brief)
        fallback["mode"] = "demo"
        fallback["message"] = f"Réponse Claude illisible — textes de secours ({exc})"
        return fallback
