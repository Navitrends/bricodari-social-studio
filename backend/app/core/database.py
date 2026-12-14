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


def _ensure_columns() -> None:
    """Ajoute les colonnes manquantes (create_all ne modifie pas une table existante)."""
    insp = inspect(engine)
    if "social_posts" not in insp.get_table_names():
        return
    is_sqlite = settings.database_url.startswith("sqlite")
    datetime_type = "DATETIME" if is_sqlite else "TIMESTAMP"
    true_default = "1" if is_sqlite else "TRUE"
    existing = {c["name"] for c in insp.get_columns("social_posts")}
    columns = {
        "review_note": "TEXT DEFAULT ''",
        "rejection_reason": "TEXT",
        "submitted_at": datetime_type,
        "approved_at": datetime_type,
        "approved_by_id": "INTEGER",
        "image_urls": "TEXT DEFAULT '[]'",
        "quality_check": "TEXT DEFAULT ''",
        "placements": "TEXT DEFAULT '{}'",
        "offer_ends_at": datetime_type,
        "price_ttc": f"BOOLEAN DEFAULT {true_default}",
        "stock_note": "VARCHAR(255) DEFAULT ''",
        "legal_mentions": "TEXT DEFAULT ''",
        "video_url": "VARCHAR(1024)",
        "video_status": "VARCHAR(32) DEFAULT ''",
        "video_request_id": "VARCHAR(128) DEFAULT ''",
        "video_prompt": "TEXT DEFAULT ''",
        "video_error": "TEXT DEFAULT ''",
        "blog_title": "VARCHAR(300) DEFAULT ''",
        "blog_body": "TEXT DEFAULT ''",
        "blog_tags": "TEXT DEFAULT ''",
        "blog_community": "VARCHAR(255) DEFAULT ''",
        "site_url": "VARCHAR(1024) DEFAULT ''",
        "include_quora": f"BOOLEAN DEFAULT {'0' if is_sqlite else 'FALSE'}",
    }
    with engine.begin() as conn:
        for name, ddl in columns.items():
            if name not in existing:
                conn.execute(text(f"ALTER TABLE social_posts ADD COLUMN {name} {ddl}"))
        # Ancien statut V0 "ready" → pipeline "approved"
        conn.execute(text("UPDATE social_posts SET status='approved' WHERE status='ready'"))
    if "delivery_targets" in insp.get_table_names():
        delivery_cols = {c["name"] for c in insp.get_columns("delivery_targets")}
        if "external_url" not in delivery_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE delivery_targets ADD COLUMN external_url VARCHAR(1024) DEFAULT ''"))


def init_db() -> None:
    from app.models import entities  # noqa: F401
    from app.core.bootstrap import ensure_admin_user

    Base.metadata.create_all(bind=engine)
    _ensure_columns()
    db = SessionLocal()
    try:
        ensure_admin_user(db)
    finally:
        db.close()
