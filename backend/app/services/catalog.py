"""Catalogue produits Bricodari (lecture DB veille prix / WooCommerce)."""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import httpx

from app.core.config import ROOT_DIR, get_settings

# DB locale du module veille prix (même machine)
DEFAULT_PI_DB = (
    ROOT_DIR.parent / "bricodari-price-intelligence" / "backend" / "bricodari.db"
)

_IMAGE_CACHE_PATH = ROOT_DIR / "data" / "catalog_image_cache.json"
_OG_RE = re.compile(
    r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
_OG_RE_ALT = re.compile(
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
    re.IGNORECASE,
)


def _db_path() -> Path:
    settings = get_settings()
    configured = getattr(settings, "catalog_db_path", "") or ""
    path = Path(configured) if configured else DEFAULT_PI_DB
    if not path.is_absolute():
        # Chemin relatif : toujours depuis la racine du projet, pas du dossier de lancement
        path = ROOT_DIR / path
    return path


def catalog_status() -> dict[str, Any]:
    from app.services import catalog_sync

    sync = catalog_sync.sync_state()
    path = _db_path()
    if not path.exists():
        return {
            "ok": False,
            "path": str(path),
            "count": 0,
            "message": "Base catalogue introuvable",
            **sync,
        }
    try:
        with sqlite3.connect(str(path)) as conn:
            count = conn.execute(
                "SELECT COUNT(*) FROM products WHERE coalesce(status, 'publish') != 'trash'"
            ).fetchone()[0]
        synced = sync.get("last_success_at") or ""
        message = f"{count} produits"
        if synced:
            message += f" · mis à jour {synced}"
        elif sync.get("last_error"):
            message += f" · {sync['last_error']}"
        return {"ok": True, "path": str(path), "count": int(count), "message": message, **sync}
    except Exception as exc:
        return {"ok": False, "path": str(path), "count": 0, "message": str(exc), **sync}


def _clean_cat(raw: str) -> str:
    return (
        (raw or "")
        .replace("&amp;", "&")
        .replace("&#039;", "'")
        .strip()
    )


def list_categories(limit: int = 60) -> list[dict[str, Any]]:
    """Catégories racines (1er niveau WooCommerce) avec compteur produits."""
    path = _db_path()
    limit = max(1, min(120, int(limit or 60)))
    if not path.exists():
        return []

    with sqlite3.connect(str(path)) as conn:
        rows = conn.execute(
            """
            SELECT category, COUNT(*) AS n
            FROM products
            WHERE coalesce(status, 'publish') != 'trash'
              AND IFNULL(category, '') != ''
            GROUP BY category
            """
        ).fetchall()

    counts: dict[str, int] = {}
    for raw, n in rows:
        parts = [_clean_cat(p) for p in str(raw).split(">")]
        parts = [p for p in parts if p]
        if not parts:
            continue
        root = parts[0]
        counts[root] = counts.get(root, 0) + int(n)

    ordered = sorted(counts.items(), key=lambda x: (-x[1], x[0].lower()))[:limit]
    return [{"name": name, "count": count} for name, count in ordered]


def _display_name(name: str, parent_name: str = "", is_variation: bool = False) -> str:
    """Ex: variation '1m50' + parent 'Flexible De Douche' → 'Flexible De Douche — 1m50'."""
    child = (name or "").strip()
    parent = (parent_name or "").strip()
    if is_variation and parent and child and parent.lower() != child.lower():
        return f"{parent} — {child}"
    if not child and parent:
        return parent
    return child or parent or "Produit"


def _row_out(row: sqlite3.Row, *, image_url: str = "") -> dict[str, Any]:
    price = row["display_price"]
    is_var = bool(row["is_variation"]) if "is_variation" in row.keys() else False
    parent_name = ""
    if "parent_name" in row.keys():
        parent_name = row["parent_name"] or ""
    display = _display_name(row["name"] or "", parent_name, is_var)
    return {
        "id": row["id"],
        "woo_id": row["woo_id"],
        "parent_woo_id": row["parent_woo_id"] if "parent_woo_id" in row.keys() else None,
        "sku": row["sku"] or "",
        "name": row["name"] or "",
        "parent_name": parent_name,
        "display_name": display,
        "is_variation": is_var,
        "brand": row["brand"] or "",
        "category": _clean_cat(row["category"] or ""),
        "display_price": price,
        "currency": row["currency"] or "TND",
        "permalink": row["permalink"] or "",
        "status": row["status"] or "",
        "stock_status": row["stock_status"] if "stock_status" in row.keys() else "",
        "image_url": image_url or "",
        "label": _label(display, price, row["currency"] or "TND"),
    }


def search_products(q: str = "", limit: int = 20, category: str = "") -> list[dict[str, Any]]:
    path = _db_path()
    limit = max(1, min(50, int(limit or 20)))
    if not path.exists():
        return []

    sql = """
        SELECT
            p.id, p.woo_id, p.parent_woo_id, p.sku, p.name, p.brand, p.category,
            p.display_price, p.currency, p.permalink, p.status, p.stock_status, p.is_variation,
            parent.name AS parent_name
        FROM products p
        LEFT JOIN products parent ON parent.woo_id = p.parent_woo_id
        WHERE coalesce(p.status, 'publish') != 'trash'
    """
    params: list[Any] = []
    query = (q or "").strip()
    if query:
        sql += (
            " AND ("
            " p.name LIKE ? OR IFNULL(p.sku,'') LIKE ? OR IFNULL(p.brand,'') LIKE ?"
            " OR IFNULL(p.category,'') LIKE ? OR IFNULL(parent.name,'') LIKE ?"
            " OR IFNULL(p.permalink,'') LIKE ?"
            ")"
        )
        like = f"%{query}%"
        slug = f"%{query.replace(' ', '-').lower()}%"
        params.extend([like, like, like, like, like, slug])

    cat = _clean_cat(category)
    if cat:
        sql += (
            " AND ("
            " IFNULL(p.category,'') = ?"
            " OR IFNULL(p.category,'') LIKE ?"
            " OR IFNULL(p.category,'') LIKE ?"
            " OR IFNULL(p.category,'') LIKE ?"
            ")"
        )
        params.extend(
            [
                cat,
                f"{cat} >%",
                f"% > {cat}",
                f"% > {cat} >%",
            ]
        )

    sql += " ORDER BY coalesce(parent.name, p.name) COLLATE NOCASE, p.name COLLATE NOCASE LIMIT ?"
    params.append(limit)

    with sqlite3.connect(str(path)) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(sql, params).fetchall()

    return [_row_out(row) for row in rows]


def _label(name: str, price: Any, currency: str) -> str:
    base = (name or "").strip()
    if price is None:
        return base
    try:
        return f"{base} — {float(price):.3f} {currency}".replace(".000", "")
    except (TypeError, ValueError):
        return base


def _load_image_cache() -> dict[str, str]:
    try:
        if _IMAGE_CACHE_PATH.exists():
            data = json.loads(_IMAGE_CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {str(k): str(v) for k, v in data.items() if v}
    except Exception:
        pass
    return {}


def _save_image_cache(cache: dict[str, str]) -> None:
    try:
        _IMAGE_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        _IMAGE_CACHE_PATH.write_text(
            json.dumps(cache, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    except Exception:
        pass


def _extract_og_image(html: str, page_url: str) -> str:
    m = _OG_RE.search(html) or _OG_RE_ALT.search(html)
    if not m:
        return ""
    src = (m.group(1) or "").strip()
    if not src:
        return ""
    return urljoin(page_url, src)


def fetch_product_image(permalink: str) -> str:
    """Récupère l'image produit depuis la fiche site (og:image), avec cache local."""
    url = (permalink or "").strip()
    if not url.startswith("http"):
        return ""
    cache = _load_image_cache()
    if url in cache:
        return cache[url]
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            resp = client.get(
                url,
                headers={"User-Agent": "BricodariSocialStudio/1.0"},
            )
            if resp.status_code >= 400:
                return ""
            image = _extract_og_image(resp.text, str(resp.url))
            if image:
                cache[url] = image
                _save_image_cache(cache)
            return image
    except Exception:
        return ""


def get_product(product_id: int) -> dict[str, Any] | None:
    path = _db_path()
    if not path.exists():
        return None
    with sqlite3.connect(str(path)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            """
            SELECT
                p.id, p.woo_id, p.parent_woo_id, p.sku, p.name, p.brand, p.category,
                p.display_price, p.currency, p.permalink, p.status, p.stock_status, p.is_variation,
                parent.name AS parent_name
            FROM products p
            LEFT JOIN products parent ON parent.woo_id = p.parent_woo_id
            WHERE p.id = ?
            """,
            (product_id,),
        ).fetchone()
    if not row:
        return None
    permalink = row["permalink"] or ""
    image_url = fetch_product_image(permalink) if permalink else ""
    return _row_out(row, image_url=image_url)
