# Bricodari Social Studio

Affiches réseaux sociaux (création IA + workflow validation / calendrier / diffusion).

Hébergement **séparé** de `bricodari-price-intelligence`.

| Service | Port |
|---------|------|
| App (UI + API) | **8001** |
| Frontend Vite (dev seulement) | **5174** |
| Postgres (compose) | **5433** |

## Démarrage local (dev)

```bash
cd bricodari-social-studio
copy .env.example .env
# renseigner les clés IA dans .env

cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001

# autre terminal
cd frontend
npm install
npm run dev
```

- UI dev : http://127.0.0.1:5174  
- API : http://127.0.0.1:8001/docs  

## Hébergement (Docker — recommandé)

Une image sert **UI + API + uploads** sur le port **8001**.

```bash
cd bricodari-social-studio
copy .env.example .env
# SECRET_KEY + AUTH_ADMIN_PASSWORD + clés IA

docker compose up -d --build
```

Ouvrir : **http://HOST:8001**  
Health : http://HOST:8001/api/health  
Docs : http://HOST:8001/docs  

Volumes persistants : `uploads/`, `data/`, Postgres `social_pgdata`.

Sur le serveur : placer un reverse proxy HTTPS (Caddy / Nginx) vers `127.0.0.1:8001`.

## Build local sans Docker (UI servie par l’API)

```bash
cd frontend && npm install && npm run build
cd ../backend && uvicorn app.main:app --host 0.0.0.0 --port 8001
```

Puis ouvrir http://127.0.0.1:8001

## Clés `.env`

- `SECRET_KEY` — obligatoire en prod  
- `AUTH_ADMIN_PASSWORD` — compte bootstrap  
- `OPENAI_API_KEY` et/ou `ANTHROPIC_API_KEY`  
- `HF_API_KEY_ID` + `HF_API_KEY_SECRET` — Higgsfield  
- Meta / TikTok — publication réelle (plus tard)
