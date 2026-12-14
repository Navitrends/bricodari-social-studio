import base64
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.deps import get_current_user, require_editor
from app.models.entities import User
from app.services import ads_studio, affiche, blog_copy, claude, higgsfield, openai_svc, vision_check
from app.models.entities import SocialPost

router = APIRouter()


class BriefIn(BaseModel):
    product_name: str = ""
    offer_text: str = ""
    tone: str = "promo"
    network: str = "instagram"
    networks: list[str] | None = None
    format: str = "feed"
    content_type: str = "product"  # product | pack
    pack_items: str = ""


class ImageIn(BaseModel):
    prompt: str = Field(min_length=3)
    format: str = "feed"
    batch_size: int = 4
    content_type: str = "product"
    visual_style: str = "studio"  # studio | magasin | promo | pack


class AfficheIn(BaseModel):
    image_url: str = ""
    image_urls: list[str] = Field(default_factory=list)
    product_name: str = ""
    offer_text: str = ""
    visual_style: str = "promo"
    format: str = "feed"
    content_type: str = "product"
    tone: str = "promo"
    pack_items: str = ""
    batch_size: int = 3
    instructions: str = ""


class BlogIn(BaseModel):
    product_name: str = ""
    title: str = ""
    offer_text: str = ""
    caption: str = ""
    site_url: str = ""


@router.post("/copy")
async def generate_copy(
    payload: BriefIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    settings = get_settings()
    brief = payload.model_dump()
    # Priorité Claude si configuré, sinon ChatGPT, sinon démo
    if settings.anthropic_api_key:
        return await claude.generate_copy(brief)
    if settings.openai_api_key:
        return await openai_svc.generate_copy(brief)
    return await claude.generate_copy(brief)


@router.post("/blog")
async def generate_blog_draft(
    payload: BlogIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    """Rédige le texte long avant que la publication existe."""
    row = SocialPost(
        product_name=payload.product_name or "",
        title=payload.title or payload.product_name or "",
        offer_text=payload.offer_text or "",
        caption=payload.caption or "",
        site_url=(payload.site_url or "").strip() or blog_copy.DEFAULT_SITE,
        blog_community="",
    )
    data, source = await blog_copy.generate_blog_copy(row)
    return {"source": source, **data}


@router.post("/image")
async def generate_image(
    payload: ImageIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    settings = get_settings()
    # Priorité Higgsfield (crédits API) si configuré, sinon OpenAI, sinon démo
    kwargs = {
        "format": payload.format,
        "batch_size": payload.batch_size,
        "content_type": payload.content_type or "product",
        "visual_style": payload.visual_style or "studio",
    }
    if settings.hf_api_key_id and settings.hf_api_key_secret:
        return await higgsfield.generate_images(payload.prompt, **kwargs)
    if settings.openai_api_key:
        return await openai_svc.generate_images(
            payload.prompt,
            format=payload.format,
            batch_size=payload.batch_size,
        )
    return await higgsfield.generate_images(payload.prompt, **kwargs)


class ChatIn(BaseModel):
    message: str = Field(min_length=2)
    style: str = "auto"  # auto | prixchoc | flash | barre
    format: str = "feed"
    batch_size: int = 2
    product_name: str = ""
    offer_text: str = ""
    product_image: str = ""
    base_image: str = ""  # affiche à modifier
    style_refs: list[str] = Field(default_factory=list)  # images de style fournies par le client
    footer: bool = True
    history: list[str] = Field(default_factory=list)


class CheckIn(BaseModel):
    image_url: str = Field(min_length=4)
    request: str = ""
    product_name: str = ""
    offer_text: str = ""


@router.post("/check")
async def check_image(
    payload: CheckIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    """Contrôle IA : lit le prix et les textes de l'affiche et les compare à la demande."""
    return await vision_check.check_poster(
        payload.image_url,
        request=payload.request,
        product_name=payload.product_name,
        offer_text=payload.offer_text,
    )


class StyleRefIn(BaseModel):
    data_url: str = Field(min_length=32)


@router.post("/style-ref")
async def upload_style_ref(
    payload: StyleRefIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, str]:
    """Envoie une image « modèle de style » (capture, affiche) et renvoie son URL publique."""
    raw = payload.data_url.strip()
    content_type = "image/jpeg"
    if raw.startswith("data:"):
        header, _sep, raw = raw.partition(",")
        content_type = header[5:].split(";")[0] or "image/jpeg"
    try:
        data = base64.b64decode(raw, validate=False)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Image illisible") from exc
    if len(data) < 500:
        raise HTTPException(status_code=400, detail="Image vide ou trop petite")
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image trop lourde (8 Mo max)")
    url = await ads_studio.upload_reference(data, content_type)
    return {"url": url}


@router.post("/chat")
async def generate_chat(
    payload: ChatIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    """Mode conversation : demande libre → images (ou modification d'une affiche existante)."""
    images = await ads_studio.chat_poster(
        message=payload.message,
        style=payload.style,
        format=payload.format,
        batch_size=payload.batch_size,
        product_name=payload.product_name,
        offer_text=payload.offer_text,
        product_image=payload.product_image,
        base_image=payload.base_image,
        style_refs=payload.style_refs,
        footer=payload.footer,
        history=payload.history,
    )
    editing = bool(payload.base_image)
    n = len(images)
    reply = (
        f"Voici {n} version{'s' if n > 1 else ''} modifiée{'s' if n > 1 else ''}."
        if editing
        else f"Voici {n} proposition{'s' if n > 1 else ''}."
    )
    return {"reply": reply, "images": images}


@router.post("/affiche")
async def generate_affiche(
    payload: AfficheIn,
    _: Annotated[User, Depends(require_editor)],
) -> dict[str, Any]:
    """Affiches IA au style Bricodari (rouge/blanc, vraies publications en référence)."""
    settings = get_settings()
    refs = [u for u in ([payload.image_url] + list(payload.image_urls or [])) if u]
    style = ads_studio.resolve_style(payload.visual_style, payload.content_type)

    if settings.hf_api_key_id and settings.hf_api_key_secret:
        try:
            images = await ads_studio.generate_ad_posters(
                product_name=payload.product_name,
                offer_text=payload.offer_text,
                style=style,
                tone=payload.tone,
                pack_items=payload.pack_items,
                content_type=payload.content_type,
                product_images=refs,
                format=payload.format or "feed",
                batch_size=payload.batch_size,
                instructions=payload.instructions,
            )
            return {
                "mode": "ads-studio",
                "status": "completed",
                "images": images,
                "message": "Affiches conçues par IA au style Bricodari",
            }
        except HTTPException as exc:
            if exc.status_code in (400, 402):
                raise
            fallback_error = str(exc.detail)
        except Exception as exc:  # noqa: BLE001
            fallback_error = str(exc)[:160]
    else:
        fallback_error = "Clés Higgsfield absentes"

    if not refs:
        raise HTTPException(status_code=502, detail=f"Affiche IA indisponible : {fallback_error}")
    image = affiche.compose_affiche(
        image_url=refs[0],
        product_name=payload.product_name,
        offer_text=payload.offer_text,
        visual_style=style,
        format=payload.format or "feed",
    )
    return {
        "mode": "template-fallback",
        "status": "completed",
        "images": [image],
        "message": f"IA indisponible ({fallback_error}) — gabarit de secours utilisé",
    }
