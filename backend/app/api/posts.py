import json
from datetime import datetime
from typing import Annotated, Any, Literal, Optional, Union

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_editor
from app.core import workflow
from app.models.entities import DeliveryTarget, PostEvent, SocialPost, User
from app.services import delivery as delivery_svc
from app.services import storage, vision_check

router = APIRouter()

Status = Literal["draft", "in_review", "approved", "scheduled", "published", "rejected"]
Network = Literal["instagram", "facebook", "tiktok"]
Format = Literal["feed", "story", "reel", "landscape"]
ALLOWED_NETWORKS = ("instagram", "facebook", "tiktok")
ALLOWED_PLACEMENTS = {
    "instagram": ("feed", "story", "reel"),
    "facebook": ("feed", "story", "reel"),
    "tiktok": ("video", "story"),
}
DEFAULT_PLACEMENT = {
    "instagram": "feed",
    "facebook": "feed",
    "tiktok": "video",
}


def normalize_placements(
    placements: Optional[dict[str, list[str]]] = None,
    networks: Optional[list[str]] = None,
    creative_format: str = "feed",
) -> dict[str, list[str]]:
    """Nettoie les emplacements Meta-like par réseau (feed / story / reel / video)."""
    nets = [n for n in (networks or []) if n in ALLOWED_NETWORKS]
    raw = placements if isinstance(placements, dict) else {}
    # Mapping format créatif → placement par défaut
    fmt = (creative_format or "feed").lower()
    fmt_to_place = {"feed": "feed", "landscape": "feed", "story": "story", "reel": "reel"}
    prefer = fmt_to_place.get(fmt, "feed")
    out: dict[str, list[str]] = {}
    for net in nets:
        allowed = ALLOWED_PLACEMENTS[net]
        chosen = []
        for p in raw.get(net) or []:
            p = str(p).strip().lower()
            # reel IG/FB ; video TikTok
            if net == "tiktok" and p == "reel":
                p = "video"
            if net != "tiktok" and p == "video":
                p = "reel"
            if p in allowed and p not in chosen:
                chosen.append(p)
        if not chosen:
            fallback = prefer if prefer in allowed else DEFAULT_PLACEMENT[net]
            chosen = [fallback]
        out[net] = chosen
    return out


def placements_json(placements: Optional[dict[str, list[str]]] = None, **kwargs) -> str:
    return json.dumps(normalize_placements(placements, **kwargs), ensure_ascii=False)


def parse_placements(raw: Optional[str]) -> dict[str, list[str]]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return {str(k): [str(x) for x in (v or [])] for k, v in data.items()}
    except (TypeError, json.JSONDecodeError):
        pass
    return {}


def normalize_networks(
    networks: Optional[list[str]] = None,
    network: Optional[str] = None,
) -> str:
    """Stocke 1..n réseaux en CSV (instagram,facebook)."""
    items: list[str] = []
    if networks:
        items = [n.strip() for n in networks if n and n.strip() in ALLOWED_NETWORKS]
    elif network:
        items = [n.strip() for n in network.split(",") if n.strip() in ALLOWED_NETWORKS]
    deduped: list[str] = []
    seen: set[str] = set()
    for n in items:
        if n not in seen:
            seen.add(n)
            deduped.append(n)
    return ",".join(deduped or ["instagram"])


def networks_list(value: Optional[str]) -> list[str]:
    return [n.strip() for n in (value or "").split(",") if n.strip()]


class PostIn(BaseModel):
    title: str = ""
    product_name: str = ""
    offer_text: str = ""
    tone: str = "promo"
    network: str = "instagram"  # CSV ou mono
    networks: Optional[list[Network]] = None
    format: Format = "feed"
    placements: Optional[dict[str, list[str]]] = None
    status: Status = "draft"
    caption: str = ""
    hashtags: str = ""
    image_prompt: str = ""
    image_url: Optional[str] = None
    image_urls: Optional[Union[list[Any], str]] = None
    review_note: str = ""
    scheduled_at: Optional[datetime] = None
    quality_check: Optional[dict[str, Any]] = None
    offer_ends_at: Optional[datetime] = None
    price_ttc: bool = True
    stock_note: str = ""
    legal_mentions: str = ""

    @field_validator("image_url", mode="before")
    @classmethod
    def _image_url_str(cls, v: Any) -> Optional[str]:
        if v is None or v == "":
            return None
        if isinstance(v, dict):
            url = str(v.get("url") or "").strip()
            return url or None
        return str(v).strip() or None

    @field_validator("image_urls", mode="before")
    @classmethod
    def _image_urls_list(cls, v: Any) -> list[str]:
        return _coerce_url_list(v)

    def resolved_networks(self) -> str:
        return normalize_networks(self.networks, self.network)


class PostUpdateIn(BaseModel):
    title: Optional[str] = None
    product_name: Optional[str] = None
    offer_text: Optional[str] = None
    tone: Optional[str] = None
    network: Optional[str] = None
    networks: Optional[list[Network]] = None
    format: Optional[Format] = None
    placements: Optional[dict[str, list[str]]] = None
    caption: Optional[str] = None
    hashtags: Optional[str] = None
    image_prompt: Optional[str] = None
    image_url: Optional[str] = None
    image_urls: Optional[Union[list[Any], str]] = None
    review_note: Optional[str] = None
    scheduled_at: Optional[datetime] = None
    offer_ends_at: Optional[datetime] = None
    price_ttc: Optional[bool] = None
    stock_note: Optional[str] = None
    legal_mentions: Optional[str] = None

    @field_validator("image_url", mode="before")
    @classmethod
    def _image_url_str(cls, v: Any) -> Optional[str]:
        if v is None or v == "":
            return None
        if isinstance(v, dict):
            url = str(v.get("url") or "").strip()
            return url or None
        return str(v).strip() or None

    @field_validator("image_urls", mode="before")
    @classmethod
    def _image_urls_list(cls, v: Any) -> Optional[list[str]]:
        if v is None:
            return None
        return _coerce_url_list(v)


class TransitionIn(BaseModel):
    action: Literal[
        "submit",
        "approve",
        "reject",
        "schedule",
        "publish",
        "reopen",
        "back_to_draft",
    ]
    message: str = ""
    scheduled_at: Optional[datetime] = None
    skip_review: bool = False


class EventOut(BaseModel):
    id: int
    action: str
    from_status: Optional[str]
    to_status: Optional[str]
    message: str
    actor_id: Optional[int]
    created_at: datetime

    model_config = {"from_attributes": True}


class PostOut(BaseModel):
    id: int
    title: str
    product_name: str
    offer_text: str
    tone: str
    network: str
    networks: list[str] = Field(default_factory=list)
    format: str
    placements: dict[str, list[str]] = Field(default_factory=dict)
    status: str
    caption: str
    hashtags: str
    image_prompt: str
    image_url: Optional[str]
    image_urls: list[str] = Field(default_factory=list)
    review_note: str = ""
    rejection_reason: Optional[str] = None
    submitted_at: Optional[datetime] = None
    approved_at: Optional[datetime] = None
    approved_by_id: Optional[int] = None
    scheduled_at: Optional[datetime]
    published_at: Optional[datetime]
    author_id: Optional[int]
    created_at: datetime
    updated_at: datetime
    next_actions: list[str] = []
    quality_check: Optional[dict[str, Any]] = None
    offer_ends_at: Optional[datetime] = None
    price_ttc: bool = True
    stock_note: str = ""
    legal_mentions: str = ""
    deliveries: list[dict[str, Any]] = Field(default_factory=list)

    model_config = {"from_attributes": True}


ACTION_TO_STATUS = {
    "submit": "in_review",
    "approve": "approved",
    "reject": "rejected",
    "schedule": "scheduled",
    "publish": "published",
    "reopen": "draft",
    "back_to_draft": "draft",
}


def _parse_image_urls(raw: Optional[str], cover: Optional[str] = None) -> list[str]:
    urls: list[str] = []
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                urls = [str(u).strip() for u in parsed if str(u).strip()]
        except (TypeError, json.JSONDecodeError):
            urls = []
    if not urls and cover:
        urls = [cover]
    return urls


def _coerce_url_list(value: Any) -> list[str]:
    """Accepte list[str] ou list[{url}] / JSON string."""
    if value is None:
        return []
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return []
        if text.startswith("["):
            try:
                value = json.loads(text)
            except json.JSONDecodeError:
                return [text] if text.startswith("http") else []
        else:
            return [text] if text.startswith("http") else []
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        if isinstance(item, str) and item.strip():
            out.append(item.strip())
        elif isinstance(item, dict):
            url = str(item.get("url") or "").strip()
            if url:
                out.append(url)
    return out


def _dump_image_urls(urls: Any) -> str:
    clean = _coerce_url_list(urls)
    return json.dumps(clean, ensure_ascii=False)


def _out(row: SocialPost) -> PostOut:
    raw = {c.name: getattr(row, c.name) for c in SocialPost.__table__.columns}
    raw["image_urls"] = _parse_image_urls(raw.get("image_urls"), raw.get("image_url"))
    qc = raw.get("quality_check")
    try:
        raw["quality_check"] = json.loads(qc) if qc else None
        if not isinstance(raw["quality_check"], dict):
            raw["quality_check"] = None
    except (TypeError, json.JSONDecodeError):
        raw["quality_check"] = None
    nets = networks_list(row.network)
    places = parse_placements(raw.get("placements"))
    if not places:
        places = normalize_placements(None, networks=nets, creative_format=row.format or "feed")
    raw["placements"] = places
    data = PostOut.model_validate(raw)
    data.networks = nets
    data.placements = places
    data.next_actions = list(workflow.next_actions(row.status))
    try:
        from sqlalchemy import inspect as sa_inspect

        sess = sa_inspect(row).session
        if sess is not None:
            drows = sess.query(DeliveryTarget).filter(DeliveryTarget.post_id == row.id).all()
            data.deliveries = delivery_svc.deliveries_out(drows)
        else:
            data.deliveries = []
    except Exception:
        data.deliveries = []
    return data


def _log(
    db: Session,
    post: SocialPost,
    *,
    actor: User,
    action: str,
    from_status: str,
    to_status: str,
    message: str = "",
) -> None:
    db.add(
        PostEvent(
            post_id=post.id,
            actor_id=actor.id,
            action=action,
            from_status=from_status,
            to_status=to_status,
            message=message,
        )
    )


@router.get("/pipeline/meta")
def pipeline_meta(_: Annotated[User, Depends(get_current_user)]):
    return {
        "columns": [
            {"id": s, "label": workflow.STATUS_LABELS_FR[s]}
            for s in workflow.pipeline_columns()
        ],
        "labels": workflow.STATUS_LABELS_FR,
        "transitions": {k: sorted(v) for k, v in workflow.TRANSITIONS.items()},
    }


@router.get("", response_model=list[PostOut])
def list_posts(
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
    status_filter: Optional[str] = None,
):
    q = db.query(SocialPost).order_by(SocialPost.updated_at.desc())
    if status_filter:
        q = q.filter(SocialPost.status == status_filter)
    return [_out(r) for r in q.all()]


@router.post("", response_model=PostOut, status_code=201)
def create_post(
    payload: PostIn,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    title = (payload.title or payload.product_name or "Nouvelle affiche").strip()
    initial = payload.status if payload.status in {"draft", "in_review"} else "draft"
    row = SocialPost(
        title=title,
        product_name=payload.product_name,
        offer_text=payload.offer_text,
        tone=payload.tone,
        network=payload.resolved_networks(),
        format=payload.format,
        placements=placements_json(
            payload.placements,
            networks=networks_list(payload.resolved_networks()),
            creative_format=payload.format,
        ),
        status=initial,
        caption=payload.caption,
        hashtags=payload.hashtags,
        image_prompt=payload.image_prompt,
        image_url=payload.image_url or ((payload.image_urls or [None])[0]),
        image_urls=_dump_image_urls(payload.image_urls or ([payload.image_url] if payload.image_url else [])),
        review_note=payload.review_note or "",
        scheduled_at=payload.scheduled_at,
        author_id=user.id,
        quality_check=json.dumps(payload.quality_check, ensure_ascii=False) if payload.quality_check else "",
        offer_ends_at=payload.offer_ends_at,
        price_ttc=payload.price_ttc,
        stock_note=payload.stock_note or "",
        legal_mentions=payload.legal_mentions or "",
    )
    if initial == "in_review":
        row.submitted_at = datetime.utcnow()
    db.add(row)
    db.commit()
    db.refresh(row)
    _log(db, row, actor=user, action="create", from_status="", to_status=row.status, message="Création")
    db.commit()
    db.refresh(row)
    return _out(row)


@router.get("/{post_id}", response_model=PostOut)
def get_post(
    post_id: int,
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    return _out(row)


@router.get("/{post_id}/events", response_model=list[EventOut])
def list_events(
    post_id: int,
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    events = (
        db.query(PostEvent)
        .filter(PostEvent.post_id == post_id)
        .order_by(PostEvent.created_at.desc())
        .all()
    )
    return [EventOut.model_validate(e) for e in events]


@router.patch("/{post_id}", response_model=PostOut)
def update_post(
    post_id: int,
    payload: PostUpdateIn,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    if row.status in {"published"}:
        raise HTTPException(status_code=400, detail="Une publication publiée n'est plus éditable")
    data = payload.model_dump(exclude_unset=True)
    nets_changed = "networks" in data or "network" in data
    if nets_changed:
        row.network = normalize_networks(data.pop("networks", None), data.pop("network", row.network))
    if "placements" in data:
        places = data.pop("placements")
        row.placements = placements_json(
            places,
            networks=networks_list(row.network),
            creative_format=data.get("format") or row.format or "feed",
        )
    elif nets_changed:
        current = parse_placements(row.placements)
        row.placements = placements_json(
            current,
            networks=networks_list(row.network),
            creative_format=row.format or "feed",
        )
    if "image_urls" in data:
        urls = data.pop("image_urls") or []
        row.image_urls = _dump_image_urls(urls)
        if urls and "image_url" not in data:
            row.image_url = urls[0]
    for key, value in data.items():
        setattr(row, key, value)
    row.updated_at = datetime.utcnow()
    _log(db, row, actor=user, action="edit", from_status=row.status, to_status=row.status, message="Contenu modifié")
    db.commit()
    db.refresh(row)
    return _out(row)


@router.post("/{post_id}/transition", response_model=PostOut)
def transition_post(
    post_id: int,
    payload: TransitionIn,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")

    action = payload.action
    if action == "approve" and payload.skip_review and row.status == "draft":
        target = "approved"
    else:
        target = ACTION_TO_STATUS.get(action)
    if not target:
        raise HTTPException(status_code=400, detail="Action inconnue")

    if action == "reject" and not payload.message.strip():
        raise HTTPException(status_code=400, detail="Motif de rejet obligatoire")

    if action == "approve" and user.role not in {"admin", "editor"}:
        # editors can approve in this V1; tighten later if needed
        pass

    try:
        if not (action == "approve" and payload.skip_review and row.status == "draft"):
            workflow.assert_transition(row.status, target)
        elif row.status != "draft":
            workflow.assert_transition(row.status, target)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # Contenu minimum avant validation / publication
    if target in {"in_review", "approved", "scheduled", "published"}:
        if not (row.caption or "").strip():
            raise HTTPException(status_code=400, detail="Légende obligatoire avant cette étape")
        if not row.image_url:
            raise HTTPException(status_code=400, detail="Visuel obligatoire avant cette étape")

    from_status = row.status
    try:
        workflow.apply_side_effects(
            row,
            target,
            user_id=user.id,
            scheduled_at=payload.scheduled_at,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if target == "rejected":
        row.rejection_reason = payload.message.strip()

    if payload.message and target != "rejected":
        row.review_note = payload.message.strip()

    row.status = target
    row.updated_at = datetime.utcnow()
    _log(
        db,
        row,
        actor=user,
        action=action,
        from_status=from_status,
        to_status=target,
        message=payload.message.strip(),
    )

    # File de diffusion par réseau / emplacement
    if target == "scheduled":
        delivery_svc.sync_targets_from_post(
            db, row, status=delivery_svc.QUEUED, scheduled_at=row.scheduled_at
        )
    elif target == "published":
        delivery_svc.sync_targets_from_post(
            db, row, status=delivery_svc.QUEUED, scheduled_at=row.scheduled_at or datetime.utcnow()
        )
        for t in db.query(DeliveryTarget).filter(DeliveryTarget.post_id == row.id).all():
            if t.status != delivery_svc.CANCELLED:
                delivery_svc.attempt_publish_target(db, t)

    db.commit()
    db.refresh(row)
    return _out(row)


def _can_delete(user: User, row: SocialPost) -> bool:
    """Une publication déjà publiée ne peut être supprimée que par un administrateur."""
    return row.status != "published" or user.role == "admin"


def _purge(db: Session, row: SocialPost) -> None:
    db.query(PostEvent).filter(PostEvent.post_id == row.id).delete(synchronize_session=False)
    db.delete(row)


@router.delete("/{post_id}", status_code=204)
def delete_post(
    post_id: int,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    if not _can_delete(user, row):
        raise HTTPException(
            status_code=403,
            detail="Seul un administrateur peut supprimer une publication déjà publiée",
        )
    _purge(db, row)
    db.commit()


class BulkDeleteIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=200)


@router.post("/bulk-delete")
def bulk_delete_posts(
    payload: BulkDeleteIn,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    rows = db.query(SocialPost).filter(SocialPost.id.in_(payload.ids)).all()
    deleted: list[int] = []
    skipped: list[int] = []
    for row in rows:
        if _can_delete(user, row):
            deleted.append(row.id)
            _purge(db, row)
        else:
            skipped.append(row.id)
    db.commit()
    return {"deleted": deleted, "skipped": skipped}


@router.post("/{post_id}/duplicate", response_model=PostOut, status_code=201)
def duplicate_post(
    post_id: int,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    src = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    title = (src.title or src.product_name or "Affiche").strip()
    row = SocialPost(
        title=f"{title} (copie)"[:250],
        product_name=src.product_name,
        offer_text=src.offer_text,
        tone=src.tone,
        network=src.network,
        format=src.format,
        placements=src.placements or "{}",
        status="draft",
        caption=src.caption,
        hashtags=src.hashtags,
        image_prompt=src.image_prompt,
        image_url=src.image_url,
        image_urls=src.image_urls,
        review_note="",
        author_id=user.id,
        quality_check=src.quality_check or "",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _log(db, row, actor=user, action="create", from_status="", to_status="draft", message=f"Copie de #{src.id}")
    db.commit()
    db.refresh(row)
    return _out(row)


@router.post("/{post_id}/check", response_model=PostOut)
async def check_post(
    post_id: int,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    """Contrôle IA du prix et des textes de l'affiche ; le résultat est enregistré sur la publication."""
    row = db.query(SocialPost).filter(SocialPost.id == post_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    if not row.image_url:
        raise HTTPException(status_code=400, detail="Cette publication n'a pas de visuel à contrôler")
    result = await vision_check.check_poster(
        row.image_url,
        request=f"{row.title or ''} — {row.product_name or ''} {row.offer_text or ''}".strip(" —"),
        product_name=row.product_name or row.title or "",
        offer_text=row.offer_text or "",
    )
    result["image_url"] = row.image_url
    row.quality_check = json.dumps(result, ensure_ascii=False)
    _log(
        db,
        row,
        actor=user,
        action="check",
        from_status=row.status,
        to_status=row.status,
        message=f"Contrôle IA : {result.get('verdict')} — {result.get('summary', '')[:160]}",
    )
    db.commit()
    db.refresh(row)
    return _out(row)


@router.post("/mirror-images")
async def mirror_post_images(
    user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    """Copie sur notre serveur les images distantes (liens temporaires) de toutes les publications."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Réservé aux administrateurs")
    copied = 0
    failed = 0
    rows = db.query(SocialPost).all()
    for row in rows:
        urls = _parse_image_urls(row.image_urls, row.image_url)
        if row.image_url and row.image_url not in urls:
            urls.insert(0, row.image_url)
        if not any(storage.needs_mirroring(u) for u in urls):
            continue
        new_urls = await storage.mirror_many(urls)
        mapping = dict(zip(urls, new_urls))
        changed = any(mapping[u] != u for u in urls)
        failed += sum(1 for u in urls if storage.needs_mirroring(mapping[u]))
        if changed:
            copied += sum(1 for u in urls if mapping[u] != u)
            row.image_urls = _dump_image_urls([mapping[u] for u in urls])
            if row.image_url:
                row.image_url = mapping.get(row.image_url, row.image_url)
    db.commit()
    return {"copied": copied, "failed": failed, "total_posts": len(rows)}
