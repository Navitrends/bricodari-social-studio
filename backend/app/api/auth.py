import secrets
import string
from datetime import datetime
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_admin
from app.core.security import create_access_token, hash_password, verify_password
from app.models.entities import PostEvent, SocialPost, StyleTemplate, User

router = APIRouter()

Role = Literal["admin", "editor", "viewer"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    role: str
    is_active: bool
    last_login_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    posts_count: int = 0

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreateIn(BaseModel):
    email: EmailStr
    full_name: str = ""
    password: str = Field(min_length=8)
    role: Role = "editor"


def _user_out(user: User) -> UserOut:
    return UserOut.model_validate(user)


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email ou mot de passe incorrect",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Compte désactivé")

    user.last_login_at = datetime.utcnow()
    db.commit()
    db.refresh(user)

    token = create_access_token(user.email, extra={"role": user.role, "uid": user.id})
    return TokenOut(access_token=token, user=_user_out(user))


@router.get("/me", response_model=UserOut)
def me(user: Annotated[User, Depends(get_current_user)]):
    return _user_out(user)


@router.get("/users", response_model=list[UserOut])
def list_users(
    _: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    counts = dict(
        db.query(SocialPost.author_id, func.count(SocialPost.id)).group_by(SocialPost.author_id).all()
    )
    out = []
    for u in db.query(User).order_by(User.id.asc()).all():
        item = _user_out(u)
        item.posts_count = int(counts.get(u.id, 0))
        out.append(item)
    return out


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    payload: UserCreateIn,
    _: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Cet email existe déjà")
    user = User(
        email=email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _user_out(user)


# ---------------------------------------------------------------------------
# Gestion des comptes
# ---------------------------------------------------------------------------


class UserUpdateIn(BaseModel):
    email: Optional[EmailStr] = None
    full_name: Optional[str] = Field(default=None, max_length=255)
    role: Optional[Role] = None
    is_active: Optional[bool] = None


class ResetPasswordIn(BaseModel):
    password: Optional[str] = Field(default=None, min_length=8)


class ProfileUpdateIn(BaseModel):
    full_name: str = Field(max_length=255)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


def _generate_password(length: int = 12) -> str:
    alphabet = string.ascii_letters + string.digits
    while True:
        pwd = "".join(secrets.choice(alphabet) for _ in range(length))
        if any(c.islower() for c in pwd) and any(c.isupper() for c in pwd) and any(c.isdigit() for c in pwd):
            return pwd


def _active_admins(db: Session, exclude_id: Optional[int] = None) -> int:
    q = db.query(User).filter(User.role == "admin", User.is_active.is_(True))
    if exclude_id is not None:
        q = q.filter(User.id != exclude_id)
    return q.count()


def _get_user_or_404(db: Session, user_id: int) -> User:
    row = db.query(User).filter(User.id == user_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Compte introuvable")
    return row


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdateIn,
    admin: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    row = _get_user_or_404(db, user_id)
    data = payload.model_dump(exclude_unset=True)

    if "email" in data and data["email"]:
        email = str(data["email"]).lower().strip()
        if email != row.email and db.query(User).filter(User.email == email).first():
            raise HTTPException(status_code=400, detail="Cet email existe déjà")
        row.email = email
    if "full_name" in data and data["full_name"] is not None:
        row.full_name = data["full_name"].strip()

    new_role = data.get("role", row.role)
    new_active = data.get("is_active", row.is_active)
    if row.id == admin.id and not new_active:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas désactiver votre propre compte")
    losing_admin = row.role == "admin" and row.is_active and (new_role != "admin" or not new_active)
    if losing_admin and _active_admins(db, exclude_id=row.id) == 0:
        raise HTTPException(status_code=400, detail="Il doit rester au moins un administrateur actif")
    row.role = new_role
    row.is_active = new_active

    db.commit()
    db.refresh(row)
    return _user_out(row)


@router.post("/users/{user_id}/reset-password")
def reset_user_password(
    user_id: int,
    payload: ResetPasswordIn,
    _: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    """Définit un nouveau mot de passe (généré si non fourni). Il n'est affiché qu'une fois."""
    row = _get_user_or_404(db, user_id)
    password = payload.password or _generate_password()
    row.hashed_password = hash_password(password)
    db.commit()
    return {"password": password}


@router.delete("/users/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    admin: Annotated[User, Depends(require_admin)],
    db: Session = Depends(get_db),
):
    row = _get_user_or_404(db, user_id)
    if row.id == admin.id:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas supprimer votre propre compte")
    if row.role == "admin" and row.is_active and _active_admins(db, exclude_id=row.id) == 0:
        raise HTTPException(status_code=400, detail="Il doit rester au moins un administrateur actif")
    # On conserve les publications et l'historique : seuls les liens vers le compte sont retirés
    db.query(SocialPost).filter(SocialPost.author_id == row.id).update({"author_id": None})
    db.query(SocialPost).filter(SocialPost.approved_by_id == row.id).update({"approved_by_id": None})
    db.query(PostEvent).filter(PostEvent.actor_id == row.id).update({"actor_id": None})
    db.query(StyleTemplate).filter(StyleTemplate.created_by_id == row.id).update({"created_by_id": None})
    db.delete(row)
    db.commit()


@router.patch("/me", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateIn,
    user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    user.full_name = payload.full_name.strip()
    db.commit()
    db.refresh(user)
    return _user_out(user)


@router.post("/change-password", status_code=204)
def change_password(
    payload: ChangePasswordIn,
    user: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Mot de passe actuel incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="Le nouveau mot de passe doit être différent")
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
