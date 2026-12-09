"""Pipeline éditorial Social Studio — transitions contrôlées."""

from __future__ import annotations

from datetime import datetime
from typing import Iterable

# draft → in_review → approved → scheduled → published
# rejected revient en draft (avec note)
STATUSES = ("draft", "in_review", "approved", "scheduled", "published", "rejected")

TRANSITIONS: dict[str, set[str]] = {
    "draft": {"in_review", "approved"},  # admin peut skip review
    "in_review": {"approved", "rejected", "draft"},
    "rejected": {"draft", "in_review"},
    "approved": {"scheduled", "published", "draft"},
    "scheduled": {"published", "approved", "draft"},
    "published": set(),  # terminal (republish later)
}

STATUS_LABELS_FR = {
    "draft": "Brouillon",
    "in_review": "En validation",
    "approved": "Approuvé",
    "scheduled": "Planifié",
    "published": "Publié",
    "rejected": "À retravailler",
}


def can_transition(current: str, target: str) -> bool:
    return target in TRANSITIONS.get(current, set())


def assert_transition(current: str, target: str) -> None:
    if current == target:
        return
    if not can_transition(current, target):
        allowed = ", ".join(sorted(TRANSITIONS.get(current, set()))) or "aucune"
        raise ValueError(
            f"Transition interdite : {STATUS_LABELS_FR.get(current, current)} → "
            f"{STATUS_LABELS_FR.get(target, target)} (autorisé : {allowed})"
        )


def pipeline_columns() -> list[str]:
    return ["draft", "in_review", "approved", "scheduled", "published"]


def next_actions(status: str) -> Iterable[str]:
    return sorted(TRANSITIONS.get(status, set()))


def apply_side_effects(row, target: str, *, user_id: int | None = None, scheduled_at: datetime | None = None) -> None:
    """Met à jour les champs liés à une transition de statut."""
    now = datetime.utcnow()
    if target == "in_review":
        row.submitted_at = now
        row.rejection_reason = None
    elif target == "approved":
        row.approved_at = now
        row.approved_by_id = user_id
        row.rejection_reason = None
    elif target == "rejected":
        row.approved_at = None
        row.approved_by_id = None
    elif target == "scheduled":
        if scheduled_at is not None:
            row.scheduled_at = scheduled_at
        if not row.scheduled_at:
            raise ValueError("Une date de planification est requise")
    elif target == "published":
        row.published_at = now
        if not row.scheduled_at:
            row.scheduled_at = now
    elif target == "draft":
        row.scheduled_at = None
