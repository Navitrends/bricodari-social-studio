"""File de diffusion par réseau + emplacement (avant branchement Meta/TikTok réel)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.models.entities import DeliveryTarget, SocialPost
from app.services.placements_util import networks_list, normalize_placements, parse_placements

# Statuts exposés à l'UI
QUEUED = "queued"
PUBLISHING = "publishing"
PUBLISHED = "published"
FAILED = "failed"
CANCELLED = "cancelled"


def _placement_pairs(post: SocialPost) -> list[tuple[str, str]]:
    nets = networks_list(post.network)
    places = parse_placements(post.placements)
    if not places:
        places = normalize_placements(None, networks=nets, creative_format=post.format or "feed")
    pairs: list[tuple[str, str]] = []
    for net in nets:
        for place in places.get(net) or ["feed"]:
            pairs.append((net, place))
    return pairs


def sync_targets_from_post(
    db: Session,
    post: SocialPost,
    *,
    status: str = QUEUED,
    scheduled_at: Optional[datetime] = None,
) -> list[DeliveryTarget]:
    """Crée / met à jour les cibles de diffusion selon networks + placements."""
    wanted = set(_placement_pairs(post))
    existing = {
        (t.network, t.placement): t
        for t in db.query(DeliveryTarget).filter(DeliveryTarget.post_id == post.id).all()
    }
    when = scheduled_at if scheduled_at is not None else post.scheduled_at
    out: list[DeliveryTarget] = []

    for key in list(existing.keys()):
        if key not in wanted and existing[key].status in {QUEUED, FAILED, PUBLISHING}:
            existing[key].status = CANCELLED
            existing[key].updated_at = datetime.utcnow()

    for net, place in wanted:
        row = existing.get((net, place))
        if not row:
            row = DeliveryTarget(
                post_id=post.id,
                network=net,
                placement=place,
                status=status,
                scheduled_at=when,
            )
            db.add(row)
        else:
            if row.status in {CANCELLED}:
                row.status = status
                row.last_error = ""
            elif row.status in {QUEUED, FAILED} and status == QUEUED:
                row.status = QUEUED
            if status == QUEUED:
                row.scheduled_at = when
            row.updated_at = datetime.utcnow()
        out.append(row)

    db.flush()
    return out


def mark_targets(
    db: Session,
    post: SocialPost,
    *,
    status: str,
    error: str = "",
) -> list[DeliveryTarget]:
    rows = (
        db.query(DeliveryTarget)
        .filter(
            DeliveryTarget.post_id == post.id,
            DeliveryTarget.status.in_([QUEUED, PUBLISHING, FAILED]),
        )
        .all()
    )
    if not rows:
        rows = sync_targets_from_post(db, post, status=status, scheduled_at=post.scheduled_at)
    now = datetime.utcnow()
    for row in rows:
        if row.status == CANCELLED:
            continue
        row.status = status
        row.updated_at = now
        if status == PUBLISHED:
            row.published_at = now
            row.last_error = ""
            row.attempts = (row.attempts or 0) + 1
        elif status == FAILED:
            row.last_error = error or row.last_error or "Échec de publication"
            row.attempts = (row.attempts or 0) + 1
        elif status == PUBLISHING:
            row.attempts = (row.attempts or 0) + 1
    db.flush()
    return rows


def attempt_publish_target(db: Session, target: DeliveryTarget) -> DeliveryTarget:
    """
    Tentative de publication d'une cible.
    Tant que Meta/TikTok ne sont pas branchés : bascule en « published » (simulé)
    sauf si le réseau n'a pas de token configuré → failed avec message clair.
    """
    from app.core.config import get_settings

    settings = get_settings()
    target.status = PUBLISHING
    target.attempts = (target.attempts or 0) + 1
    target.updated_at = datetime.utcnow()
    db.flush()

    meta_ok = bool(settings.meta_page_access_token and settings.meta_app_id)
    tiktok_ok = bool(settings.tiktok_client_key and settings.tiktok_client_secret)

    if target.network in {"instagram", "facebook"}:
        if not meta_ok:
            target.status = FAILED
            target.last_error = (
                "Meta non connecté — configurez App ID + Page token dans Paramètres. "
                "La file est prête ; la publication réelle sera branchée ensuite."
            )
            target.updated_at = datetime.utcnow()
            return target
        # Branchement API réel à venir
        target.status = FAILED
        target.last_error = "Connecteur Meta en cours d’intégration — cible en échec pour retry ultérieur."
        target.updated_at = datetime.utcnow()
        return target

    if target.network == "tiktok":
        if not tiktok_ok:
            target.status = FAILED
            target.last_error = "TikTok non connecté — renseignez les clés dans Paramètres."
            target.updated_at = datetime.utcnow()
            return target
        target.status = FAILED
        target.last_error = "Connecteur TikTok en cours d’intégration."
        target.updated_at = datetime.utcnow()
        return target

    target.status = FAILED
    target.last_error = f"Réseau inconnu : {target.network}"
    target.updated_at = datetime.utcnow()
    return target


def retry_target(db: Session, target_id: int) -> DeliveryTarget:
    row = db.query(DeliveryTarget).filter(DeliveryTarget.id == target_id).first()
    if not row:
        raise ValueError("Cible introuvable")
    row.status = QUEUED
    row.last_error = ""
    row.updated_at = datetime.utcnow()
    db.flush()
    return attempt_publish_target(db, row)


def deliveries_out(rows: list[DeliveryTarget]) -> list[dict]:
    return [
        {
            "id": t.id,
            "post_id": t.post_id,
            "network": t.network,
            "placement": t.placement,
            "status": t.status,
            "scheduled_at": t.scheduled_at.isoformat() + "Z" if t.scheduled_at else None,
            "published_at": t.published_at.isoformat() + "Z" if t.published_at else None,
            "attempts": t.attempts or 0,
            "last_error": t.last_error or "",
            "external_id": t.external_id or "",
        }
        for t in rows
    ]
