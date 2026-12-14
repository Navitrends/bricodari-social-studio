"""Travailleur : publie les cibles dues, puis synchronise le catalogue."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta

from app.core.database import SessionLocal
from app.models.entities import DeliveryTarget, PostEvent, SocialPost
from app.services import catalog_sync, delivery as delivery_svc

logger = logging.getLogger("bricodari.scheduler")

AUTO_RETRY_AFTER = timedelta(minutes=15)
AUTO_RETRY_MAX = 4


def _should_send(target: DeliveryTarget, now: datetime) -> bool:
    if target.status == delivery_svc.QUEUED:
        return True
    if target.status != delivery_svc.FAILED:
        return False
    if (target.attempts or 0) >= AUTO_RETRY_MAX:
        return False
    last = target.updated_at or target.created_at
    return last is None or last <= now - AUTO_RETRY_AFTER


def publish_due_posts() -> int:
    """Prend les publications programmées dont l’heure est passée et tente l’envoi."""
    db = SessionLocal()
    handled = 0
    try:
        now = datetime.utcnow()
        scheduled = (
            db.query(SocialPost)
            .filter(
                SocialPost.status == "scheduled",
                SocialPost.scheduled_at.isnot(None),
            )
            .all()
        )
        # La file se crée seule, même avant l’heure d’envoi.
        for post in scheduled:
            if post.scheduled_at and post.scheduled_at > now:
                delivery_svc.sync_targets_from_post(
                    db, post, status=delivery_svc.QUEUED, scheduled_at=post.scheduled_at
                )
        posts = [post for post in scheduled if post.scheduled_at and post.scheduled_at <= now]
        for post in posts:
            rows = delivery_svc.sync_targets_from_post(
                db, post, status=delivery_svc.QUEUED, scheduled_at=post.scheduled_at
            )
            for target in rows:
                if target.status == delivery_svc.CANCELLED:
                    continue
                due = target.scheduled_at or post.scheduled_at
                if due and due > now:
                    continue
                if not _should_send(target, now):
                    continue
                delivery_svc.attempt_publish_target(db, target)
            active = [t for t in rows if t.status != delivery_svc.CANCELLED]
            if active and all(t.status == delivery_svc.PUBLISHED for t in active):
                post.status = "published"
                post.published_at = now
                post.updated_at = now
                db.add(
                    PostEvent(
                        post_id=post.id,
                        actor_id=None,
                        action="publish",
                        from_status="scheduled",
                        to_status="published",
                        message="Publication automatique à l’heure programmée",
                    )
                )
            handled += 1
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Échec du passage de publication programmée")
    finally:
        db.close()
    return handled


async def run_scheduler(stop: asyncio.Event) -> None:
    # Premier passage peu après le démarrage, puis chaque minute.
    try:
        await asyncio.wait_for(stop.wait(), timeout=8)
        return
    except TimeoutError:
        pass
    while not stop.is_set():
        await asyncio.to_thread(publish_due_posts)
        if catalog_sync.sync_due():
            await asyncio.to_thread(catalog_sync.sync_from_site)
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
        except TimeoutError:
            continue
