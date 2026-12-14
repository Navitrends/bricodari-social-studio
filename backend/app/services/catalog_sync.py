"""Synchronise le catalogue depuis la boutique publique bricodari.tn."""

from __future__ import annotations

import json
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import httpx

from app.core.config import ROOT_DIR
from app.services.catalog import _db_path

SITE = "https://bricodari.tn"
STORE = f"{SITE}/wp-json/wc/store/v1/products"
STATE_PATH = ROOT_DIR / "data" / "catalog_sync.json"
SYNC_EVERY = timedelta(hours=6)

_lock = threading.Lock()
_running = False


def _read_state() -> dict[str, Any]:
    try:
        if STATE_PATH.exists():
            data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {}


def _write_state(patch: dict[str, Any]) -> dict[str, Any]:
    state = _read_state()
    state.update(patch)
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    return state


def sync_state() -> dict[str, Any]:
    state = _read_state()
    return {
        "running": _running,
        "last_success_at": state.get("last_success_at") or "",
        "last_attempt_at": state.get("last_attempt_at") or "",
        "last_error": state.get("last_error") or "",
        "products": state.get("products") or 0,
        "source": state.get("source") or SITE,
    }


def sync_due() -> bool:
    if _running:
        return False
    raw = _read_state().get("last_success_at") or ""
    if not raw:
        return True
    try:
        last = datetime.fromisoformat(raw.replace("Z", ""))
    except ValueError:
        return True
    return datetime.utcnow() - last >= SYNC_EVERY


def _money(prices: dict[str, Any] | None, key: str) -> float | None:
    if not prices:
        return None
    raw = prices.get(key)
    if raw in (None, ""):
        return None
    try:
        minor = int(prices.get("currency_minor_unit") or 0)
        return float(raw) / (10 ** minor)
    except (TypeError, ValueError):
        return None


def _category(item: dict[str, Any]) -> str:
    names = [str(c.get("name") or "").strip() for c in (item.get("categories") or [])]
    return " > ".join(n for n in names if n)


def _brand(item: dict[str, Any]) -> str:
    brands = item.get("brands") or []
    if brands and isinstance(brands[0], dict):
        return str(brands[0].get("name") or "").strip()
    return ""


def _stock(item: dict[str, Any]) -> str:
    if item.get("is_in_stock"):
        return "instock"
    if item.get("is_on_backorder"):
        return "onbackorder"
    return "outofstock"


def _variation_name(item: dict[str, Any]) -> str:
    label = str(item.get("variation") or "").strip()
    if label:
        return label
    bits = []
    for attr in item.get("attributes") or []:
        value = str(attr.get("value") or attr.get("option") or "").strip()
        if value:
            bits.append(value)
    return " / ".join(bits) or str(item.get("name") or "")


def _fetch_pages(client: httpx.Client) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    page = 1
    while True:
        response = client.get(STORE, params={"per_page": 100, "page": page})
        response.raise_for_status()
        batch = response.json()
        if not batch:
            break
        items.extend(batch)
        pages = int(response.headers.get("X-WP-TotalPages") or "1")
        if page >= pages:
            break
        page += 1
    return items


def _fetch_variation(client: httpx.Client, variation_id: int) -> dict[str, Any] | None:
    response = client.get(f"{STORE}/{variation_id}")
    if response.status_code >= 400:
        return None
    data = response.json()
    return data if isinstance(data, dict) else None


def _upsert(conn: sqlite3.Connection, row: dict[str, Any]) -> None:
    existing = conn.execute("SELECT id FROM products WHERE woo_id = ?", (row["woo_id"],)).fetchone()
    now = datetime.utcnow().isoformat(sep=" ", timespec="seconds")
    if existing:
        conn.execute(
            """
            UPDATE products SET
                parent_woo_id = ?, sku = ?, name = ?, brand = ?, category = ?,
                short_description = ?, description = ?, regular_price = ?, sale_price = ?,
                display_price = ?, currency = ?, status = ?, permalink = ?, stock_status = ?,
                is_variation = ?, last_synced_at = ?, updated_at = ?
            WHERE woo_id = ?
            """,
            (
                row["parent_woo_id"],
                row["sku"],
                row["name"],
                row["brand"],
                row["category"],
                row["short_description"],
                row["description"],
                row["regular_price"],
                row["sale_price"],
                row["display_price"],
                row["currency"],
                row["status"],
                row["permalink"],
                row["stock_status"],
                row["is_variation"],
                now,
                now,
                row["woo_id"],
            ),
        )
        return
    conn.execute(
        """
        INSERT INTO products (
            woo_id, parent_woo_id, sku, name, brand, category, short_description, description,
            regular_price, sale_price, display_price, currency, status, permalink, stock_status,
            is_variation, last_synced_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            row["woo_id"],
            row["parent_woo_id"],
            row["sku"],
            row["name"],
            row["brand"],
            row["category"],
            row["short_description"],
            row["description"],
            row["regular_price"],
            row["sale_price"],
            row["display_price"],
            row["currency"],
            row["status"],
            row["permalink"],
            row["stock_status"],
            row["is_variation"],
            now,
            now,
            now,
        ),
    )


def _row_from_item(item: dict[str, Any], *, parent: dict[str, Any] | None = None) -> dict[str, Any]:
    prices = item.get("prices") or {}
    is_variation = parent is not None
    source = parent or item
    return {
        "woo_id": int(item["id"]),
        "parent_woo_id": int(parent["id"]) if parent else None,
        "sku": str(item.get("sku") or "").strip() or None,
        "name": _variation_name(item) if is_variation else str(item.get("name") or "").strip(),
        "brand": _brand(item) or _brand(source),
        "category": _category(item) or _category(source),
        "short_description": item.get("short_description") or "",
        "description": item.get("description") or "",
        "regular_price": _money(prices, "regular_price"),
        "sale_price": _money(prices, "sale_price"),
        "display_price": _money(prices, "price"),
        "currency": prices.get("currency_code") or "TND",
        "status": "publish",
        "permalink": item.get("permalink") or source.get("permalink") or "",
        "stock_status": _stock(item),
        "is_variation": 1 if is_variation else 0,
    }


def sync_from_site() -> dict[str, Any]:
    """Lit le catalogue public du site et met à jour prix, stock et liens."""
    global _running
    if not _lock.acquire(blocking=False):
        return {**sync_state(), "ok": False, "message": "Synchronisation déjà en cours"}
    _running = True
    _write_state({"last_attempt_at": datetime.utcnow().isoformat() + "Z", "last_error": ""})
    try:
        path = _db_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists():
            raise RuntimeError("Base catalogue introuvable")

        seen: set[int] = set()
        image_cache: dict[str, str] = {}
        with httpx.Client(timeout=25.0, follow_redirects=True, headers={"User-Agent": "BricodariSocialStudio/1.0"}) as client:
            products = _fetch_pages(client)
            _write_state({"progress": f"{len(products)} fiches lues"})
            rows: list[dict[str, Any]] = []
            jobs: list[tuple[int, dict[str, Any], str]] = []
            for item in products:
                rows.append(_row_from_item(item))
                image = ((item.get("images") or [{}])[0] or {}).get("src") or ""
                if image and item.get("permalink"):
                    image_cache[str(item["permalink"])] = image
                if item.get("type") == "variable":
                    for variation in item.get("variations") or []:
                        vid = variation.get("id") if isinstance(variation, dict) else variation
                        if vid:
                            jobs.append((int(vid), item, image))

            def _one(job: tuple[int, dict[str, Any], str]) -> tuple[dict[str, Any] | None, str, str]:
                vid, parent, image = job
                try:
                    detail = _fetch_variation(client, vid)
                except Exception:
                    detail = None
                if not detail:
                    return None, "", ""
                vimg = ((detail.get("images") or [{}])[0] or {}).get("src") or image
                link = str(detail.get("permalink") or "")
                return _row_from_item(detail, parent=parent), link, vimg or ""

            done = 0
            with ThreadPoolExecutor(max_workers=8) as pool:
                futures = [pool.submit(_one, job) for job in jobs]
                for fut in as_completed(futures):
                    row, link, vimg = fut.result()
                    done += 1
                    if done % 50 == 0:
                        _write_state({"progress": f"variations {done}/{len(jobs)}"})
                    if not row:
                        continue
                    rows.append(row)
                    if link and vimg:
                        image_cache[link] = vimg

        if not rows:
            raise RuntimeError("Le site n’a renvoyé aucun produit")

        with sqlite3.connect(str(path)) as conn:
            for row in rows:
                _upsert(conn, row)
                seen.add(int(row["woo_id"]))
            if seen:
                placeholders = ",".join("?" for _ in seen)
                conn.execute(
                    f"UPDATE products SET status = 'trash', updated_at = ? WHERE woo_id NOT IN ({placeholders}) AND coalesce(status, 'publish') != 'trash'",
                    [datetime.utcnow().isoformat(sep=" ", timespec="seconds"), *seen],
                )
            conn.commit()
            count = conn.execute(
                "SELECT COUNT(*) FROM products WHERE coalesce(status, 'publish') != 'trash'"
            ).fetchone()[0]

        cache_path = ROOT_DIR / "data" / "catalog_image_cache.json"
        try:
            previous = {}
            if cache_path.exists():
                previous = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(previous, dict):
                previous.update(image_cache)
                cache_path.write_text(json.dumps(previous, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass

        state = _write_state(
            {
                "last_success_at": datetime.utcnow().isoformat() + "Z",
                "last_error": "",
                "products": int(count),
                "source": SITE,
            }
        )
        return {"ok": True, "message": f"{count} produits à jour", **sync_state(), **{"products": int(count)}}
    except Exception as exc:
        _write_state({"last_error": str(exc)})
        return {"ok": False, "message": str(exc), **sync_state()}
    finally:
        _running = False
        _lock.release()
