from collections.abc import Generator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_sqlite_columns() -> None:
    if not settings.database_url.startswith("sqlite"):
        return
    insp = inspect(engine)
    if "social_posts" not in insp.get_table_names():
        return
    existing = {c["name"] for c in insp.get_columns("social_posts")}
    alters = {
        "review_note": "ALTER TABLE social_posts ADD COLUMN review_note TEXT DEFAULT ''",
        "rejection_reason": "ALTER TABLE social_posts ADD COLUMN rejection_reason TEXT",
        "submitted_at": "ALTER TABLE social_posts ADD COLUMN submitted_at DATETIME",
        "approved_at": "ALTER TABLE social_posts ADD COLUMN approved_at DATETIME",
        "approved_by_id": "ALTER TABLE social_posts ADD COLUMN approved_by_id INTEGER",
        "image_urls": "ALTER TABLE social_posts ADD COLUMN image_urls TEXT DEFAULT '[]'",
        "quality_check": "ALTER TABLE social_posts ADD COLUMN quality_check TEXT DEFAULT ''",
        "placements": "ALTER TABLE social_posts ADD COLUMN placements TEXT DEFAULT '{}'",
        "offer_ends_at": "ALTER TABLE social_posts ADD COLUMN offer_ends_at DATETIME",
        "price_ttc": "ALTER TABLE social_posts ADD COLUMN price_ttc BOOLEAN DEFAULT 1",
        "stock_note": "ALTER TABLE social_posts ADD COLUMN stock_note VARCHAR(255) DEFAULT ''",
        "legal_mentions": "ALTER TABLE social_posts ADD COLUMN legal_mentions TEXT DEFAULT ''",
    }
    with engine.begin() as conn:
        for name, sql in alters.items():
            if name not in existing:
                conn.execute(text(sql))
        # Ancien statut V0 "ready" → pipeline "approved"
        conn.execute(text("UPDATE social_posts SET status='approved' WHERE status='ready'"))


def init_db() -> None:
    from app.models import entities  # noqa: F401
    from app.core.bootstrap import ensure_admin_user

    Base.metadata.create_all(bind=engine)
    _ensure_sqlite_columns()
    db = SessionLocal()
    try:
        ensure_admin_user(db)
    finally:
        db.close()
