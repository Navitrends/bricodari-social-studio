from typing import Annotated, Any, Optional

from fastapi import APIRouter, Depends, Query

from app.core.deps import get_current_user, require_admin
from app.models.entities import User
from app.services import catalog, catalog_sync

router = APIRouter()


@router.get("/status")
def catalog_status(_: Annotated[User, Depends(get_current_user)]) -> dict[str, Any]:
    return catalog.catalog_status()


@router.post("/sync")
def catalog_sync_now(_: Annotated[User, Depends(require_admin)]) -> dict[str, Any]:
    return catalog_sync.sync_from_site()


@router.get("/categories")
def catalog_categories(
    _: Annotated[User, Depends(get_current_user)],
    limit: int = Query(60, ge=1, le=120),
) -> list[dict[str, Any]]:
    return catalog.list_categories(limit=limit)


@router.get("/products")
def catalog_products(
    _: Annotated[User, Depends(get_current_user)],
    q: Optional[str] = Query(None, description="Recherche nom / SKU / marque"),
    category: Optional[str] = Query(None, description="Filtre catégorie (racine ou segment)"),
    limit: int = Query(20, ge=1, le=50),
) -> list[dict[str, Any]]:
    return catalog.search_products(q or "", limit=limit, category=category or "")


@router.get("/products/{product_id}")
def catalog_product_detail(
    product_id: int,
    _: Annotated[User, Depends(get_current_user)],
) -> dict[str, Any]:
    row = catalog.get_product(product_id)
    if not row:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Produit catalogue introuvable")
    return row


@router.get("/products/{product_id}/image")
def catalog_product_image(
    product_id: int,
    _: Annotated[User, Depends(get_current_user)],
) -> dict[str, Any]:
    row = catalog.get_product(product_id)
    if not row:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Produit catalogue introuvable")
    return {
        "id": row["id"],
        "name": row["name"],
        "permalink": row.get("permalink") or "",
        "image_url": row.get("image_url") or "",
    }
