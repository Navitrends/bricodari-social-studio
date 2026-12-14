import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import api_router
from app.core.config import ROOT_DIR, get_settings, resolve_frontend_dir
from app.core.database import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    init_db()
    stop = asyncio.Event()
    from app.services.scheduler import run_scheduler

    task = asyncio.create_task(run_scheduler(stop))
    try:
        yield
    finally:
        stop.set()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


settings = get_settings()
_frontend = resolve_frontend_dir()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Studio de création & publication d'affiches sociales — Bricodari",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")
Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.upload_dir), name="uploads")


def _public_page(name: str) -> Path | None:
    candidates = []
    if _frontend is not None:
        candidates.append(_frontend / name)
    candidates.extend(
        [
            ROOT_DIR / "frontend" / "dist" / name,
            ROOT_DIR / "frontend" / "public" / name,
            ROOT_DIR / "frontend_dist" / name,
        ]
    )
    for path in candidates:
        if path.is_file():
            return path
    return None


@app.get("/conditions")
@app.get("/conditions.html")
def terms_page():
    path = _public_page("conditions.html")
    if path is None:
        return JSONResponse({"detail": "Not Found"}, status_code=404)
    return FileResponse(path, media_type="text/html; charset=utf-8")


@app.get("/api")
def api_root():
    return {
        "app": settings.app_name,
        "docs": "/docs",
        "health": "/api/health",
        "env": settings.app_env,
        "frontend": bool(_frontend),
    }


if _frontend is not None:
    assets = _frontend / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="frontend-assets")

    @app.get("/")
    def spa_index():
        return FileResponse(_frontend / "index.html")

    @app.exception_handler(404)
    async def spa_or_404(request: Request, _exc):
        path = request.url.path
        if path.startswith(("/api", "/uploads", "/docs", "/openapi", "/redoc", "/assets")):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        # Fichier statique du build (favicon, etc.)
        rel = path.lstrip("/")
        if rel:
            candidate = (_frontend / rel).resolve()
            try:
                candidate.relative_to(_frontend.resolve())
            except ValueError:
                return JSONResponse({"detail": "Not Found"}, status_code=404)
            if candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_frontend / "index.html")
else:

    @app.get("/")
    def root():
        return {
            "app": settings.app_name,
            "docs": "/docs",
            "health": "/api/health",
            "hint": "Build frontend (npm run build) pour servir l’UI ici",
        }
