"""Affiches Bricodari conçues par IA (Higgsfield Ads Studio).

Le style vient de la vraie charte Bricodari (compte Instagram @bricodari.tn) :
rouge + blanc, très gros prix, bandeau « OFFRE FLASH », pied de page fixe.
Les vraies publications servent d'images de référence de style.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from pathlib import Path
from typing import Any

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.services import storage

ADS_ENDPOINT = "higgsfield/ads-studio/v1.0"

ASPECT_BY_FORMAT = {
    "feed": "1:1",
    "story": "9:16",
    "reel": "9:16",
    "landscape": "16:9",
}

STYLE_REFS_DIR = Path(__file__).resolve().parents[1] / "assets" / "style_refs"

# --- Identité Bricodari (constante sur toutes les affiches) -----------------
BRAND_NAME = "STE Brico Bouhlel"
BRAND_SITE = "bricodari.tn"
BRAND_PHONES = "55 59 56 56  •  56 64 41 12"

# id de style -> fichiers de référence (vraies publications Bricodari)
STYLES: dict[str, dict[str, Any]] = {
    "prixchoc": {
        "label": "Prix choc",
        "refs": ["prix_choc_element.jpg", "fondital_fiche.jpg"],
        "direction": (
            "STYLE « PRIX CHOC » : fond blanc / gris très clair avec halo lumineux doux, produit "
            "grand et centré en bas, au-dessus un énorme prix en ROUGE vif avec « DT » et une "
            "petite étiquette rouge sous le prix ADAPTÉE au produit (« L'UNITÉ », « LE SET », « LE PACK », "
            "« LE MÈTRE »…) ; n'écris « L'ÉLÉMENT » que pour des éléments de radiateur ; sans certitude, "
            "écris « L'UNITÉ ». Titre « PRIX CHOC » en rouge "
            "gras au-dessus du prix, logo/marque du produit en haut si connue. "
            "Typographie sans-serif grasse, très lisible. Rouge + blanc + noir uniquement."
        ),
    },
    "flash": {
        "label": "Offre flash",
        "refs": ["offre_flash_pack.jpg", "prix_choc_element.jpg"],
        "direction": (
            "STYLE « OFFRE FLASH » : fond blanc, grand bandeau rouge incliné « OFFRE FLASH » avec "
            "éclairs en haut, sous-titre noir en majuscules (nom de l'offre), produits disposés "
            "proprement sur toute la largeur avec petits « ×N » rouges pour les quantités, liste à "
            "puces rouges en bas à gauche, énorme bloc prix rouge incliné à droite avec « DT » et "
            "« LE PACK » / « L'UNITÉ », puis grand bandeau rouge arrondi en pied avec les coordonnées. "
            "Rouge + blanc + noir uniquement."
        ),
    },
    "barre": {
        "label": "Promo prix barré",
        "refs": ["vasques_prix.jpg", "prix_choc_element.jpg"],
        "direction": (
            "STYLE « PROMO PRIX BARRÉ » : photos de produits en situation (ambiance salle de bain / "
            "bois / maison) en grandes zones, ancien prix BARRÉ puis nouveau prix en gros à côté de "
            "chaque produit (écriture élégante en italique blanc), dimensions ou caractéristiques "
            "clés en petit si connues, pied de page blanc propre avec site, téléphone et réseaux."
        ),
    },
}

# anciens identifiants (compatibilité)
LEGACY_STYLE = {
    "studio": "prixchoc",
    "promo": "prixchoc",
    "magasin": "barre",
    "pack": "flash",
}

_upload_cache: dict[str, tuple[str, float]] = {}
_CACHE_TTL = 30 * 60


def resolve_style(style: str, content_type: str = "product") -> str:
    key = (style or "").strip().lower()
    key = LEGACY_STYLE.get(key, key)
    if key not in STYLES:
        key = "flash" if (content_type or "").lower() == "pack" else "prixchoc"
    return key


def build_ad_prompt(
    *,
    product_name: str,
    offer_text: str = "",
    style: str = "prixchoc",
    tone: str = "promo",
    pack_items: str = "",
    content_type: str = "product",
    n_products: int = 0,
    n_style_refs: int = 0,
    instructions: str = "",
) -> str:
    style = resolve_style(style, content_type)
    spec = STYLES[style]
    name = (product_name or "Produit").strip()
    offer = (offer_text or "").strip()
    items = (pack_items or "").strip()
    is_pack = (content_type or "").lower() == "pack"

    parts = [
        "Crée une affiche publicitaire pour les réseaux sociaux au niveau d'un vrai graphiste, "
        f"pour {BRAND_NAME} (marque Bricodari — plomberie, chauffage, sanitaire, Tunisie).",
        f"Produit / offre : « {name} ».",
    ]

    if n_products:
        parts.append(
            f"IMAGES DE RÉFÉRENCE : les {n_products} première(s) image(s) sont les VRAIES photos des "
            "produits vendus : garde-les fidèles (forme, couleur, finition, quantité) et n'invente "
            "aucun autre produit."
        )
    if n_style_refs:
        parts.append(
            f"Les {n_style_refs} dernière(s) image(s) sont des publications existantes de Bricodari : "
            "reproduis leur identité graphique (couleurs, typographie, structure, pied de page) mais "
            "PAS leurs produits, ni leurs prix, ni leurs logos de marques (ne reprends un logo de marque que s'il appartient au produit demandé)."
        )

    if is_pack and items:
        parts.append("Contenu du pack à lister lisiblement :\n" + items)
    if offer:
        parts.append(f"Prix à afficher EXACTEMENT, en très gros : « {offer} ».")
    parts.append(spec["direction"])

    extra = (instructions or "").strip()
    if extra:
        parts.append(
            "CONSIGNE PRIORITAIRE DU CLIENT (à respecter en plus du style, sans changer l'identité "
            f"rouge/blanc ni le pied de page) : {extra[:1200]}"
        )

    parts.append(
        "TEXTES (français, orthographe parfaite, rien d'autre) : "
        f"« {name} »"
        + (f", « {offer} »" if offer else "")
        + f". Pied de page fixe : « {BRAND_NAME} » | « {BRAND_SITE} » | « {BRAND_PHONES} ». "
        "N'ajoute aucun autre texte, aucun faux logo."
    )
    parts.append(f"Ton : {tone or 'promo'}.")
    return "\n".join(parts)


async def _upload_style_ref(client: httpx.AsyncClient, auth: dict[str, str], filename: str) -> str:
    cached = _upload_cache.get(filename)
    if cached and time.time() - cached[1] < _CACHE_TTL:
        return cached[0]

    path = STYLE_REFS_DIR / filename
    if not path.exists():
        return ""
    settings = get_settings()
    resp = await client.post(
        f"{settings.hf_api_base}/files/generate-upload-url",
        headers=auth,
        json={"content_type": "image/jpeg"},
    )
    if resp.status_code >= 400:
        return ""
    data = resp.json()
    upload_url = data.get("upload_url")
    public_url = data.get("public_url")
    if not upload_url or not public_url:
        return ""
    # Ne jamais envoyer les clés Higgsfield vers le stockage présigné
    put = await client.put(
        upload_url,
        headers=data.get("upload_headers") or {"Content-Type": "image/jpeg"},
        content=path.read_bytes(),
    )
    if put.status_code >= 400:
        return ""
    _upload_cache[filename] = (public_url, time.time())
    return public_url


async def upload_reference(data: bytes, content_type: str = "image/jpeg") -> str:
    """Envoie une image fournie par le client (modèle de style) et renvoie une URL publique."""
    settings = get_settings()
    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        raise HTTPException(status_code=400, detail="Clés Higgsfield absentes — configurez-les dans Paramètres")
    if content_type not in {"image/jpeg", "image/png", "image/webp"}:
        content_type = "image/jpeg"
    auth = {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{settings.hf_api_base}/files/generate-upload-url",
            headers=auth,
            json={"content_type": content_type},
        )
        if resp.status_code >= 400:
            raise _hf_error(resp)
        info = resp.json()
        upload_url = info.get("upload_url")
        public_url = info.get("public_url")
        if not upload_url or not public_url:
            raise HTTPException(status_code=502, detail="Higgsfield n'a pas fourni d'URL d'envoi")
        put = await client.put(
            upload_url,
            headers=info.get("upload_headers") or {"Content-Type": content_type},
            content=data,
        )
        if put.status_code >= 400:
            raise HTTPException(status_code=502, detail="Envoi de l'image de style impossible")
    return public_url


_local_ref_cache: dict[str, tuple[str, float]] = {}


async def public_ref(url: str) -> str:
    """URL utilisable par Higgsfield : http(s) tel quel, `/uploads/...` envoyé puis renvoyé en lien public."""
    url = (url or "").strip()
    if url.startswith("http"):
        return url
    if not storage.is_local(url):
        return ""
    cached = _local_ref_cache.get(url)
    if cached and time.time() - cached[1] < _CACHE_TTL:
        return cached[0]
    got = storage.read_image(url)
    if not got:
        return ""
    data, ctype = got
    public = await upload_reference(data, ctype)
    _local_ref_cache[url] = (public, time.time())
    return public


def _hf_error(resp: httpx.Response) -> HTTPException:
    detail = ""
    try:
        detail = str(resp.json())[:200]
    except Exception:
        detail = resp.text[:200]
    blob = detail.lower()
    if resp.status_code == 402 or "credit" in blob or "balance" in blob:
        return HTTPException(
            status_code=402,
            detail="Crédits Higgsfield insuffisants — recharge sur open.higgsfield.ai/billing",
        )
    if resp.status_code in {401, 403}:
        return HTTPException(status_code=400, detail="Clés Higgsfield refusées — vérifie Paramètres")
    return HTTPException(status_code=502, detail=f"Erreur Higgsfield ({resp.status_code}) {detail}".strip())


async def generate_ad_posters(
    *,
    product_name: str,
    offer_text: str = "",
    style: str = "prixchoc",
    tone: str = "promo",
    pack_items: str = "",
    content_type: str = "product",
    product_images: list[str] | None = None,
    format: str = "feed",
    batch_size: int = 3,
    instructions: str = "",
) -> list[dict[str, str]]:
    settings = get_settings()
    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        raise HTTPException(status_code=400, detail="Clés Higgsfield absentes — configurez-les dans Paramètres")

    style = resolve_style(style, content_type)
    spec = STYLES[style]
    batch_size = max(1, min(4, int(batch_size or 3)))
    aspect = ASPECT_BY_FORMAT.get(format, "1:1")

    auth = {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }

    products = [u for u in (product_images or []) if isinstance(u, str) and u.startswith("http")]

    try:
        async with httpx.AsyncClient(timeout=240) as client:
            # Références de style = vraies publications Bricodari (max 10 images au total)
            style_urls: list[str] = []
            for name in spec["refs"]:
                url = await _upload_style_ref(client, auth, name)
                if url:
                    style_urls.append(url)
            products = products[: max(0, 10 - len(style_urls))]

            prompt = build_ad_prompt(
                product_name=product_name,
                offer_text=offer_text,
                style=style,
                tone=tone,
                pack_items=pack_items,
                content_type=content_type,
                n_products=len(products),
                n_style_refs=len(style_urls),
                instructions=instructions,
            )
            body: dict[str, Any] = {
                "prompt": prompt[:7800],
                "niche": "Plomberie, chauffage, sanitaire, quincaillerie",
                "language": "fr",
                "target_audience": "Particuliers et professionnels du bâtiment en Tunisie",
                "aspect_ratio": aspect,
                "batch_size": batch_size,
            }
            refs = products + style_urls
            if refs:
                body["image_urls"] = refs

            submit = await client.post(
                f"{settings.hf_api_base}/{ADS_ENDPOINT}",
                headers={**auth, "Idempotency-Key": str(uuid.uuid4())},
                json=body,
            )
            if submit.status_code >= 400:
                raise _hf_error(submit)

            handle = submit.json()
            status_url = (
                handle.get("status_url")
                or f"{settings.hf_api_base}/requests/{handle.get('request_id')}/status"
            )
            for _ in range(110):  # ~3 min
                resp = await client.get(status_url, headers=auth)
                if resp.status_code >= 400:
                    raise HTTPException(
                        status_code=502, detail=f"Erreur statut Higgsfield ({resp.status_code})"
                    )
                data = resp.json()
                state = data.get("status")
                if state == "completed":
                    out: list[dict[str, str]] = []
                    remote = [((img or {}).get("url") or "") for img in (data.get("images") or [])]
                    stable = await storage.mirror_many([u for u in remote if u])
                    stable_iter = iter(stable)
                    for i, orig in enumerate(remote):
                        url = next(stable_iter) if orig else ""
                        if url:
                            out.append(
                                {
                                    "url": url,
                                    "source": "higgsfield-ads",
                                    "style": f"{spec['label']} · proposition {i + 1}",
                                }
                            )
                    if not out:
                        raise HTTPException(status_code=502, detail="Higgsfield n'a renvoyé aucune affiche")
                    return out
                if state in {"failed", "nsfw", "canceled"}:
                    raise HTTPException(status_code=502, detail=f"Génération d'affiche échouée ({state})")
                await asyncio.sleep(2)
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Délai dépassé vers Higgsfield") from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Erreur Higgsfield: {exc}") from exc

    raise HTTPException(status_code=504, detail="Timeout génération d'affiche")


# ---------------------------------------------------------------------------
# Mode « Chat » : le client écrit une demande libre, l'IA génère les images
# ---------------------------------------------------------------------------

CHAT_STYLES = {"auto", "prixchoc", "flash", "barre"}


def build_chat_prompt(
    *,
    message: str,
    style: str = "auto",
    product_name: str = "",
    offer_text: str = "",
    has_product_photo: bool = False,
    editing: bool = False,
    n_style_refs: int = 0,
    n_custom_refs: int = 0,
    footer: bool = True,
    history: list[str] | None = None,
) -> str:
    message = (message or "").strip()
    parts = [
        "Tu es le graphiste de "
        f"{BRAND_NAME} (marque Bricodari — plomberie, chauffage, sanitaire, Tunisie). "
        "Crée une affiche / visuel pour les réseaux sociaux, niveau graphiste professionnel.",
    ]

    if editing:
        parts.append(
            "IMAGE 1 = l'affiche actuelle. Applique UNIQUEMENT la modification demandée par le client "
            "et garde tout le reste identique (produit, composition, couleurs, textes non concernés)."
        )
        if n_custom_refs:
            parts.append(
                f"Les {n_custom_refs} image(s) suivante(s) montrent le style que le client veut obtenir : "
                "inspire-toi de leur mise en page, couleurs et typographie pour la modification demandée."
            )
    elif n_custom_refs:
        if has_product_photo:
            parts.append(
                "La première image est la VRAIE photo du produit vendu : garde-la fidèle "
                "(forme, couleur, finition) et n'invente aucun autre produit."
            )
        parts.append(
            f"Les {n_custom_refs} dernière(s) image(s) sont le MODÈLE DE STYLE choisi par le client : "
            "reproduis fidèlement sa mise en page, sa composition, ses couleurs, ses formes, sa "
            "typographie et son ambiance. Reprends son style, PAS ses produits, ni ses prix, ni ses "
            "textes, ni ses logos. Utilise le produit et les textes demandés par le client à la place."
        )
    else:
        if has_product_photo:
            parts.append(
                "La première image est la VRAIE photo du produit vendu : garde-la fidèle "
                "(forme, couleur, finition) et n'invente aucun autre produit."
            )
        if n_style_refs:
            parts.append(
                f"Les {n_style_refs} dernière(s) image(s) sont des publications Bricodari existantes : "
                "reprends leur identité graphique (rouge, blanc, noir, typographie grasse, mise en page "
                "claire), mais PAS leurs produits, ni leurs prix, ni leurs logos de marques (ne reprends un logo de marque que s'il appartient au produit demandé)."
            )
        if style in STYLES:
            parts.append(STYLES[style]["direction"])
        else:
            parts.append(
                "Identité Bricodari : rouge vif + blanc + noir, typographie sans-serif grasse, très "
                "lisible, gros prix si un prix est demandé, rendu net et professionnel."
            )

    if product_name:
        parts.append(f"Produit concerné : « {product_name} ».")
    if offer_text:
        parts.append(f"Prix / offre à afficher EXACTEMENT : « {offer_text} ».")

    past = [h.strip() for h in (history or []) if h and h.strip()][-4:]
    if past:
        parts.append("Demandes précédentes du client (contexte) : " + " | ".join(past))

    parts.append(f"DEMANDE DU CLIENT : {message[:2000]}")
    parts.append(
        "Textes en français, orthographe parfaite. Écris exactement les textes et prix demandés, "
        "sans en inventer d'autres, sans faux logo."
    )
    # Kit de marque figé (Paramètres) — l'IA ne doit pas inventer logos / couleurs
    try:
        from app.core.database import SessionLocal
        from app.models.entities import BrandKit

        db = SessionLocal()
        try:
            kit = db.query(BrandKit).order_by(BrandKit.id.asc()).first()
        finally:
            db.close()
        if kit:
            parts.append(
                "KIT DE MARQUE OBLIGATOIRE (ne pas inventer) : "
                f"marque « {kit.brand_name} », couleurs {kit.primary_color} / {kit.secondary_color} / {kit.accent_color}. "
                f"Règles : {kit.rules}"
            )
            if footer and not editing and kit.footer_line:
                parts.append(f"Pied de page fixe exact : « {kit.footer_line} ».")
                footer = False
    except Exception:
        pass
    if footer and not editing:
        parts.append(
            f"Pied de page fixe : « {BRAND_NAME} » | « {BRAND_SITE} » | « {BRAND_PHONES} »."
        )
    return "\n".join(parts)


async def chat_poster(
    *,
    message: str,
    style: str = "auto",
    format: str = "feed",
    batch_size: int = 2,
    product_name: str = "",
    offer_text: str = "",
    product_image: str = "",
    base_image: str = "",
    style_refs: list[str] | None = None,
    footer: bool = True,
    history: list[str] | None = None,
) -> list[dict[str, str]]:
    settings = get_settings()
    if not settings.hf_api_key_id or not settings.hf_api_key_secret:
        raise HTTPException(status_code=400, detail="Clés Higgsfield absentes — configurez-les dans Paramètres")

    style = (style or "auto").strip().lower()
    style = LEGACY_STYLE.get(style, style)
    if style not in CHAT_STYLES:
        style = "auto"
    batch_size = max(1, min(4, int(batch_size or 2)))
    aspect = ASPECT_BY_FORMAT.get(format, "1:1")
    editing = bool(base_image and (base_image.startswith("http") or storage.is_local(base_image)))

    auth = {
        "Authorization": f"Key {settings.hf_api_key_id}:{settings.hf_api_key_secret}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=240) as client:
            refs: list[str] = []
            style_urls: list[str] = []
            product_public = ""
            custom: list[str] = []
            for u in (style_refs or [])[:3]:
                if isinstance(u, str):
                    pub = await public_ref(u)
                    if pub:
                        custom.append(pub)
            if editing:
                base_public = await public_ref(base_image)
                if not base_public:
                    raise HTTPException(status_code=400, detail="Affiche d'origine introuvable — régénérez-la")
                refs.append(base_public)
                refs.extend(custom)
            else:
                product_public = await public_ref(product_image) if product_image else ""
                if product_public:
                    refs.append(product_public)
                if custom:
                    # Modèle fourni par le client : il remplace les modèles Bricodari intégrés
                    refs.extend(custom)
                else:
                    ref_files = STYLES[style]["refs"] if style in STYLES else ["prix_choc_element.jpg", "offre_flash_pack.jpg"]
                    for name in ref_files:
                        url = await _upload_style_ref(client, auth, name)
                        if url:
                            style_urls.append(url)
                    refs.extend(style_urls)

            prompt = build_chat_prompt(
                message=message,
                style=style,
                product_name=product_name,
                offer_text=offer_text,
                has_product_photo=bool(product_public and not editing),
                editing=editing,
                n_style_refs=len(style_urls),
                n_custom_refs=len(custom),
                footer=footer,
                history=history,
            )
            body: dict[str, Any] = {
                "prompt": prompt[:7800],
                "niche": "Plomberie, chauffage, sanitaire, quincaillerie",
                "language": "fr",
                "target_audience": "Particuliers et professionnels du bâtiment en Tunisie",
                "aspect_ratio": aspect,
                "batch_size": batch_size,
            }
            if refs:
                body["image_urls"] = refs[:10]

            submit = await client.post(
                f"{settings.hf_api_base}/{ADS_ENDPOINT}",
                headers={**auth, "Idempotency-Key": str(uuid.uuid4())},
                json=body,
            )
            if submit.status_code >= 400:
                raise _hf_error(submit)

            handle = submit.json()
            status_url = (
                handle.get("status_url")
                or f"{settings.hf_api_base}/requests/{handle.get('request_id')}/status"
            )
            for _ in range(110):
                resp = await client.get(status_url, headers=auth)
                if resp.status_code >= 400:
                    raise HTTPException(
                        status_code=502, detail=f"Erreur statut Higgsfield ({resp.status_code})"
                    )
                data = resp.json()
                state = data.get("status")
                if state == "completed":
                    remote = [((img or {}).get("url") or "") for img in (data.get("images") or [])]
                    remote = [u for u in remote if u]
                    stable = await storage.mirror_many(remote)
                    out = [
                        {"url": url, "source": "higgsfield-ads", "style": "Chat"}
                        for url in stable
                        if url
                    ]
                    if not out:
                        raise HTTPException(status_code=502, detail="Higgsfield n'a renvoyé aucune image")
                    return out
                if state in {"failed", "nsfw", "canceled"}:
                    raise HTTPException(status_code=502, detail=f"Génération échouée ({state})")
                await asyncio.sleep(2)
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Délai dépassé vers Higgsfield") from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Erreur Higgsfield: {exc}") from exc

    raise HTTPException(status_code=504, detail="Timeout génération")

