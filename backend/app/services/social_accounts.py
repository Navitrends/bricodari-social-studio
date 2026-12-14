"""Liaison OAuth des comptes Pinterest, Tumblr, Reddit et TikTok.

Les jetons restent sur le serveur (`data/social_accounts.json`).
Le frontend ne reçoit que le nom du compte et les cibles (tableaux, blogs, profil TikTok).
"""

from __future__ import annotations

import base64
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from app.core.config import ROOT_DIR, get_settings

STORE_PATH = ROOT_DIR / "data" / "social_accounts.json"
CONSENT_PATH = ROOT_DIR / "data" / "tiktok_posts.json"
OAUTH_NETWORKS = ("pinterest", "tumblr", "reddit", "tiktok")
USER_AGENT = "BricodariSocialStudio/0.1 (by u/bricodari)"
TIKTOK_SCOPES = "user.info.basic,video.upload"
TIKTOK_PRIVACY = (
    "PUBLIC_TO_EVERYONE",
    "MUTUAL_FOLLOW_FRIENDS",
    "FOLLOWER_OF_CREATOR",
    "SELF_ONLY",
)


def _read() -> dict[str, Any]:
    if not STORE_PATH.exists():
        return {}
    try:
        data = json.loads(STORE_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _write(data: dict[str, Any]) -> None:
    STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STORE_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def public_base() -> str:
    return (get_settings().public_base_url or "http://127.0.0.1:8001").rstrip("/")


def frontend_base() -> str:
    settings = get_settings()
    return (settings.frontend_base_url or settings.public_base_url or "http://127.0.0.1:5174").rstrip("/")


def redirect_uri(network: str) -> str:
    return f"{public_base()}/api/accounts/social/{network}/callback"


def app_configured(network: str) -> bool:
    s = get_settings()
    if network == "pinterest":
        return bool(s.pinterest_app_id and s.pinterest_app_secret)
    if network == "tumblr":
        return bool(s.tumblr_consumer_key and s.tumblr_consumer_secret)
    if network == "reddit":
        return bool(s.reddit_client_id and s.reddit_client_secret)
    if network == "tiktok":
        return bool(s.tiktok_client_key and s.tiktok_client_secret)
    return False


def account_row(network: str) -> dict[str, Any]:
    return dict(_read().get(network) or {})


def public_status() -> dict[str, Any]:
    store = _read()
    out: dict[str, Any] = {}
    for net in OAUTH_NETWORKS:
        row = store.get(net) or {}
        out[net] = {
            "app_ready": app_configured(net),
            "connected": bool(row.get("access_token")),
            "account_name": row.get("account_name") or "",
            "account_id": row.get("account_id") or "",
            "targets": row.get("targets") or [],
            "default_target": row.get("default_target") or "",
            "redirect_uri": redirect_uri(net),
            "connected_at": row.get("connected_at") or "",
        }
    return out


def save_account(network: str, patch: dict[str, Any]) -> dict[str, Any]:
    store = _read()
    row = dict(store.get(network) or {})
    row.update(patch)
    store[network] = row
    _write(store)
    return row


def disconnect(network: str) -> None:
    store = _read()
    if network in store:
        del store[network]
        _write(store)


def set_default_target(network: str, target_id: str) -> dict[str, Any]:
    row = account_row(network)
    if not row.get("access_token"):
        raise HTTPException(status_code=400, detail="Compte non connecté")
    ids = {str(t.get("id")) for t in (row.get("targets") or [])}
    if target_id and target_id not in ids:
        raise HTTPException(status_code=400, detail="Cible inconnue")
    return save_account(network, {"default_target": target_id})


def _basic(user: str, secret: str) -> str:
    raw = base64.b64encode(f"{user}:{secret}".encode("utf-8")).decode("ascii")
    return f"Basic {raw}"


def authorize_url(network: str, state: str) -> str:
    s = get_settings()
    redirect = redirect_uri(network)
    if network == "pinterest":
        q = {
            "client_id": s.pinterest_app_id,
            "redirect_uri": redirect,
            "response_type": "code",
            "scope": "boards:read,pins:read,pins:write,user_accounts:read",
            "state": state,
        }
        return "https://www.pinterest.com/oauth/?" + urlencode(q)
    if network == "tumblr":
        q = {
            "client_id": s.tumblr_consumer_key,
            "redirect_uri": redirect,
            "response_type": "code",
            "scope": "basic write offline_access",
            "state": state,
        }
        return "https://www.tumblr.com/oauth2/authorize?" + urlencode(q)
    if network == "reddit":
        q = {
            "client_id": s.reddit_client_id,
            "redirect_uri": redirect,
            "response_type": "code",
            "state": state,
            "duration": "permanent",
            "scope": "identity submit read",
        }
        return "https://www.reddit.com/api/v1/authorize?" + urlencode(q)
    if network == "tiktok":
        q = {
            "client_key": s.tiktok_client_key,
            "scope": TIKTOK_SCOPES,
            "response_type": "code",
            "redirect_uri": redirect,
            "state": state,
        }
        return "https://www.tiktok.com/v2/auth/authorize/?" + urlencode(q)
    raise HTTPException(status_code=400, detail="Réseau non pris en charge")


def new_state() -> str:
    return secrets.token_urlsafe(24)


async def exchange_code(network: str, code: str) -> dict[str, Any]:
    s = get_settings()
    redirect = redirect_uri(network)
    async with httpx.AsyncClient(timeout=30) as client:
        if network == "pinterest":
            resp = await client.post(
                "https://api.pinterest.com/v5/oauth/token",
                headers={
                    "Authorization": _basic(s.pinterest_app_id, s.pinterest_app_secret),
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect,
                },
            )
        elif network == "tumblr":
            resp = await client.post(
                "https://api.tumblr.com/v2/oauth2/token",
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "client_id": s.tumblr_consumer_key,
                    "client_secret": s.tumblr_consumer_secret,
                    "redirect_uri": redirect,
                },
            )
        elif network == "reddit":
            resp = await client.post(
                "https://www.reddit.com/api/v1/access_token",
                headers={
                    "Authorization": _basic(s.reddit_client_id, s.reddit_client_secret),
                    "User-Agent": USER_AGENT,
                },
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect,
                },
            )
        elif network == "tiktok":
            resp = await client.post(
                "https://open.tiktokapis.com/v2/oauth/token/",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                data={
                    "client_key": s.tiktok_client_key,
                    "client_secret": s.tiktok_client_secret,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": redirect,
                },
            )
        else:
            raise HTTPException(status_code=400, detail="Réseau non pris en charge")
    body = resp.json() if resp.content else {}
    if network == "tiktok":
        _raise_tiktok_token_error(resp.status_code, body)
    elif resp.status_code >= 400:
        raise HTTPException(status_code=400, detail=f"Échange OAuth refusé ({resp.status_code})")
    token = body.get("access_token")
    if not token:
        raise HTTPException(status_code=400, detail="Jeton d’accès absent")
    expires_in = int(body.get("expires_in") or 0)
    expires_at = ""
    if expires_in:
        expires_at = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
    return {
        "access_token": token,
        "refresh_token": body.get("refresh_token") or "",
        "expires_at": expires_at,
        "scope": body.get("scope") or "",
    }


async def refresh_if_needed(network: str) -> dict[str, Any]:
    row = account_row(network)
    token = row.get("access_token") or ""
    if not token:
        return row
    expires_at = row.get("expires_at") or ""
    refresh = row.get("refresh_token") or ""
    due = False
    if expires_at:
        try:
            due = datetime.fromisoformat(expires_at) <= datetime.now(timezone.utc) + timedelta(minutes=2)
        except ValueError:
            due = False
    if not due or not refresh:
        return row
    s = get_settings()
    async with httpx.AsyncClient(timeout=30) as client:
        if network == "pinterest":
            resp = await client.post(
                "https://api.pinterest.com/v5/oauth/token",
                headers={
                    "Authorization": _basic(s.pinterest_app_id, s.pinterest_app_secret),
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                data={"grant_type": "refresh_token", "refresh_token": refresh},
            )
        elif network == "tumblr":
            resp = await client.post(
                "https://api.tumblr.com/v2/oauth2/token",
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": refresh,
                    "client_id": s.tumblr_consumer_key,
                    "client_secret": s.tumblr_consumer_secret,
                },
            )
        elif network == "reddit":
            resp = await client.post(
                "https://www.reddit.com/api/v1/access_token",
                headers={
                    "Authorization": _basic(s.reddit_client_id, s.reddit_client_secret),
                    "User-Agent": USER_AGENT,
                },
                data={"grant_type": "refresh_token", "refresh_token": refresh},
            )
        elif network == "tiktok":
            resp = await client.post(
                "https://open.tiktokapis.com/v2/oauth/token/",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                data={
                    "client_key": s.tiktok_client_key,
                    "client_secret": s.tiktok_client_secret,
                    "grant_type": "refresh_token",
                    "refresh_token": refresh,
                },
            )
        else:
            return row
    body = resp.json() if resp.content else {}
    if network == "tiktok" and (resp.status_code >= 400 or body.get("error")):
        return row
    if resp.status_code >= 400:
        return row
    if not body.get("access_token"):
        return row
    expires_in = int(body.get("expires_in") or 0)
    patch = {
        "access_token": body["access_token"],
        "refresh_token": body.get("refresh_token") or refresh,
    }
    if expires_in:
        patch["expires_at"] = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
    return save_account(network, patch)


async def load_profile(network: str, access_token: str) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=30) as client:
        if network == "pinterest":
            me = await client.get(
                "https://api.pinterest.com/v5/user_account",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            boards = await client.get(
                "https://api.pinterest.com/v5/boards",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"page_size": 50},
            )
            if me.status_code >= 400:
                raise HTTPException(status_code=400, detail="Impossible de lire le compte Pinterest")
            info = me.json() if me.content else {}
            items = []
            if boards.status_code < 400:
                items = (boards.json() or {}).get("items") or []
            targets = [
                {"id": str(b.get("id") or ""), "name": b.get("name") or "Tableau"}
                for b in items
                if b.get("id")
            ]
            return {
                "account_id": str(info.get("id") or info.get("username") or ""),
                "account_name": info.get("username") or info.get("business_name") or "Pinterest",
                "targets": targets,
                "default_target": targets[0]["id"] if targets else "",
            }
        if network == "tumblr":
            me = await client.get(
                "https://api.tumblr.com/v2/user/info",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if me.status_code >= 400:
                raise HTTPException(status_code=400, detail="Impossible de lire le compte Tumblr")
            user = ((me.json() or {}).get("response") or {}).get("user") or {}
            blogs = user.get("blogs") or []
            targets = [
                {
                    "id": str(b.get("name") or b.get("uuid") or ""),
                    "name": b.get("title") or b.get("name") or "Blog",
                }
                for b in blogs
                if b.get("name") or b.get("uuid")
            ]
            return {
                "account_id": str(user.get("name") or ""),
                "account_name": user.get("name") or "Tumblr",
                "targets": targets,
                "default_target": targets[0]["id"] if targets else "",
            }
        if network == "reddit":
            me = await client.get(
                "https://oauth.reddit.com/api/v1/me",
                headers={"Authorization": f"Bearer {access_token}", "User-Agent": USER_AGENT},
            )
            if me.status_code >= 400:
                raise HTTPException(status_code=400, detail="Impossible de lire le compte Reddit")
            info = me.json() if me.content else {}
            name = info.get("name") or "Reddit"
            targets = [{"id": f"u_{name}", "name": f"Profil u/{name}"}]
            subs = await client.get(
                "https://oauth.reddit.com/subreddits/mine/subscriber",
                headers={"Authorization": f"Bearer {access_token}", "User-Agent": USER_AGENT},
                params={"limit": 50},
            )
            if subs.status_code < 400:
                children = ((subs.json() or {}).get("data") or {}).get("children") or []
                for child in children:
                    data = child.get("data") or {}
                    sid = data.get("display_name") or ""
                    if sid:
                        targets.append({"id": sid, "name": f"r/{sid}"})
            return {
                "account_id": str(info.get("id") or name),
                "account_name": f"u/{name}",
                "targets": targets,
                "default_target": targets[0]["id"],
            }
        if network == "tiktok":
            me = await client.get(
                "https://open.tiktokapis.com/v2/user/info/",
                headers={"Authorization": f"Bearer {access_token}"},
                params={"fields": "open_id,display_name,avatar_url"},
            )
            info = me.json() if me.content else {}
            err = info.get("error") or {}
            if me.status_code >= 400 or (err.get("code") and err.get("code") != "ok"):
                raise HTTPException(status_code=400, detail="Impossible de lire le compte TikTok")
            user = (info.get("data") or {}).get("user") or {}
            open_id = str(user.get("open_id") or "")
            name = user.get("display_name") or "TikTok"
            target_id = open_id or "tiktok"
            return {
                "account_id": open_id,
                "account_name": name,
                "targets": [{"id": target_id, "name": name}],
                "default_target": target_id,
            }
    raise HTTPException(status_code=400, detail="Réseau non pris en charge")


async def finish_oauth(network: str, code: str) -> dict[str, Any]:
    tokens = await exchange_code(network, code)
    profile = await load_profile(network, tokens["access_token"])
    return save_account(
        network,
        {
            **tokens,
            **profile,
            "connected_at": datetime.now(timezone.utc).isoformat(),
        },
    )


async def refresh_targets(network: str) -> dict[str, Any]:
    row = await refresh_if_needed(network)
    token = row.get("access_token") or ""
    if not token:
        raise HTTPException(status_code=400, detail="Compte non connecté")
    profile = await load_profile(network, token)
    current = row.get("default_target") or ""
    ids = {t["id"] for t in profile.get("targets") or []}
    if current not in ids:
        current = profile.get("default_target") or ""
    profile["default_target"] = current
    return save_account(network, profile)


def _raise_tiktok_token_error(status_code: int, body: dict[str, Any]) -> None:
    if status_code < 400 and not body.get("error"):
        return
    detail = str(body.get("error_description") or body.get("error") or f"Échange OAuth refusé ({status_code})")
    raise HTTPException(status_code=400, detail=detail[:180])


def _tiktok_api_error(payload: dict[str, Any]) -> str:
    err = payload.get("error") or {}
    if isinstance(err, dict):
        code = str(err.get("code") or "")
        if code and code != "ok":
            return str(err.get("message") or code)
    return ""


def _token_due(row: dict[str, Any]) -> bool:
    expires_at = row.get("expires_at") or ""
    if not expires_at:
        return False
    try:
        return datetime.fromisoformat(expires_at) <= datetime.now(timezone.utc) + timedelta(minutes=2)
    except ValueError:
        return False


def ensure_tiktok_token() -> str:
    """Jeton du compte connecté, renouvelé si besoin. Sinon le jeton manuel des réglages."""
    row = account_row("tiktok")
    token = str(row.get("access_token") or "").strip()
    refresh = str(row.get("refresh_token") or "").strip()
    if token and _token_due(row) and refresh:
        settings = get_settings()
        with httpx.Client(timeout=30) as client:
            resp = client.post(
                "https://open.tiktokapis.com/v2/oauth/token/",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                data={
                    "client_key": settings.tiktok_client_key,
                    "client_secret": settings.tiktok_client_secret,
                    "grant_type": "refresh_token",
                    "refresh_token": refresh,
                },
            )
        body = resp.json() if resp.content else {}
        if resp.status_code < 400 and body.get("access_token") and not body.get("error"):
            expires_in = int(body.get("expires_in") or 0)
            patch = {
                "access_token": body["access_token"],
                "refresh_token": body.get("refresh_token") or refresh,
            }
            if expires_in:
                patch["expires_at"] = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
            if body.get("scope"):
                patch["scope"] = body.get("scope")
            row = save_account("tiktok", patch)
            token = str(row.get("access_token") or "").strip()
    if token:
        return token
    return str(get_settings().tiktok_access_token or "").strip()


def query_tiktok_creator(token: str) -> dict[str, Any]:
    with httpx.Client(timeout=30) as client:
        resp = client.post(
            "https://open.tiktokapis.com/v2/post/publish/creator_info/query/",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json; charset=UTF-8",
            },
        )
    payload = resp.json() if resp.content else {}
    message = _tiktok_api_error(payload)
    if resp.status_code >= 400 or message:
        raise HTTPException(status_code=400, detail=message or "TikTok n’a pas renvoyé les infos du compte")
    data = payload.get("data") or {}
    options = [str(item) for item in (data.get("privacy_level_options") or []) if str(item) in TIKTOK_PRIVACY]
    return {
        "nickname": data.get("creator_nickname") or data.get("creator_username") or account_row("tiktok").get("account_name") or "TikTok",
        "username": data.get("creator_username") or "",
        "privacy_level_options": options,
        "comment_disabled": bool(data.get("comment_disabled")),
        "duet_disabled": bool(data.get("duet_disabled")),
        "stitch_disabled": bool(data.get("stitch_disabled")),
        "max_video_post_duration_sec": int(data.get("max_video_post_duration_sec") or 0),
    }


def tiktok_granted_scopes() -> set[str]:
    raw = str(account_row("tiktok").get("scope") or "")
    return {part.strip() for part in raw.replace(" ", ",").split(",") if part.strip()}


def tiktok_mode() -> str:
    scopes = tiktok_granted_scopes()
    if "video.publish" in scopes:
        return "direct"
    if "video.upload" in scopes or not scopes:
        return "inbox"
    return "inbox"


async def tiktok_creator() -> dict[str, Any]:
    row = await refresh_if_needed("tiktok")
    token = str(row.get("access_token") or "").strip() or ensure_tiktok_token()
    if not token:
        raise HTTPException(status_code=400, detail="Connectez d’abord le compte TikTok")
    mode = tiktok_mode()
    if mode == "direct":
        info = query_tiktok_creator(token)
        info["mode"] = "direct"
        return info
    name = row.get("account_name") or "TikTok"
    return {
        "mode": "inbox",
        "nickname": name,
        "username": "",
        "privacy_level_options": [],
        "comment_disabled": True,
        "duet_disabled": True,
        "stitch_disabled": True,
        "max_video_post_duration_sec": 0,
    }


def _read_consent() -> dict[str, Any]:
    if not CONSENT_PATH.exists():
        return {}
    try:
        data = json.loads(CONSENT_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def tiktok_consent(post_id: int) -> dict[str, Any]:
    row = _read_consent().get(str(post_id)) or {}
    return row if isinstance(row, dict) else {}


def store_tiktok_consent(post_id: int, consent: dict[str, Any] | None) -> dict[str, Any]:
    if not isinstance(consent, dict) or not consent.get("confirmed"):
        raise HTTPException(status_code=400, detail="Confirmez l’envoi vers le compte TikTok affiché")
    token = ensure_tiktok_token()
    if not token:
        raise HTTPException(status_code=400, detail="Connectez d’abord le compte TikTok")
    if tiktok_mode() == "inbox":
        saved = {
            "mode": "inbox",
            "privacy_level": "",
            "allow_comment": False,
            "allow_duet": False,
            "allow_stitch": False,
            "nickname": account_row("tiktok").get("account_name") or "",
            "confirmed_at": datetime.now(timezone.utc).isoformat(),
        }
        store = _read_consent()
        store[str(post_id)] = saved
        CONSENT_PATH.parent.mkdir(parents=True, exist_ok=True)
        CONSENT_PATH.write_text(json.dumps(store, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        return saved
    privacy = str(consent.get("privacy_level") or "").strip()
    if privacy not in TIKTOK_PRIVACY:
        raise HTTPException(status_code=400, detail="Choisissez la visibilité TikTok")
    creator = query_tiktok_creator(token)
    options = creator.get("privacy_level_options") or []
    if privacy not in options:
        raise HTTPException(status_code=400, detail="Cette visibilité n’est pas proposée pour ce compte TikTok")
    saved = {
        "privacy_level": privacy,
        "allow_comment": bool(consent.get("allow_comment")) and not creator.get("comment_disabled"),
        "allow_duet": bool(consent.get("allow_duet")) and not creator.get("duet_disabled"),
        "allow_stitch": bool(consent.get("allow_stitch")) and not creator.get("stitch_disabled"),
        "nickname": creator.get("nickname") or "",
        "confirmed_at": datetime.now(timezone.utc).isoformat(),
    }
    store = _read_consent()
    store[str(post_id)] = saved
    CONSENT_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONSENT_PATH.write_text(json.dumps(store, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return saved
