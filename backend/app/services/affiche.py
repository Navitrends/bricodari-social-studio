"""Compose une affiche sociale à partir de la photo catalogue (pas un collage brut)."""

from __future__ import annotations

import io
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import HTTPException
from PIL import Image, ImageDraw, ImageFont

from app.core.config import get_settings

NAVY = (30, 30, 34)
NAVY_2 = (48, 48, 54)
ORANGE = (200, 16, 38)
ORANGE_SOFT = (232, 54, 70)
WHITE = (255, 255, 255)
INK = (15, 23, 42)
MUTED = (100, 116, 139)
LIGHT = (248, 250, 252)
WARM = (245, 236, 224)
WARM_DARK = (120, 90, 60)

SIZE_BY_FORMAT = {
    "feed": (1080, 1080),
    "story": (1080, 1920),
    "reel": (1080, 1920),
    "landscape": (1920, 1080),
}


def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _fit_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> str:
    raw = (text or "").strip()
    if not raw:
        return ""
    if draw.textlength(raw, font=font) <= max_width:
        return raw
    out = raw
    while len(out) > 3 and draw.textlength(out + "…", font=font) > max_width:
        out = out[:-1]
    return out + "…"


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int, max_lines: int = 3) -> list[str]:
    words = (text or "").strip().split()
    if not words:
        return []
    lines: list[str] = []
    cur = ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font) <= max_width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    if len(lines) == max_lines and len(words) > sum(len(l.split()) for l in lines):
        lines[-1] = _fit_text(draw, lines[-1], font, max_width)
    return lines


def _download_image(url: str) -> Image.Image:
    parsed = urlparse(url or "")
    if parsed.scheme not in {"http", "https"}:
        raise HTTPException(status_code=400, detail="URL image site invalide")
    try:
        with httpx.Client(timeout=25.0, follow_redirects=True) as client:
            resp = client.get(url, headers={"User-Agent": "BricodariSocialStudio/1.0"})
            if resp.status_code >= 400:
                raise HTTPException(status_code=502, detail="Impossible de télécharger la photo site")
            img = Image.open(io.BytesIO(resp.content))
            return img.convert("RGBA")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Photo site illisible: {exc}") from exc


def _contain(img: Image.Image, box_w: int, box_h: int) -> Image.Image:
    src = img.copy()
    src.thumbnail((box_w, box_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    x = (box_w - src.width) // 2
    y = (box_h - src.height) // 2
    canvas.paste(src, (x, y), src if src.mode == "RGBA" else None)
    return canvas


def _rounded_rect(draw: ImageDraw.ImageDraw, xy: tuple[int, int, int, int], radius: int, fill: tuple[int, ...]) -> None:
    draw.rounded_rectangle(xy, radius=radius, fill=fill)


def _compose_promo(size: tuple[int, int], product: Image.Image, title: str, offer: str) -> Image.Image:
    w, h = size
    canvas = Image.new("RGB", size, NAVY)
    draw = ImageDraw.Draw(canvas)

    # Soft accent blob
    draw.ellipse((-w * 0.2, -h * 0.15, w * 0.55, h * 0.45), fill=NAVY_2)
    draw.ellipse((w * 0.45, h * 0.55, w * 1.25, h * 1.2), fill=(20, 30, 55))

    pad = int(w * 0.07)
    card_top = int(h * 0.14)
    card_bottom = int(h * 0.68)
    _rounded_rect(draw, (pad, card_top, w - pad, card_bottom), radius=36, fill=WHITE)

    photo_box_w = w - pad * 2 - 80
    photo_box_h = card_bottom - card_top - 80
    fitted = _contain(product, photo_box_w, photo_box_h)
    px = (w - fitted.width) // 2
    py = card_top + (card_bottom - card_top - fitted.height) // 2
    canvas.paste(fitted, (px, py), fitted)

    brand_font = _font(max(28, w // 28), bold=True)
    title_font = _font(max(36, w // 18), bold=True)
    offer_font = _font(max(34, w // 20), bold=True)
    cta_font = _font(max(28, w // 26), bold=True)

    draw.text((pad, int(h * 0.05)), "BRICODARI", font=brand_font, fill=ORANGE_SOFT)

    if offer:
        badge = _fit_text(draw, offer.upper(), offer_font, w - pad * 2)
        bw = int(draw.textlength(badge, font=offer_font)) + 48
        bh = int(offer_font.size * 1.7)
        bx1, by1 = w - pad - bw, int(h * 0.045)
        _rounded_rect(draw, (bx1, by1, bx1 + bw, by1 + bh), radius=22, fill=ORANGE)
        draw.text((bx1 + 24, by1 + (bh - offer_font.size) // 2 - 2), badge, font=offer_font, fill=WHITE)

    y = card_bottom + int(h * 0.04)
    for line in _wrap_text(draw, title, title_font, w - pad * 2, max_lines=2):
        draw.text((pad, y), line, font=title_font, fill=WHITE)
        y += int(title_font.size * 1.2)

    cta_h = int(h * 0.08)
    cta_y = h - pad - cta_h
    _rounded_rect(draw, (pad, cta_y, w - pad, cta_y + cta_h), radius=28, fill=ORANGE)
    cta = "Voir l'offre"
    cw = draw.textlength(cta, font=cta_font)
    draw.text(((w - cw) / 2, cta_y + (cta_h - cta_font.size) / 2 - 2), cta, font=cta_font, fill=WHITE)
    return canvas


def _compose_studio(size: tuple[int, int], product: Image.Image, title: str, offer: str) -> Image.Image:
    w, h = size
    canvas = Image.new("RGB", size, LIGHT)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, w, int(h * 0.08)), fill=NAVY)

    brand_font = _font(max(26, w // 30), bold=True)
    draw.text((int(w * 0.06), int(h * 0.022)), "BRICODARI", font=brand_font, fill=WHITE)

    pad = int(w * 0.1)
    box_h = int(h * 0.62)
    fitted = _contain(product, w - pad * 2, box_h)
    canvas.paste(fitted, ((w - fitted.width) // 2, int(h * 0.14)), fitted)

    title_font = _font(max(34, w // 20), bold=True)
    offer_font = _font(max(30, w // 22), bold=True)
    y = int(h * 0.8)
    for line in _wrap_text(draw, title, title_font, w - pad * 2, 2):
        tw = draw.textlength(line, font=title_font)
        draw.text(((w - tw) / 2, y), line, font=title_font, fill=INK)
        y += int(title_font.size * 1.15)
    if offer:
        ow = draw.textlength(offer, font=offer_font)
        draw.text(((w - ow) / 2, y + 8), offer, font=offer_font, fill=ORANGE)
    return canvas


def _compose_magasin(size: tuple[int, int], product: Image.Image, title: str, offer: str) -> Image.Image:
    w, h = size
    canvas = Image.new("RGB", size, WARM)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, int(h * 0.72), w, h), fill=NAVY)

    pad = int(w * 0.08)
    frame = (pad, int(h * 0.1), w - pad, int(h * 0.66))
    _rounded_rect(draw, frame, radius=28, fill=WHITE)
    fitted = _contain(product, frame[2] - frame[0] - 60, frame[3] - frame[1] - 60)
    canvas.paste(
        fitted,
        (
            (frame[0] + frame[2] - fitted.width) // 2,
            (frame[1] + frame[3] - fitted.height) // 2,
        ),
        fitted,
    )

    title_font = _font(max(34, w // 20), bold=True)
    offer_font = _font(max(30, w // 22), bold=True)
    brand_font = _font(max(24, w // 32), bold=True)
    y = int(h * 0.76)
    for line in _wrap_text(draw, title, title_font, w - pad * 2, 2):
        draw.text((pad, y), line, font=title_font, fill=WHITE)
        y += int(title_font.size * 1.15)
    if offer:
        draw.text((pad, y + 6), offer, font=offer_font, fill=ORANGE_SOFT)
    draw.text((pad, h - pad - brand_font.size), "BRICODARI", font=brand_font, fill=ORANGE_SOFT)
    return canvas


def _compose_pack(size: tuple[int, int], product: Image.Image, title: str, offer: str) -> Image.Image:
    # Même base promo, badge PACK
    img = _compose_promo(size, product, title or "Pack Bricodari", offer)
    draw = ImageDraw.Draw(img)
    font = _font(max(26, size[0] // 30), bold=True)
    label = "PACK"
    pad = int(size[0] * 0.07)
    bw = int(draw.textlength(label, font=font)) + 36
    bh = int(font.size * 1.6)
    _rounded_rect(draw, (pad, int(size[1] * 0.045), pad + bw, int(size[1] * 0.045) + bh), radius=18, fill=WHITE)
    draw.text((pad + 18, int(size[1] * 0.045) + 8), label, font=font, fill=NAVY)
    return img


def compose_affiche(
    *,
    image_url: str,
    product_name: str = "",
    offer_text: str = "",
    visual_style: str = "promo",
    format: str = "feed",
) -> dict[str, Any]:
    size = SIZE_BY_FORMAT.get((format or "feed").lower(), SIZE_BY_FORMAT["feed"])
    product = _download_image(image_url)
    title = (product_name or "Produit Bricodari").strip()
    offer = (offer_text or "").strip()
    style = (visual_style or "promo").strip().lower()

    if style == "studio":
        out = _compose_studio(size, product, title, offer)
    elif style == "magasin":
        out = _compose_magasin(size, product, title, offer)
    elif style == "pack":
        out = _compose_pack(size, product, title, offer)
    else:
        out = _compose_promo(size, product, title, offer)

    settings = get_settings()
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    name = f"affiche_{uuid.uuid4().hex[:12]}.jpg"
    path = upload_dir / name
    out.convert("RGB").save(path, format="JPEG", quality=92, optimize=True)

    style_labels = {
        "studio": "Affiche studio",
        "magasin": "Affiche magasin",
        "promo": "Affiche promo",
        "pack": "Affiche pack",
    }
    return {
        "url": f"/uploads/{name}",
        "source": "affiche",
        "style": style_labels.get(style, "Affiche"),
    }

