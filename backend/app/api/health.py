from fastapi import APIRouter

from app.core.config import get_settings, resolve_frontend_dir

router = APIRouter()


@router.get("/health")
def health():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.app_name,
        "env": settings.app_env,
        "integrations": {
            "openai": bool(settings.openai_api_key),
            "claude": bool(settings.anthropic_api_key),
            "higgsfield": bool(settings.hf_api_key_id and settings.hf_api_key_secret),
            "meta": bool(settings.meta_page_access_token),
            "tiktok": bool(settings.tiktok_client_key),
            "pinterest_app": bool(settings.pinterest_app_id),
            "tumblr_app": bool(settings.tumblr_consumer_key),
            "reddit_app": bool(settings.reddit_client_id),
        },
        "frontend": bool(resolve_frontend_dir()),
    }
