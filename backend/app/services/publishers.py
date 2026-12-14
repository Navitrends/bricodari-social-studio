"""Publication réelle vers les API officielles des réseaux."""

from __future__ import annotations

import base64
import json
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings
from app.models.entities import DeliveryTarget, SocialPost
from app.services import social_accounts, storage

GRAPH = "https://graph.facebook.com/v21.0"


class PublishError(Exception):
    pass


def _caption(post: SocialPost) -> str:
    text = (post.caption or "").strip()
    tags = (post.hashtags or "").strip()
    if tags and tags not in text:
        text = f"{text}\n\n{tags}".strip()
    return text


def _image_bytes(url: str) -> tuple[bytes, str]:
    path = storage.local_path(url)
    if path:
        return path.read_bytes(), storage.content_type_of(path)
    if str(url).startswith("http"):
        with httpx.Client(timeout=40, follow_redirects=True) as client:
            resp = client.get(url)
            resp.raise_for_status()
            return resp.content, (resp.headers.get("content-type") or "image/jpeg").split(";")[0]
    raise PublishError("Image introuvable pour la publication")


def _public_url(url: str) -> str:
    raw = str(url or "").strip()
    host = urlparse(raw).hostname or ""
    if raw.startswith("https://") and host not in {"127.0.0.1", "localhost"}:
        return raw
    base = (get_settings().public_base_url or "").rstrip("/")
    base_host = urlparse(base).hostname or ""
    if raw.startswith("/uploads/") and base.startswith("https://") and base_host not in {"127.0.0.1", "localhost"}:
        return base + raw
    return ""


def _fail(resp: httpx.Response, prefix: str) -> None:
    detail = ""
    try:
        body = resp.json()
        detail = (
            (body.get("error") or {}).get("message")
            if isinstance(body.get("error"), dict)
            else body.get("message") or body.get("error") or ""
        )
        if isinstance(detail, dict):
            detail = detail.get("message") or json.dumps(detail, ensure_ascii=False)
    except Exception:
        detail = (resp.text or "")[:240]
    raise PublishError(f"{prefix} : {detail or resp.status_code}")


def _meta_token() -> str:
    token = (get_settings().meta_page_access_token or "").strip()
    if not token:
        raise PublishError("Meta non connecté — enregistrez le jeton de page dans Réglages.")
    return token


def _page_id(client: httpx.Client, token: str) -> str:
    resp = client.get(f"{GRAPH}/me", params={"fields": "id,name", "access_token": token})
    if resp.status_code >= 400:
        _fail(resp, "Page Facebook introuvable")
    page_id = str((resp.json() or {}).get("id") or "")
    if not page_id:
        raise PublishError("Le jeton Meta ne correspond à aucune page.")
    return page_id


def _ig_user_id(client: httpx.Client, token: str, page_id: str) -> str:
    resp = client.get(
        f"{GRAPH}/{page_id}",
        params={"fields": "instagram_business_account", "access_token": token},
    )
    if resp.status_code >= 400:
        _fail(resp, "Compte Instagram introuvable")
    ig = ((resp.json() or {}).get("instagram_business_account") or {}).get("id") or ""
    if not ig:
        raise PublishError("Aucun compte Instagram professionnel n’est lié à la page Facebook.")
    return str(ig)


def publish_facebook(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    token = _meta_token()
    if not post.image_url:
        raise PublishError("Visuel obligatoire pour Facebook.")
    data, mime = _image_bytes(post.image_url)
    with httpx.Client(timeout=60) as client:
        page_id = _page_id(client, token)
        if target.placement == "story":
            uploaded = client.post(
                f"{GRAPH}/{page_id}/photos",
                data={"published": "false", "access_token": token},
                files={"source": ("affiche.jpg", data, mime)},
            )
            if uploaded.status_code >= 400:
                _fail(uploaded, "Facebook")
            photo_id = str((uploaded.json() or {}).get("id") or "")
            resp = client.post(
                f"{GRAPH}/{page_id}/photo_stories",
                data={"photo_id": photo_id, "access_token": token},
            )
        elif target.placement == "reel":
            raise PublishError("Un Reel Facebook demande une vidéo. Générez-la dans l’onglet Médias.")
        else:
            resp = client.post(
                f"{GRAPH}/{page_id}/photos",
                data={"caption": _caption(post), "access_token": token},
                files={"source": ("affiche.jpg", data, mime)},
            )
        if resp.status_code >= 400:
            _fail(resp, "Facebook")
        body = resp.json() or {}
        post_id = str(body.get("post_id") or body.get("id") or "")
        url = f"https://www.facebook.com/{post_id}" if post_id else ""
        return {"external_id": post_id, "external_url": url}


def publish_instagram(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    token = _meta_token()
    media_url = ""
    payload: dict[str, str] = {"access_token": token, "caption": _caption(post)}
    if target.placement == "reel":
        media_url = _public_url(post.video_url or "")
        if not media_url:
            raise PublishError(
                "Instagram doit pouvoir lire la vidéo depuis une adresse HTTPS publique. "
                "Renseignez l’URL publique du studio dans Réglages."
            )
        payload.update({"media_type": "REELS", "video_url": media_url})
    else:
        media_url = _public_url(post.image_url or "")
        if not media_url:
            raise PublishError(
                "Instagram doit pouvoir lire l’affiche depuis une adresse HTTPS publique. "
                "En local, l’envoi réel attend le domaine du studio."
            )
        payload["image_url"] = media_url
        if target.placement == "story":
            payload["media_type"] = "STORIES"
            payload.pop("caption", None)
    with httpx.Client(timeout=60) as client:
        page_id = _page_id(client, token)
        ig_id = _ig_user_id(client, token, page_id)
        created = client.post(f"{GRAPH}/{ig_id}/media", data=payload)
        if created.status_code >= 400:
            _fail(created, "Instagram")
        creation_id = str((created.json() or {}).get("id") or "")
        if not creation_id:
            raise PublishError("Instagram n’a pas créé le média.")
        for _ in range(12):
            status = client.get(
                f"{GRAPH}/{creation_id}",
                params={"fields": "status_code", "access_token": token},
            )
            code = str((status.json() or {}).get("status_code") or "")
            if code in {"FINISHED", "PUBLISHED"}:
                break
            if code == "ERROR":
                raise PublishError("Instagram a refusé le média.")
            time.sleep(2)
        published = client.post(
            f"{GRAPH}/{ig_id}/media_publish",
            data={"creation_id": creation_id, "access_token": token},
        )
        if published.status_code >= 400:
            _fail(published, "Instagram")
        media_id = str((published.json() or {}).get("id") or "")
        link = ""
        if media_id:
            info = client.get(
                f"{GRAPH}/{media_id}",
                params={"fields": "permalink", "access_token": token},
            )
            if info.status_code < 400:
                link = str((info.json() or {}).get("permalink") or "")
        return {"external_id": media_id, "external_url": link}


def publish_pinterest(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    row = social_accounts.account_row("pinterest")
    token = row.get("access_token") or ""
    board = row.get("default_target") or ""
    if not token:
        raise PublishError("Compte Pinterest non lié — liez-le dans Réglages.")
    if not board:
        raise PublishError("Choisissez le tableau Pinterest par défaut dans Réglages.")
    if not post.image_url:
        raise PublishError("Visuel obligatoire pour Pinterest.")
    data, mime = _image_bytes(post.image_url)
    payload = {
        "board_id": board,
        "title": (post.title or post.product_name or "Bricodari")[:100],
        "description": _caption(post)[:800],
        "link": post.site_url or "https://bricodari.tn",
        "media_source": {
            "source_type": "image_base64",
            "content_type": mime if mime in {"image/jpeg", "image/png"} else "image/jpeg",
            "data": base64.b64encode(data).decode("ascii"),
        },
    }
    with httpx.Client(timeout=60) as client:
        resp = client.post(
            "https://api.pinterest.com/v5/pins",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=payload,
        )
        if resp.status_code >= 400:
            _fail(resp, "Pinterest")
        pin_id = str((resp.json() or {}).get("id") or "")
        return {
            "external_id": pin_id,
            "external_url": f"https://www.pinterest.com/pin/{pin_id}/" if pin_id else "",
        }


def publish_tumblr(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    row = social_accounts.account_row("tumblr")
    token = row.get("access_token") or ""
    blog = row.get("default_target") or row.get("account_name") or ""
    if not token:
        raise PublishError("Compte Tumblr non lié — liez-le dans Réglages.")
    if not blog:
        raise PublishError("Choisissez le blog Tumblr par défaut dans Réglages.")
    if not blog.endswith(".tumblr.com") and "." not in blog:
        blog = f"{blog}.tumblr.com"
    content: list[dict[str, Any]] = []
    files = None
    if post.image_url and target.placement != "link":
        data, mime = _image_bytes(post.image_url)
        content.append({"type": "image", "media": [{"type": mime, "identifier": "poster"}]})
        files = {"poster": ("affiche.jpg", data, mime)}
    title = (post.blog_title or post.title or "").strip()
    body = (post.blog_body or _caption(post)).strip()
    if post.site_url:
        body = f"{body}\n\n{post.site_url}".strip()
    if title:
        content.append({"type": "text", "subtype": "heading1", "text": title})
    if body:
        content.append({"type": "text", "text": body})
    payload = {"content": content, "tags": (post.blog_tags or "").replace(" ", "")}
    with httpx.Client(timeout=60) as client:
        resp = client.post(
            f"https://api.tumblr.com/v2/blog/{blog}/posts",
            headers={"Authorization": f"Bearer {token}"},
            data={"json": json.dumps(payload)},
            files=files,
        )
        if resp.status_code >= 400:
            _fail(resp, "Tumblr")
        body_json = resp.json() or {}
        post_id = str(((body_json.get("response") or {}).get("id")) or "")
        return {
            "external_id": post_id,
            "external_url": f"https://{blog}/{post_id}" if post_id else "",
        }


def publish_reddit(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    row = social_accounts.account_row("reddit")
    token = row.get("access_token") or ""
    if not token:
        raise PublishError("Compte Reddit non lié — liez-le dans Réglages.")
    subreddit = (post.blog_community or row.get("default_target") or "").strip().lstrip("r/")
    if not subreddit:
        raise PublishError("Indiquez la communauté Reddit dans l’onglet Textes.")
    title = (post.blog_title or post.title or "").strip()[:300]
    text = (post.blog_body or "").strip()
    if post.site_url:
        text = f"{text}\n\n{post.site_url}".strip()
    headers = {"Authorization": f"Bearer {token}", "User-Agent": social_accounts.USER_AGENT}
    with httpx.Client(timeout=60) as client:
        kind = "self"
        image_url = ""
        if post.image_url:
            data, mime = _image_bytes(post.image_url)
            asset = client.post(
                "https://oauth.reddit.com/api/media/asset.json",
                headers=headers,
                data={"filepath": "affiche.jpg", "mimetype": mime},
            )
            if asset.status_code >= 400:
                _fail(asset, "Reddit")
            info = asset.json() or {}
            action = ((info.get("args") or {}).get("action")) or ""
            fields = {f["name"]: f["value"] for f in (info.get("args") or {}).get("fields") or [] if f.get("name")}
            if action.startswith("//"):
                action = "https:" + action
            upload = client.post(action, data=fields, files={"file": ("affiche.jpg", data, mime)})
            if upload.status_code >= 400:
                raise PublishError("Reddit a refusé le fichier image.")
            image_url = fields.get("key") or ""
            # L’URL publique renvoyée par Reddit est dans la réponse XML.
            if "<Location>" in (upload.text or ""):
                image_url = upload.text.split("<Location>", 1)[1].split("</Location>", 1)[0]
            if image_url:
                kind = "image"
        form = {
            "sr": subreddit,
            "title": title,
            "kind": kind,
            "api_type": "json",
            "resubmit": "true",
        }
        if kind == "image":
            form["url"] = image_url
            form["text"] = text
        else:
            form["text"] = text
        resp = client.post("https://oauth.reddit.com/api/submit", headers=headers, data=form)
        if resp.status_code >= 400:
            _fail(resp, "Reddit")
        payload = resp.json() or {}
        errors = ((payload.get("json") or {}).get("errors")) or []
        if errors:
            raise PublishError("Reddit : " + " ; ".join(str(e) for e in errors))
        data = (payload.get("json") or {}).get("data") or {}
        return {"external_id": str(data.get("id") or ""), "external_url": str(data.get("url") or "")}


def _tiktok_error(payload: dict[str, Any]) -> str:
    err = payload.get("error") or {}
    if isinstance(err, dict):
        code = str(err.get("code") or "")
        if code and code != "ok":
            return str(err.get("message") or code)
    return ""


def publish_tiktok(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    token = social_accounts.ensure_tiktok_token()
    if not token:
        raise PublishError("Connectez le compte TikTok dans Réglages avant de publier.")
    consent = social_accounts.tiktok_consent(post.id)
    if not consent.get("confirmed_at"):
        raise PublishError("Confirmez l’envoi TikTok dans la fenêtre de publication.")
    video = storage.local_path(post.video_url or "")
    if not video:
        raise PublishError("TikTok publie une vidéo. Générez-la dans l’onglet Médias.")
    inbox = social_accounts.tiktok_mode() == "inbox"
    privacy = str(consent.get("privacy_level") or "")
    creator: dict[str, Any] = {}
    if not inbox:
        if not privacy:
            raise PublishError("Choisissez la visibilité TikTok dans la fenêtre de publication.")
        try:
            creator = social_accounts.query_tiktok_creator(token)
        except Exception as exc:
            detail = getattr(exc, "detail", None) or str(exc)
            raise PublishError(str(detail)) from exc
        if privacy not in (creator.get("privacy_level_options") or []):
            raise PublishError("La visibilité TikTok choisie n’est plus proposée pour ce compte.")
    size = video.stat().st_size
    init_url = (
        "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/"
        if inbox
        else "https://open.tiktokapis.com/v2/post/publish/video/init/"
    )
    init_body_json: dict[str, Any] = {
        "source_info": {
            "source": "FILE_UPLOAD",
            "video_size": size,
            "chunk_size": size,
            "total_chunk_count": 1,
        },
    }
    if not inbox:
        init_body_json["post_info"] = {
            "title": _caption(post)[:2200],
            "privacy_level": privacy,
            "disable_comment": (not consent.get("allow_comment")) or bool(creator.get("comment_disabled")),
            "disable_duet": (not consent.get("allow_duet")) or bool(creator.get("duet_disabled")),
            "disable_stitch": (not consent.get("allow_stitch")) or bool(creator.get("stitch_disabled")),
        }
    with httpx.Client(timeout=120) as client:
        init = client.post(
            init_url,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"},
            json=init_body_json,
        )
        init_body = init.json() if init.content else {}
        init_error = _tiktok_error(init_body)
        if init.status_code >= 400 or init_error:
            if init_error:
                raise PublishError("TikTok : " + init_error)
            _fail(init, "TikTok")
        info = init_body.get("data") or {}
        upload_url = info.get("upload_url") or ""
        publish_id = str(info.get("publish_id") or "")
        if not upload_url:
            raise PublishError("TikTok n’a pas fourni d’adresse d’envoi.")
        sent = client.put(
            upload_url,
            content=video.read_bytes(),
            headers={
                "Content-Type": "video/mp4",
                "Content-Length": str(size),
                "Content-Range": f"bytes 0-{size - 1}/{size}",
            },
        )
        if sent.status_code >= 400:
            raise PublishError("TikTok a refusé le fichier vidéo.")
        status = ""
        fail_reason = ""
        for _ in range(8):
            time.sleep(2)
            fetched = client.post(
                "https://open.tiktokapis.com/v2/post/publish/status/fetch/",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"},
                json={"publish_id": publish_id},
            )
            body = fetched.json() if fetched.content else {}
            fetch_error = _tiktok_error(body)
            if fetched.status_code >= 400 or fetch_error:
                raise PublishError("TikTok : " + (fetch_error or "statut de publication illisible"))
            data = body.get("data") or {}
            status = str(data.get("status") or "")
            fail_reason = str(data.get("fail_reason") or "")
            done = {"PUBLISH_COMPLETE", "FAILED"}
            if inbox:
                done.add("SEND_TO_USER_INBOX")
            if status in done:
                break
        if status == "FAILED":
            raise PublishError("TikTok a refusé la vidéo" + (f" : {fail_reason}" if fail_reason else "."))
        if inbox and status == "SEND_TO_USER_INBOX":
            return {"external_id": publish_id, "external_url": ""}
        if status != "PUBLISH_COMPLETE":
            raise PublishError("TikTok a reçu la vidéo, le traitement n’est pas terminé. Réessayez dans un instant.")
        return {"external_id": publish_id, "external_url": ""}


def publish(post: SocialPost, target: DeliveryTarget) -> dict[str, str]:
    if target.network == "facebook":
        return publish_facebook(post, target)
    if target.network == "instagram":
        return publish_instagram(post, target)
    if target.network == "pinterest":
        return publish_pinterest(post, target)
    if target.network == "tumblr":
        return publish_tumblr(post, target)
    if target.network == "reddit":
        return publish_reddit(post, target)
    if target.network == "tiktok":
        return publish_tiktok(post, target)
    raise PublishError(f"Réseau inconnu : {target.network}")
