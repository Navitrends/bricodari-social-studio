from fastapi import APIRouter

from app.api import accounts, auth, catalog, generate, health, posts, settings as settings_api, studio_extras, templates

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(posts.router, prefix="/posts", tags=["posts"])
api_router.include_router(generate.router, prefix="/generate", tags=["generate"])
api_router.include_router(settings_api.router, prefix="/settings", tags=["settings"])
api_router.include_router(catalog.router, prefix="/catalog", tags=["catalog"])
api_router.include_router(templates.router, prefix="/templates", tags=["templates"])
api_router.include_router(studio_extras.router, tags=["studio"])
api_router.include_router(accounts.router, prefix="/accounts", tags=["accounts"])
