"""Bibliothèque « Mes modèles » : images de style réutilisables."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_editor
from app.models.entities import StyleTemplate, User
from app.services import storage

router = APIRouter()

MAX_BYTES = 8 * 1024 * 1024


class TemplateOut(BaseModel):
    id: int
    name: str
    image_url: str
    note: str = ""
    created_at: datetime

    model_config = {"from_attributes": True}


class TemplateIn(BaseModel):
    name: str = Field(default="", max_length=160)
    note: str = Field(default="", max_length=500)
    data_url: Optional[str] = None  # image envoyée depuis le navigateur
    from_url: Optional[str] = None  # image déjà connue (affiche générée, lien distant)


class TemplateUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=160)
    note: Optional[str] = Field(default=None, max_length=500)


@router.get("", response_model=list[TemplateOut])
def list_templates(
    _: Annotated[User, Depends(get_current_user)],
    db: Session = Depends(get_db),
):
    return db.query(StyleTemplate).order_by(StyleTemplate.created_at.desc()).all()


@router.post("", response_model=TemplateOut, status_code=201)
async def create_template(
    payload: TemplateIn,
    user: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    data: bytes | None = None
    ctype = ""
    if payload.data_url:
        try:
            data, ctype = storage.decode_data_url(payload.data_url)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=400, detail="Image illisible") from exc
    elif payload.from_url:
        src = payload.from_url.strip()
        if storage.is_local(src):
            got = storage.read_image(src)
            if not got:
                raise HTTPException(status_code=404, detail="Image introuvable")
            data, ctype = got
        elif src.startswith("http"):
            got = await storage.download(src)
            if not got:
                raise HTTPException(status_code=502, detail="Impossible de récupérer l'image (lien expiré ?)")
            data, ctype = got
    if not data:
        raise HTTPException(status_code=400, detail="Aucune image fournie")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image trop lourde (8 Mo max)")
    try:
        url = storage.save_bytes(data, "templates", ctype)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Format d'image non reconnu (JPG, PNG ou WebP)") from exc

    name = (payload.name or "").strip() or f"Modèle {datetime.utcnow().strftime('%d/%m %H:%M')}"
    row = StyleTemplate(name=name, image_url=url, note=payload.note or "", created_by_id=user.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.patch("/{template_id}", response_model=TemplateOut)
def update_template(
    template_id: int,
    payload: TemplateUpdateIn,
    _: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    row = db.query(StyleTemplate).filter(StyleTemplate.id == template_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Modèle introuvable")
    if payload.name is not None:
        row.name = payload.name.strip() or row.name
    if payload.note is not None:
        row.note = payload.note
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{template_id}", status_code=204)
def delete_template(
    template_id: int,
    _: Annotated[User, Depends(require_editor)],
    db: Session = Depends(get_db),
):
    row = db.query(StyleTemplate).filter(StyleTemplate.id == template_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Modèle introuvable")
    path = storage.local_path(row.image_url)
    db.delete(row)
    db.commit()
    if path:
        try:
            path.unlink()
        except OSError:
            pass
