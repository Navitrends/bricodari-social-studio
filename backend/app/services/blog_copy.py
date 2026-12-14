"""Rédaction du contenu long pour Tumblr et Reddit."""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import get_settings
from app.models.entities import SocialPost
from app.services.claude import _extract_json_object, _looks_like_openai_key

DEFAULT_SITE = "https://bricodari.tn"
FIELDS = ("blog_title", "blog_body", "blog_tags", "blog_community", "site_url")


def _subject(row: SocialPost) -> str:
    for candidate in (row.product_name, row.title):
        text = (candidate or "").strip()
        low = text.lower()
        if text and not low.startswith(("crrer", "créer", "creer", "affiche", "nouvelle")):
            return text
    return "ce produit Bricodari"


def fallback_blog(row: SocialPost) -> dict[str, str]:
    product = _subject(row)
    offer = (row.offer_text or "").strip()
    site = (row.site_url or DEFAULT_SITE).strip() or DEFAULT_SITE
    price = f" Il est proposé à {offer}." if offer else ""
    return {
        "blog_title": f"{product} : ce qu’il faut savoir avant d’acheter",
        "blog_body": (
            f"{product}.{price} Avant l’achat, vérifiez l’usage prévu, les dimensions "
            f"et la compatibilité avec votre installation. Un mauvais choix coûte souvent "
            f"plus cher qu’un conseil pris à temps.\n\n"
            f"Chez Bricodari, la fiche, le prix et la disponibilité sont mis à jour sur le site. "
            f"Si vous hésitez entre deux références, partez de l’usage réel plutôt que du seul prix.\n\n"
            f"Détails et commande : {site}"
        ),
        "blog_tags": "Bricodari, bricolage, Tunisie",
        "blog_community": row.blog_community or "",
        "site_url": site,
    }


def _prompt(row: SocialPost) -> str:
    product = _subject(row)
    offer = row.offer_text or "non précisée"
    site = (row.site_url or DEFAULT_SITE).strip() or DEFAULT_SITE
    return (
        "Tu rédiges un contenu long pour Bricodari (bricolage, Tunisie), destiné à Tumblr et Reddit. "
        "Ce n’est pas une légende Instagram. Ton utile, clair, sans spam ni superlatifs vides. "
        "Réponds uniquement en JSON : "
        '{"blog_title":"...","blog_body":"...","blog_tags":"tag1, tag2","blog_community":"","site_url":"..."}. '
        "blog_title : moins de 90 caractères, clair, sans clickbait. "
        "blog_body : 140 à 220 mots, français, avec le prix s’il est connu, un conseil d’usage, "
        "et une phrase qui invite à consulter le site. "
        "blog_tags : 3 à 6 tags séparés par des virgules. "
        "N’invente pas de stock, de garantie ou de délai. "
        f"Produit : {product}. Offre : {offer}. Légende courte existante : {row.caption or ''}. "
        f"Lien site : {site}."
    )


def _clean(data: dict[str, Any] | None, row: SocialPost) -> dict[str, str]:
    fallback = fallback_blog(row)
    if not data:
        return fallback
    out = {key: str(data.get(key) or "").strip() for key in FIELDS}
    if not out["blog_body"]:
        return fallback
    out["blog_title"] = (out["blog_title"] or fallback["blog_title"])[:300]
    out["blog_tags"] = out["blog_tags"] or fallback["blog_tags"]
    out["blog_community"] = out["blog_community"] or (row.blog_community or "")
    out["site_url"] = out["site_url"] or fallback["site_url"]
    return out


def _claude_payload(prompt: str, *, disable_thinking: bool) -> dict:
    settings = get_settings()
    payload = {
        "model": settings.anthropic_model,
        "max_tokens": 1800 if disable_thinking else 3200,
        "messages": [{"role": "user", "content": prompt}],
    }
    if disable_thinking:
        payload["thinking"] = {"type": "disabled"}
    return payload


async def _claude_text(prompt: str) -> str:
    settings = get_settings()
    headers = {
        "x-api-key": settings.anthropic_api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers=headers,
            json=_claude_payload(prompt, disable_thinking=True),
        )
        if resp.status_code >= 400:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers=headers,
                json=_claude_payload(prompt, disable_thinking=False),
            )
    if resp.status_code >= 400:
        return ""
    blocks = (resp.json() or {}).get("content") or []
    return "".join(
        str(block.get("text") or "")
        for block in blocks
        if isinstance(block, dict) and block.get("type", "text") == "text"
    )


async def _openai_text(prompt: str) -> str:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=45) as client:
        resp = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.openai_api_key}"},
            json={
                "model": settings.openai_text_model,
                "messages": [{"role": "user", "content": prompt}],
                "max_tokens": 900,
            },
        )
    if resp.status_code >= 400:
        return ""
    choices = (resp.json() or {}).get("choices") or []
    message = (choices[0] or {}).get("message") if choices else {}
    return str((message or {}).get("content") or "")


async def generate_blog_copy(row: SocialPost) -> tuple[dict[str, str], str]:
    settings = get_settings()
    prompt = _prompt(row)
    raw = ""
    try:
        use_claude = bool(settings.anthropic_api_key) and not _looks_like_openai_key(settings.anthropic_api_key)
        if use_claude:
            raw = await _claude_text(prompt)
        if not raw and settings.openai_api_key:
            raw = await _openai_text(prompt)
    except Exception:
        raw = ""
    parsed = _extract_json_object(raw) if raw else None
    if parsed and str(parsed.get("blog_body") or "").strip():
        return _clean(parsed, row), "ai"
    return fallback_blog(row), "fallback"
