"""Stockage local permanent des images (affiches générées, modèles de style).

Les liens Higgsfield sont temporaires : chaque image générée est copiée dans le
dossier `uploads/` et servie via `/uploads/...` (URL stable, à nous).
"""

from __future__ import annotations

import asyncio
import base64
import re
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings

_EXT_BY_TYPE = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
_TYPE_BY_EXT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}

# Hôtes permanents (inutile de les copier)
_PERMANENT_HOSTS = ("bricodari.tn",)


def upload_root() -> Path:
    root = Path(get_settings().upload_dir)
    root.mkdir(parents=True, exist_ok=True)
    return root


def is_local(url: str | None) -> bool:
    return bool(url) and str(url).startswith("/uploads/")


def local_path(url: str) -> Path | None:
    """Chemin disque d'une URL `/uploads/...` (protégé contre `..`)."""
    if not is_local(url):
        return None
    rel = str(url)[len("/uploads/") :].split("?", 1)[0]
    root = upload_root().resolve()
    path = (root / rel).resolve()
    try:
        path.relative_to(root)
    except ValueError:
        return None
    return path if path.is_file() else None


def content_type_of(path: Path) -> str:
    return _TYPE_BY_EXT.get(path.suffix.lower(), "image/jpeg")


def _sniff_ext(data: bytes, content_type: str = "") -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data[:3] == b"GIF":
        return ".gif"
    return _EXT_BY_TYPE.get((content_type or "").split(";")[0].strip().lower())


def save_bytes(data: bytes, folder: str = "posters", ext_hint: str = "") -> str:
    """Enregistre des octets d'image et renvoie l'URL `/uploads/<folder>/<fichier>`."""
    ext = _sniff_ext(data, ext_hint)
    if not ext:
        raise ValueError("Format d'image non reconnu")
    folder = re.sub(r"[^a-z0-9_-]", "", folder.lower()) or "posters"
    target_dir = upload_root() / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}{ext}"
    (target_dir / name).write_bytes(data)
    return f"/uploads/{folder}/{name}"


def save_video_bytes(data: bytes, folder: str = "videos") -> str:
    """Enregistre un MP4 et renvoie l'URL `/uploads/<folder>/<fichier>.mp4`."""
    if len(data) < 1000 or data[4:8] != b"ftyp":
        raise ValueError("Fichier vidéo MP4 non reconnu")
    folder = re.sub(r"[^a-z0-9_-]", "", folder.lower()) or "videos"
    target_dir = upload_root() / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.mp4"
    (target_dir / name).write_bytes(data)
    return f"/uploads/{folder}/{name}"


def decode_data_url(data_url: str) -> tuple[bytes, str]:
    raw = (data_url or "").strip()
    content_type = "image/jpeg"
    if raw.startswith("data:"):
        header, _sep, raw = raw.partition(",")
        content_type = header[5:].split(";")[0] or "image/jpeg"
    return base64.b64decode(raw, validate=False), content_type


def read_image(url: str) -> tuple[bytes, str] | None:
    """Lit une image locale `/uploads/...`."""
    path = local_path(url)
    if not path:
        return None
    return path.read_bytes(), content_type_of(path)


def needs_mirroring(url: str | None) -> bool:
    if not url or is_local(url) or not str(url).startswith("http"):
        return False
    host = (urlparse(str(url)).hostname or "").lower()
    return not any(host == h or host.endswith("." + h) for h in _PERMANENT_HOSTS)


async def download(url: str, client: httpx.AsyncClient | None = None) -> tuple[bytes, str] | None:
    try:
        if client is None:
            async with httpx.AsyncClient(timeout=60, follow_redirects=True) as c:
                resp = await c.get(url)
        else:
            resp = await client.get(url)
        if resp.status_code >= 400 or len(resp.content) < 500:
            return None
        return resp.content, resp.headers.get("content-type", "")
    except Exception:  # noqa: BLE001
        return None


async def mirror_image(url: str, folder: str = "posters", client: httpx.AsyncClient | None = None) -> str:
    """Copie une image distante en local. En cas d'échec, renvoie l'URL d'origine."""
    if not needs_mirroring(url):
        return url
    got = await download(url, client)
    if not got:
        return url
    data, ctype = got
    try:
        return save_bytes(data, folder, ctype)
    except ValueError:
        return url


async def mirror_many(urls: list[str], folder: str = "posters") -> list[str]:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        return list(await asyncio.gather(*[mirror_image(u, folder, client) for u in urls]))
