from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.entities import User


def ensure_admin_user(db: Session) -> None:
    """Crée l'admin initial uniquement si la base n'a aucun utilisateur."""
    if db.query(User).count() > 0:
        return
    settings = get_settings()
    admin = User(
        email=settings.auth_admin_email.lower().strip(),
        full_name=settings.auth_admin_name,
        hashed_password=hash_password(settings.auth_admin_password),
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()
