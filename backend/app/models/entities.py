from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(255), default="")
    hashed_password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(32), default="editor")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    posts: Mapped[list["SocialPost"]] = relationship(
        back_populates="author",
        foreign_keys="SocialPost.author_id",
    )


class SocialPost(Base):
    __tablename__ = "social_posts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(255), default="")
    product_name: Mapped[str] = mapped_column(String(255), default="")
    offer_text: Mapped[str] = mapped_column(String(255), default="")
    tone: Mapped[str] = mapped_column(String(64), default="promo")
    # Un ou plusieurs réseaux, séparés par des virgules : "instagram,facebook"
    network: Mapped[str] = mapped_column(String(128), default="instagram")
    # Format créatif de l'affiche (ratio) : feed | story | reel | landscape
    format: Mapped[str] = mapped_column(String(32), default="feed")
    # Emplacements de publication par réseau (JSON) ex. {"instagram":["feed","story"],"facebook":["feed"]}
    placements: Mapped[str] = mapped_column(Text, default="{}")
    # draft | in_review | approved | scheduled | published | rejected
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)

    caption: Mapped[str] = mapped_column(Text, default="")
    hashtags: Mapped[str] = mapped_column(Text, default="")
    # Contenu long pour Tumblr / Reddit / Quora
    blog_title: Mapped[str] = mapped_column(String(300), default="")
    blog_body: Mapped[str] = mapped_column(Text, default="")
    blog_tags: Mapped[str] = mapped_column(Text, default="")
    blog_community: Mapped[str] = mapped_column(String(255), default="")
    site_url: Mapped[str] = mapped_column(String(1024), default="")
    include_quora: Mapped[bool] = mapped_column(Boolean, default=False)
    image_prompt: Mapped[str] = mapped_column(Text, default="")
    image_url: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    # Album / carrousel : JSON liste d'URLs, image_url = couverture
    image_urls: Mapped[str] = mapped_column(Text, default="[]")

    # Vidéo animée depuis l'affiche (Reel / TikTok) — "" | processing | completed | failed
    video_url: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    video_status: Mapped[str] = mapped_column(String(32), default="")
    video_request_id: Mapped[str] = mapped_column(String(128), default="")
    video_prompt: Mapped[str] = mapped_column(Text, default="")
    video_error: Mapped[str] = mapped_column(Text, default="")

    review_note: Mapped[str] = mapped_column(Text, default="")
    rejection_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Contrôle IA du prix / des textes de l'affiche (JSON)
    quality_check: Mapped[str] = mapped_column(Text, default="")

    # Mentions légales / promo structurées
    offer_ends_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    price_ttc: Mapped[bool] = mapped_column(Boolean, default=True)
    stock_note: Mapped[str] = mapped_column(String(255), default="")
    legal_mentions: Mapped[str] = mapped_column(Text, default="")

    submitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    approved_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    scheduled_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    author_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    author: Mapped[Optional[User]] = relationship(
        back_populates="posts",
        foreign_keys=[author_id],
    )
    events: Mapped[list["PostEvent"]] = relationship(
        back_populates="post",
        cascade="all, delete-orphan",
    )
    deliveries: Mapped[list["DeliveryTarget"]] = relationship(
        back_populates="post",
        cascade="all, delete-orphan",
    )
    comments: Mapped[list["PostComment"]] = relationship(
        back_populates="post",
        cascade="all, delete-orphan",
        order_by="PostComment.created_at",
    )


class PostEvent(Base):
    """Journal d'activité du workflow (audit trail)."""

    __tablename__ = "post_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("social_posts.id"), index=True)
    actor_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(64))
    from_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    to_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    post: Mapped[SocialPost] = relationship(back_populates="events")


class StyleTemplate(Base):
    """Bibliothèque « Mes modèles » : images de style réutilisables (affiches validées, inspirations)."""

    __tablename__ = "style_templates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160), default="")
    image_url: Mapped[str] = mapped_column(String(1024))  # /uploads/templates/...
    note: Mapped[str] = mapped_column(Text, default="")
    created_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class DeliveryTarget(Base):
    """Statut de diffusion par réseau + emplacement (file / publié / échec)."""

    __tablename__ = "delivery_targets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("social_posts.id"), index=True)
    network: Mapped[str] = mapped_column(String(32), index=True)  # instagram|facebook|tiktok
    placement: Mapped[str] = mapped_column(String(32), default="feed")  # feed|story|reel|video
    # queued | publishing | published | failed | cancelled
    status: Mapped[str] = mapped_column(String(32), default="queued", index=True)
    scheduled_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, index=True)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str] = mapped_column(Text, default="")
    external_id: Mapped[str] = mapped_column(String(255), default="")
    external_url: Mapped[str] = mapped_column(String(1024), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    post: Mapped[SocialPost] = relationship(back_populates="deliveries")


class PostComment(Base):
    """Commentaires internes (thread) — pas visibles sur les réseaux."""

    __tablename__ = "post_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("social_posts.id"), index=True)
    author_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)
    body: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    post: Mapped[SocialPost] = relationship(back_populates="comments")


class BrandKit(Base):
    """Kit de marque figé (1 ligne active) — injecté dans les prompts IA."""

    __tablename__ = "brand_kit"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    brand_name: Mapped[str] = mapped_column(String(120), default="Bricodari")
    tagline: Mapped[str] = mapped_column(String(255), default="")
    primary_color: Mapped[str] = mapped_column(String(32), default="#d4480b")
    secondary_color: Mapped[str] = mapped_column(String(32), default="#111111")
    accent_color: Mapped[str] = mapped_column(String(32), default="#ffffff")
    font_display: Mapped[str] = mapped_column(String(120), default="")
    font_body: Mapped[str] = mapped_column(String(120), default="")
    logo_url: Mapped[str] = mapped_column(String(1024), default="")
    logo_mark_url: Mapped[str] = mapped_column(String(1024), default="")
    footer_line: Mapped[str] = mapped_column(
        Text,
        default="STE Brico Bouhlel · bricodari.tn · 55 59 56 56 · 56 64 41 12",
    )
    rules: Mapped[str] = mapped_column(
        Text,
        default="Ne jamais inventer de logo. Rouge Bricodari + blanc + noir. Pied de page obligatoire si demandé.",
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    updated_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)