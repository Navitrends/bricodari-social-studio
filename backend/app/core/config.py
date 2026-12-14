from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ROOT = Path(__file__).resolve().parents[2]  # …/backend or /app
_CANDIDATE_ROOT = _BACKEND_ROOT.parent
# Projet local (bricodari-social-studio) ou conteneur (/app avec app/ + frontend_dist/)
if (_CANDIDATE_ROOT / "frontend").is_dir() or (_CANDIDATE_ROOT / ".env.example").is_file():
    ROOT_DIR = _CANDIDATE_ROOT
else:
    ROOT_DIR = _BACKEND_ROOT


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Bricodari Social Studio"
    app_env: str = "development"
    secret_key: str = "dev-secret-social"
    database_url: str = f"sqlite:///{ROOT_DIR / 'bricodari_social.db'}"

    access_token_expire_minutes: int = 60 * 12
    auth_admin_email: str = "admin@bricodari.tn"
    auth_admin_password: str = "ChangeMe123!"
    auth_admin_name: str = "Administrateur"

    upload_dir: str = str(ROOT_DIR / "uploads")
    # Vide = auto (frontend/dist en local, ou FRONTEND_DIR en Docker)
    frontend_dir: str = ""

    # Catalogue produits (DB veille prix / WooCommerce) — chemin absolu ou relatif
    catalog_db_path: str = ""

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-5-5"

    openai_api_key: str = ""
    openai_text_model: str = "gpt-4o-mini"
    openai_image_model: str = "gpt-image-2.6-flare"

    hf_api_key_id: str = ""
    hf_api_key_secret: str = ""
    hf_model_endpoint: str = "higgsfield-ai/soul/v2/standard"
    hf_video_endpoint: str = "kling-video/v2.5-turbo/standard/image-to-video"
    hf_api_base: str = "https://api.higgsfield.ai"

    meta_app_id: str = ""
    meta_app_secret: str = ""
    meta_page_access_token: str = ""
    tiktok_client_key: str = ""
    tiktok_client_secret: str = ""
    tiktok_access_token: str = ""

    # URL publique du studio (OAuth). Ex. http://127.0.0.1:8001 ou https://studio.exemple.tn
    public_base_url: str = "http://127.0.0.1:8001"
    frontend_base_url: str = ""

    pinterest_app_id: str = ""
    pinterest_app_secret: str = ""
    tumblr_consumer_key: str = ""
    tumblr_consumer_secret: str = ""
    reddit_client_id: str = ""
    reddit_client_secret: str = ""
    quora_profile_url: str = ""


@lru_cache
def _base_settings() -> Settings:
    """Settings issus du .env uniquement (cache OK)."""
    return Settings()


def get_settings() -> Settings:
    """Toujours recharger les overrides runtime (clés API saisies dans Paramètres)."""
    base = _base_settings()
    from app.core.runtime_settings import load_runtime_overrides

    overrides = load_runtime_overrides()
    if not overrides:
        return base
    return base.model_copy(update=overrides)


def resolve_frontend_dir() -> Path | None:
    settings = get_settings()
    candidates = []
    if settings.frontend_dir:
        candidates.append(Path(settings.frontend_dir))
    candidates.append(ROOT_DIR / "frontend" / "dist")
    candidates.append(ROOT_DIR / "frontend_dist")
    for path in candidates:
        if (path / "index.html").is_file():
            return path
    return None
