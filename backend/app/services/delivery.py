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
MANUAL = "manual"

# Réseaux qui reçoivent un texte long (titre + article / réponse) en plus de l'affiche
BLOG_NETWORKS = {"tumblr", "reddit"}

STATUS_FR = {
    QUEUED: "En attente",
    PUBLISHING: "En attente",
    MANUAL: "En attente",
    PUBLISHED: "Publié",
    FAILED: "Échec",
    CANCELLED: "Annulé",
}

_REASON_RULES = (
    (("access token", "oauth", "session has expired", "invalid token", "error validating", "token is invalid"),
     "Le jeton du réseau est expiré ou invalide. Vérifiez la liaison dans Réglages."),
    (("permission", "not authorized", "insufficient", "scope"),
     "Le compte n’a pas l’autorisation de publier sur ce réseau."),
    (("rate limit", "too many", "429"),
     "Le réseau a limité les envois. L’envoi sera retenté automatiquement."),
    (("timeout", "timed out", "connection", "temporarily", "503", "502"),
     "Le réseau n’a pas répondu. L’envoi sera retenté automatiquement."),
    (("duplicate", "already posted"),
     "Ce contenu semble déjà publié sur le réseau."),
)


def french_reason(text: str) -> str:
    """Raison d’échec lisible, en français."""
    raw = (text or "").strip()
    if not raw:
        return "L’envoi a échoué, sans détail renvoyé par le réseau."
    low = raw.lower()
    for keys, message in _REASON_RULES:
        if any(key in low for key in keys):
            return message
    french_hint = any(
        word in low
        for word in (
            "non ", "doit ", "choisissez", "indiquez", "visuel", "contenu",
            "jeton", "compte ", "génér", "introuvable", "obligatoire",
            "réglages", "réseau", "envoi", "instagram", "facebook", "tiktok",
            "pinterest", "tumblr", "reddit", "meta ",
        )
    )
    if french_hint:
        return raw
    return f"Le réseau a refusé l’envoi : {raw}"


def blog_missing(post: SocialPost) -> list[str]:
    """Champs du contenu blog encore vides (titre, texte, communauté pour Reddit)."""
    missing: list[str] = []
    if not (post.blog_title or "").strip():
        missing.append("titre")
    if not (post.blog_body or "").strip():
        missing.append("texte long")
    return missing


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
        if key not in wanted and existing[key].status in {QUEUED, FAILED, PUBLISHING, MANUAL}:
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
                row.last_error = ""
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
    """Envoie réellement la cible vers l’API du réseau, puis marque publié ou échec."""
    from app.services.publishers import PublishError, publish

    target.status = PUBLISHING
    target.attempts = (target.attempts or 0) + 1
    target.updated_at = datetime.utcnow()
    db.flush()

    post = db.query(SocialPost).filter(SocialPost.id == target.post_id).first()
    if post is None:
        target.status = FAILED
        target.last_error = "Publication introuvable"
        target.updated_at = datetime.utcnow()
        return target

    if target.network in BLOG_NETWORKS:
        missing = blog_missing(post)
        if missing:
            target.status = FAILED
            target.last_error = (
                "Contenu blog incomplet : " + ", ".join(missing)
                + " — à renseigner dans l’onglet Textes."
            )
            target.updated_at = datetime.utcnow()
            return target

    try:
        result = publish(post, target)
    except PublishError as exc:
        target.status = FAILED
        target.last_error = str(exc)
        target.updated_at = datetime.utcnow()
        return target
    except Exception as exc:
        target.status = FAILED
        target.last_error = f"Échec d’envoi : {exc}"
        target.updated_at = datetime.utcnow()
        return target

    now = datetime.utcnow()
    target.status = PUBLISHED
    target.published_at = now
    target.updated_at = now
    target.last_error = ""
    target.external_id = result.get("external_id") or ""
    target.external_url = result.get("external_url") or ""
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
    out = []
    for t in rows:
        url = getattr(t, "external_url", "") or ""
        reason = french_reason(t.last_error) if t.status == FAILED else ""
        out.append(
            {
                "id": t.id,
                "post_id": t.post_id,
                "network": t.network,
                "placement": t.placement,
                "status": t.status,
                "status_label": STATUS_FR.get(t.status, "En attente"),
                "scheduled_at": t.scheduled_at.isoformat() + "Z" if t.scheduled_at else None,
                "published_at": t.published_at.isoformat() + "Z" if t.published_at else None,
                "attempts": t.attempts or 0,
                "last_error": reason or (t.last_error or ""),
                "reason": reason,
                "external_id": t.external_id or "",
                "external_url": url,
                "link_missing": t.status == PUBLISHED and not url,
            }
        )
    return out
