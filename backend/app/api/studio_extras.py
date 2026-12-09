"""File d'attente, commentaires, kit marque, rappels, export."""

from __future__ import annotations

import io
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Annotated, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_admin, require_editor
from app.models.entities import BrandKit, DeliveryTarget, PostComment, SocialPost, User
from app.services import delivery as delivery_svc
from app.services import storage

router = APIRouter()


# ---------------------------------------------------------------------------
# File d'attente + diffusion
# ---------------------------------------------------------------------------


@router.get("/queue")
def publication_queue(
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    """Cibles en file ou planifiées — ex. « dans 2 h sur IG Story + FB Fil »."""
    now = datetime.utcnow()
    rows = (
        db.query(DeliveryTarget)
        .filter(DeliveryTarget.status.in_([delivery_svc.QUEUED, delivery_svc.FAILED, delivery_svc.PUBLISHING]))
        .order_by(DeliveryTarget.scheduled_at.asc(), DeliveryTarget.id.asc())
        .all()
    )
    # Aussi les posts scheduled sans cibles encore
    posts = {
        p.id: p
        for p in db.query(SocialPost)
        .filter(SocialPost.id.in_([r.post_id for r in rows] or [-1]))
        .all()
    }
    items = []
    for t in rows:
        post = posts.get(t.post_id)
        eta = None
        label = ""
        if t.scheduled_at:
            delta = t.scheduled_at - now
            secs = int(delta.total_seconds())
            if secs <= 0:
                label = "imminent"
            elif secs < 3600:
                label = f"dans {max(1, secs // 60)} min"
            elif secs < 86400:
                hours = secs // 3600
                label = f"dans {hours} h"
            else:
                days = secs // 86400
                label = f"dans {days} j"
            eta = t.scheduled_at.isoformat() + "Z"
        items.append(
            {
                **delivery_svc.deliveries_out([t])[0],
                "when_label": label or ("en file" if t.status == delivery_svc.QUEUED else t.status),
                "post_title": (post.title or post.product_name) if post else "",
                "image_url": post.image_url if post else None,
                "post_status": post.status if post else None,
            }
        )
    return {"items": items, "count": len(items)}


@router.get("/posts/{post_id}/deliveries")
def list_deliveries(
    post_id: int,
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    post = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    rows = db.query(DeliveryTarget).filter(DeliveryTarget.post_id == post_id).order_by(DeliveryTarget.id).all()
    return delivery_svc.deliveries_out(rows)


@router.post("/posts/{post_id}/deliveries/sync")
def sync_deliveries(
    post_id: int,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    post = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    rows = delivery_svc.sync_targets_from_post(db, post, status=delivery_svc.QUEUED, scheduled_at=post.scheduled_at)
    db.commit()
    return delivery_svc.deliveries_out(rows)


@router.post("/deliveries/{target_id}/retry")
def retry_delivery(
    target_id: int,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    try:
        row = delivery_svc.retry_target(db, target_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    db.commit()
    db.refresh(row)
    return delivery_svc.deliveries_out([row])[0]


@router.post("/deliveries/{target_id}/mark-published")
def mark_delivery_published(
    target_id: int,
    user: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    """Marquage manuel (publication faite hors outil) — admin."""
    row = db.query(DeliveryTarget).filter(DeliveryTarget.id == target_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Cible introuvable")
    row.status = delivery_svc.PUBLISHED
    row.published_at = datetime.utcnow()
    row.last_error = ""
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return delivery_svc.deliveries_out([row])[0]


# ---------------------------------------------------------------------------
# Commentaires internes
# ---------------------------------------------------------------------------


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class CommentOut(BaseModel):
    id: int
    post_id: int
    author_id: Optional[int]
    author_name: str = ""
    body: str
    created_at: datetime
    updated_at: datetime


def _comment_out(c: PostComment, users: dict[int, User]) -> CommentOut:
    u = users.get(c.author_id) if c.author_id else None
    return CommentOut(
        id=c.id,
        post_id=c.post_id,
        author_id=c.author_id,
        author_name=(u.full_name or u.email) if u else "—",
        body=c.body,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


@router.get("/posts/{post_id}/comments", response_model=list[CommentOut])
def list_comments(
    post_id: int,
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    if not db.query(SocialPost).filter(SocialPost.id == post_id).first():
        raise HTTPException(status_code=404, detail="Publication introuvable")
    rows = (
        db.query(PostComment)
        .filter(PostComment.post_id == post_id)
        .order_by(PostComment.created_at.asc())
        .all()
    )
    uids = {c.author_id for c in rows if c.author_id}
    users = {u.id: u for u in db.query(User).filter(User.id.in_(uids or [-1])).all()}
    return [_comment_out(c, users) for c in rows]


@router.post("/posts/{post_id}/comments", response_model=CommentOut, status_code=201)
def add_comment(
    post_id: int,
    payload: CommentIn,
    user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    if not db.query(SocialPost).filter(SocialPost.id == post_id).first():
        raise HTTPException(status_code=404, detail="Publication introuvable")
    row = PostComment(post_id=post_id, author_id=user.id, body=payload.body.strip())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _comment_out(row, {user.id: user})


@router.delete("/posts/{post_id}/comments/{comment_id}", status_code=204)
def delete_comment(
    post_id: int,
    comment_id: int,
    user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    row = (
        db.query(PostComment)
        .filter(PostComment.id == comment_id, PostComment.post_id == post_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Commentaire introuvable")
    if row.author_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Vous ne pouvez supprimer que vos commentaires")
    db.delete(row)
    db.commit()


# ---------------------------------------------------------------------------
# Kit de marque
# ---------------------------------------------------------------------------


class BrandKitIn(BaseModel):
    brand_name: str = "Bricodari"
    tagline: str = ""
    primary_color: str = "#d4480b"
    secondary_color: str = "#111111"
    accent_color: str = "#ffffff"
    font_display: str = ""
    font_body: str = ""
    logo_url: str = ""
    logo_mark_url: str = ""
    footer_line: str = "STE Brico Bouhlel · bricodari.tn · 55 59 56 56 · 56 64 41 12"
    rules: str = (
        "Ne jamais inventer de logo. Rouge Bricodari + blanc + noir. Pied de page obligatoire si demandé."
    )


class BrandKitOut(BrandKitIn):
    id: int
    updated_at: datetime

    model_config = {"from_attributes": True}


def _ensure_brand(db: Session) -> BrandKit:
    row = db.query(BrandKit).order_by(BrandKit.id.asc()).first()
    if not row:
        row = BrandKit()
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.get("/brand-kit", response_model=BrandKitOut)
def get_brand_kit(_: Annotated[User, Depends(get_current_user)], db: Session = Depends(get_db)):
    return _ensure_brand(db)


@router.put("/brand-kit", response_model=BrandKitOut)
def update_brand_kit(
    payload: BrandKitIn,
    user: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    row = _ensure_brand(db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    row.updated_by_id = user.id
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return row


# ---------------------------------------------------------------------------
# Rappels in-app
# ---------------------------------------------------------------------------


@router.get("/reminders")
def reminders(
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    soon = now + timedelta(hours=1)
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=0)

    to_review = (
        db.query(SocialPost)
        .filter(SocialPost.status == "in_review")
        .order_by(SocialPost.submitted_at.asc())
        .limit(20)
        .all()
    )
    publishing_soon = (
        db.query(SocialPost)
        .filter(
            SocialPost.status == "scheduled",
            SocialPost.scheduled_at.isnot(None),
            SocialPost.scheduled_at <= soon,
            SocialPost.scheduled_at >= now,
        )
        .order_by(SocialPost.scheduled_at.asc())
        .limit(20)
        .all()
    )
    due_today = (
        db.query(SocialPost)
        .filter(
            SocialPost.status == "scheduled",
            SocialPost.scheduled_at.isnot(None),
            SocialPost.scheduled_at <= today_end,
            SocialPost.scheduled_at >= now,
        )
        .order_by(SocialPost.scheduled_at.asc())
        .limit(30)
        .all()
    )
    failed = (
        db.query(DeliveryTarget)
        .filter(DeliveryTarget.status == delivery_svc.FAILED)
        .order_by(DeliveryTarget.updated_at.desc())
        .limit(20)
        .all()
    )

    def brief(p: SocialPost) -> dict:
        return {
            "id": p.id,
            "title": p.title or p.product_name,
            "status": p.status,
            "scheduled_at": p.scheduled_at.isoformat() + "Z" if p.scheduled_at else None,
            "image_url": p.image_url,
        }

    items = []
    for p in to_review:
        items.append({"type": "validate", "message": f"À valider aujourd’hui · {p.title or p.product_name}", "post": brief(p)})
    for p in publishing_soon:
        items.append({"type": "publish_soon", "message": f"Publication dans moins d’1 h · {p.title or p.product_name}", "post": brief(p)})
    for p in due_today:
        if p.id in {x.id for x in publishing_soon}:
            continue
        items.append({"type": "due_today", "message": f"Prévu aujourd’hui · {p.title or p.product_name}", "post": brief(p)})
    for t in failed:
        items.append(
            {
                "type": "delivery_failed",
                "message": f"Échec {t.network}/{t.placement} · {t.last_error[:80]}",
                "delivery_id": t.id,
                "post": {"id": t.post_id},
            }
        )
    return {"items": items, "count": len(items)}


# ---------------------------------------------------------------------------
# Export PNG pack (ZIP) — PDF léger via images
# ---------------------------------------------------------------------------


@router.get("/posts/{post_id}/export.zip")
async def export_post_pack(
    post_id: int,
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    post = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication introuvable")

    urls: list[str] = []
    try:
        import json

        urls = json.loads(post.image_urls or "[]")
    except Exception:
        urls = []
    if post.image_url and post.image_url not in urls:
        urls = [post.image_url] + list(urls)
    urls = [u for u in urls if u][:10]
    if not urls:
        raise HTTPException(status_code=400, detail="Aucune image à exporter")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        meta = (
            f"title: {post.title}\n"
            f"product: {post.product_name}\n"
            f"offer: {post.offer_text}\n"
            f"networks: {post.network}\n"
            f"format: {post.format}\n"
            f"caption:\n{post.caption}\n"
            f"hashtags: {post.hashtags}\n"
            f"legal: {post.legal_mentions}\n"
            f"stock: {post.stock_note}\n"
            f"ttc: {post.price_ttc}\n"
            f"offer_ends_at: {post.offer_ends_at}\n"
        )
        zf.writestr("infos.txt", meta)
        for i, url in enumerate(urls, start=1):
            data = b""
            ext = "png"
            try:
                if storage.is_local(url):
                    path = storage.local_path(url)
                    if not path or not Path(path).exists():
                        raise FileNotFoundError(url)
                    data = Path(path).read_bytes()
                    ext = Path(path).suffix.lstrip(".") or "png"
                else:
                    async with httpx.AsyncClient(timeout=30) as client:
                        r = await client.get(url)
                        r.raise_for_status()
                        data = r.content
                        ct = r.headers.get("content-type", "")
                        if "jpeg" in ct or "jpg" in ct:
                            ext = "jpg"
                        elif "webp" in ct:
                            ext = "webp"
            except Exception as exc:
                zf.writestr(f"slide_{i}_ERROR.txt", str(exc))
                continue
            zf.writestr(f"slide_{i:02d}.{ext}", data)

    buf.seek(0)
    filename = f"bricodari-post-{post_id}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
