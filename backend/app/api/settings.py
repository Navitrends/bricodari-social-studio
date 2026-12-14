from typing import Annotated, Any, Optional

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.deps import get_current_user, require_admin
from app.core.runtime_settings import mask_secret, save_runtime_overrides
from app.models.entities import User

router = APIRouter()


class IntegrationsUpdateIn(BaseModel):
    anthropic_api_key: Optional[str] = Field(default=None)
    anthropic_model: Optional[str] = Field(default=None)
    openai_api_key: Optional[str] = Field(default=None)
    openai_text_model: Optional[str] = Field(default=None)
    openai_image_model: Optional[str] = Field(default=None)
    hf_api_key_id: Optional[str] = Field(default=None)
    hf_api_key_secret: Optional[str] = Field(default=None)
    hf_model_endpoint: Optional[str] = Field(default=None)
    meta_app_id: Optional[str] = Field(default=None)
    meta_app_secret: Optional[str] = Field(default=None)
    meta_page_access_token: Optional[str] = Field(default=None)
    tiktok_client_key: Optional[str] = Field(default=None)
    tiktok_client_secret: Optional[str] = Field(default=None)
    tiktok_access_token: Optional[str] = Field(default=None)
    public_base_url: Optional[str] = Field(default=None)
    frontend_base_url: Optional[str] = Field(default=None)
    pinterest_app_id: Optional[str] = Field(default=None)
    pinterest_app_secret: Optional[str] = Field(default=None)
    tumblr_consumer_key: Optional[str] = Field(default=None)
    tumblr_consumer_secret: Optional[str] = Field(default=None)
    reddit_client_id: Optional[str] = Field(default=None)
    reddit_client_secret: Optional[str] = Field(default=None)
    quora_profile_url: Optional[str] = Field(default=None)


def _integrations_payload() -> dict:
    settings = get_settings()
    return {
        "openai": {
            "configured": bool(settings.openai_api_key),
            "text_model": settings.openai_text_model,
            "image_model": settings.openai_image_model,
            "api_key_masked": mask_secret(settings.openai_api_key),
        },
        "claude": {
            "configured": bool(settings.anthropic_api_key),
            "model": settings.anthropic_model,
            "api_key_masked": mask_secret(settings.anthropic_api_key),
        },
        "higgsfield": {
            "configured": bool(settings.hf_api_key_id and settings.hf_api_key_secret),
            "endpoint": settings.hf_model_endpoint,
            "key_id_masked": mask_secret(settings.hf_api_key_id),
            "key_secret_masked": mask_secret(settings.hf_api_key_secret),
            "key_id_set": bool(settings.hf_api_key_id),
        },
        "meta": {
            "configured": bool(settings.meta_page_access_token),
            "app_id_masked": mask_secret(settings.meta_app_id),
            "token_masked": mask_secret(settings.meta_page_access_token),
        },
        "tiktok": {
            "configured": bool(settings.tiktok_client_key and settings.tiktok_client_secret),
            "client_key_masked": mask_secret(settings.tiktok_client_key),
            "token_masked": mask_secret(settings.tiktok_access_token),
        },
        "pinterest": {
            "configured": bool(settings.pinterest_app_id and settings.pinterest_app_secret),
            "app_id_masked": mask_secret(settings.pinterest_app_id),
        },
        "tumblr": {
            "configured": bool(settings.tumblr_consumer_key and settings.tumblr_consumer_secret),
            "app_id_masked": mask_secret(settings.tumblr_consumer_key),
        },
        "reddit": {
            "configured": bool(settings.reddit_client_id and settings.reddit_client_secret),
            "app_id_masked": mask_secret(settings.reddit_client_id),
        },
        "oauth": {
            "public_base_url": settings.public_base_url,
            "frontend_base_url": settings.frontend_base_url,
        },
        "quora": {
            "profile_url": settings.quora_profile_url,
        },
        "brand": {
            "name": "Bricodari",
            "colors": {"navy": "#0f172a", "orange": "#c2410c"},
            "networks": ["instagram", "facebook", "tiktok", "pinterest", "tumblr", "reddit"],
        },
    }


async def _test_claude() -> dict[str, Any]:
    settings = get_settings()
    if not settings.anthropic_api_key:
        return {"ok": False, "status": "missing", "message": "Clé rédaction absente"}
    # Refuse obvious placeholder from earlier tests
    if settings.anthropic_api_key.startswith("sk-test-"):
        return {
            "ok": False,
            "status": "invalid",
            "message": "Clé de test détectée — collez une vraie clé Anthropic",
        }
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": settings.anthropic_model,
                    "max_tokens": 16,
                    "messages": [{"role": "user", "content": "Réponds uniquement: OK"}],
                },
            )
        if resp.status_code == 200:
            return {"ok": True, "status": "verified", "message": "Connexion rédaction vérifiée"}
        if resp.status_code in {401, 403}:
            return {"ok": False, "status": "invalid", "message": "Clé rédaction refusée par le serveur"}
        detail = ""
        try:
            detail = str(resp.json().get("error", {}).get("message") or resp.text)[:160]
        except Exception:
            detail = resp.text[:160]
        return {
            "ok": False,
            "status": "error",
            "message": f"Échec rédaction ({resp.status_code}) {detail}".strip(),
        }
    except httpx.TimeoutException:
        return {"ok": False, "status": "error", "message": "Délai dépassé vers le service rédaction"}
    except Exception as exc:
        return {"ok": False, "status": "error", "message": f"Erreur rédaction: {exc}"}


async def _test_higgsfield() -> dict[str, Any]:
    settings = get_settings()
    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        return {"ok": False, "status": "missing", "message": "Clés studio visuel absentes"}
    if settings.hf_api_key_id.startswith("hf_id_") or settings.hf_api_key_secret.startswith("hf_secret_"):
        return {
            "ok": False,
            "status": "invalid",
            "message": "Clés de test détectées — collez les vraies clés Higgsfield",
        }
    headers = {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            # Ping léger: soumettre une génération minimale puis annuler si possible
            endpoint = f"{settings.hf_api_base}/{settings.hf_model_endpoint.lstrip('/')}"
            resp = await client.post(
                endpoint,
                headers={**headers, "Idempotency-Key": "bricodari-settings-test"},
                json={
                    "prompt": "connection test solid color orange square",
                    "aspect_ratio": "1:1",
                    "resolution": "720p",
                    "batch_size": 1,
                },
            )
        body = {}
        try:
            body = resp.json()
        except Exception:
            body = {}
        detail = str(body.get("detail") or body.get("message") or resp.text or "")[:200]

        if resp.status_code in {200, 201, 202}:
            # Essayer d'annuler pour ne pas consommer inutilement
            cancel_url = body.get("cancel_url")
            if cancel_url:
                try:
                    async with httpx.AsyncClient(timeout=10) as client:
                        await client.post(cancel_url, headers=headers)
                except Exception:
                    pass
            return {"ok": True, "status": "verified", "message": "Connexion studio visuel vérifiée"}

        # Clés acceptées mais compte sans crédit
        if resp.status_code == 403 and "not_enough_credits" in detail:
            return {
                "ok": False,
                "status": "no_credits",
                "message": "Clés OK — crédits Higgsfield insuffisants",
            }
        if resp.status_code in {401, 403}:
            return {
                "ok": False,
                "status": "invalid",
                "message": f"Clés studio visuel refusées ({detail or resp.status_code})",
            }
        return {
            "ok": False,
            "status": "error",
            "message": f"Échec studio visuel ({resp.status_code}) {detail}".strip(),
        }
    except httpx.TimeoutException:
        return {"ok": False, "status": "error", "message": "Délai dépassé vers le studio visuel"}
    except Exception as exc:
        return {"ok": False, "status": "error", "message": f"Erreur studio visuel: {exc}"}


@router.get("/integrations")
def integrations(_: Annotated[User, Depends(get_current_user)]):
    return _integrations_payload()


@router.put("/integrations")
def update_integrations(
    payload: IntegrationsUpdateIn,
    _: Annotated[User, Depends(require_admin)],
):
    patch = payload.model_dump(exclude_unset=True)
    save_runtime_overrides(patch)
    return _integrations_payload()


def _test_meta() -> dict[str, Any]:
    settings = get_settings()
    if not settings.meta_page_access_token:
        return {"ok": False, "status": "missing", "message": "Token Meta absent"}
    return {"ok": False, "status": "skipped", "message": "Enregistré — test publication Meta à venir"}


async def _test_tiktok() -> dict[str, Any]:
    from app.services import social_accounts

    settings = get_settings()
    if not settings.tiktok_client_key or not settings.tiktok_client_secret:
        return {"ok": False, "status": "missing", "message": "Clés TikTok absentes"}
    row = social_accounts.account_row("tiktok")
    if not row.get("access_token") and not settings.tiktok_access_token:
        return {"ok": False, "status": "skipped", "message": "Application enregistrée — connectez le compte TikTok"}
    try:
        creator = await social_accounts.tiktok_creator()
    except Exception as exc:
        detail = getattr(exc, "detail", None) or str(exc)
        return {"ok": False, "status": "error", "message": str(detail)[:180]}
    name = creator.get("nickname") or row.get("account_name") or "TikTok"
    return {"ok": True, "status": "ok", "message": f"Compte TikTok lu : {name}"}


@router.post("/integrations/test")
async def test_integrations(_: Annotated[User, Depends(require_admin)]):
    """Teste réellement les connexions configurées."""
    results: dict[str, Any] = {
        "claude": await _test_claude(),
        "higgsfield": await _test_higgsfield(),
        "meta": _test_meta(),
        "tiktok": await _test_tiktok(),
    }
    results["all_ok"] = bool(results["claude"]["ok"] and results["higgsfield"]["ok"])
    results["summary"] = (
        "Connexions rédaction et studio visuel vérifiées"
        if results["all_ok"]
        else "Enregistré — une ou plusieurs connexions à corriger"
    )
    return results


@router.post("/integrations/test/{provider}")
async def test_one_integration(
    provider: str,
    _: Annotated[User, Depends(require_admin)],
):
    from app.services import openai_svc

    if provider == "openai":
        result = await openai_svc.test_connection()
        return {"provider": provider, **result}

    mapping = {
        "claude": _test_claude,
        "higgsfield": _test_higgsfield,
        "meta": _test_meta,
        "tiktok": _test_tiktok,
    }
    fn = mapping.get(provider)
    if not fn:
        return {"ok": False, "status": "error", "message": "Fournisseur inconnu"}
    result = await fn() if provider in {"claude", "higgsfield", "tiktok"} else fn()
    return {"provider": provider, **result}
