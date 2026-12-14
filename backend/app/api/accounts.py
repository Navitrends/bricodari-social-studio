from datetime import datetime, timedelta, timezone
from typing import Annotated
from urllib.parse import quote

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.deps import require_admin, require_editor
from app.core.security import ALGORITHM
from app.models.entities import User
from app.services import social_accounts as social

router = APIRouter()


def _sign_state(network: str) -> str:
    payload = {
        "net": network,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        "typ": "oauth",
    }
    return jwt.encode(payload, get_settings().secret_key, algorithm=ALGORITHM)


def _read_state(state: str, network: str) -> bool:
    try:
        data = jwt.decode(state, get_settings().secret_key, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return False
    return data.get("typ") == "oauth" and data.get("net") == network


class TargetIn(BaseModel):
    target_id: str = ""


@router.get("/social")
def list_social(_: Annotated[User, Depends(require_admin)]):
    return social.public_status()


@router.post("/social/{network}/start")
def start_social(network: str, user: Annotated[User, Depends(require_admin)]):
    if network not in social.OAUTH_NETWORKS:
        raise HTTPException(status_code=400, detail="Ce réseau ne se connecte pas par OAuth")
    if not social.app_configured(network):
        raise HTTPException(
            status_code=400,
            detail="Enregistrez d’abord l’App ID et le secret de ce réseau dans Paramètres",
        )
    state = _sign_state(network)
    return {"url": social.authorize_url(network, state), "redirect_uri": social.redirect_uri(network)}


@router.get("/social/{network}/creator")
async def social_creator(network: str, _: Annotated[User, Depends(require_editor)]):
    if network != "tiktok":
        raise HTTPException(status_code=400, detail="Infos créateur disponibles pour TikTok")
    return await social.tiktok_creator()


class TikTokConsentIn(BaseModel):
    privacy_level: str = ""
    allow_comment: bool = False
    allow_duet: bool = False
    allow_stitch: bool = False
    confirmed: bool = False


@router.post("/social/tiktok/consent/{post_id}")
def save_tiktok_consent(
    post_id: int,
    payload: TikTokConsentIn,
    _: Annotated[User, Depends(require_editor)],
):
    return social.store_tiktok_consent(post_id, payload.model_dump())


@router.get("/social/{network}/callback")
async def social_callback(
    network: str,
    code: str = Query(default=""),
    state: str = Query(default=""),
    error: str = Query(default=""),
    error_description: str = Query(default=""),
):
    dest = social.frontend_base()
    if error:
        reason = error_description or error
        return RedirectResponse(f"{dest}/?social={quote(network)}&ok=0&reason={quote(reason)}")
    if not code or not _read_state(state, network):
        return RedirectResponse(f"{dest}/?social={quote(network)}&ok=0&reason=etat_invalide")
    try:
        await social.finish_oauth(network, code)
    except HTTPException as exc:
        reason = quote(str(exc.detail)[:120])
        return RedirectResponse(f"{dest}/?social={quote(network)}&ok=0&reason={reason}")
    except Exception:
        return RedirectResponse(f"{dest}/?social={quote(network)}&ok=0&reason=echec_connexion")
    return RedirectResponse(f"{dest}/?social={quote(network)}&ok=1")


@router.post("/social/{network}/refresh")
async def refresh_social(network: str, _: Annotated[User, Depends(require_admin)]):
    if network not in social.OAUTH_NETWORKS:
        raise HTTPException(status_code=400, detail="Réseau inconnu")
    await social.refresh_targets(network)
    return social.public_status()


@router.post("/social/{network}/target")
def set_target(network: str, payload: TargetIn, _: Annotated[User, Depends(require_admin)]):
    if network not in social.OAUTH_NETWORKS:
        raise HTTPException(status_code=400, detail="Réseau inconnu")
    social.set_default_target(network, payload.target_id.strip())
    return social.public_status()


@router.delete("/social/{network}")
def disconnect_social(network: str, _: Annotated[User, Depends(require_admin)]):
    if network not in social.OAUTH_NETWORKS:
        raise HTTPException(status_code=400, detail="Réseau inconnu")
    social.disconnect(network)
    return social.public_status()
