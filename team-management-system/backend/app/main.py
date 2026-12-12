"""FastAPI application entry point."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select, text

from app.api import admin, assistant, auth, dashboards, data, directory, feedback, projects, search, tasks, users
from app.config import get_settings
from app.core.security import hash_password
from app.db import SessionLocal
from app.models import Role, User

log = logging.getLogger("tms")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def bootstrap_admin() -> None:
    s = get_settings()
    if not s.bootstrap_admin_password:
        return
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(User).where(User.role == Role.admin)):
            return
        db.add(User(username=s.bootstrap_admin_username, display_name="Administrator", role=Role.admin,
                    password_hash=hash_password(s.bootstrap_admin_password)))
        db.commit()
        log.info("Created bootstrap admin user '%s'", s.bootstrap_admin_username)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    if s.environment == "production" and s.secret_key.startswith("change-me"):
        raise RuntimeError("Set TMS_SECRET_KEY to a long random value in production")
    bootstrap_admin()
    scheduler = None
    if s.backup_enabled:
        from apscheduler.schedulers.background import BackgroundScheduler

        from app.services.backup import run_scheduled
        scheduler = BackgroundScheduler(daemon=True)
        scheduler.add_job(run_scheduled, "cron", hour=s.backup_hour, minute=0, args=[SessionLocal],
                          id="backups", coalesce=True, misfire_grace_time=6 * 3600)
        scheduler.start()
    yield
    if scheduler:
        scheduler.shutdown(wait=False)


app = FastAPI(title="Team Management System API", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    if request.url.path.startswith("/api/") and "cache-control" not in resp.headers:
        resp.headers["Cache-Control"] = "no-store"
    return resp


for r in (auth.router, users.router, directory.router, projects.router, tasks.router, feedback.router,
          dashboards.router, search.router, admin.router, data.router, assistant.router):
    app.include_router(r, prefix="/api")


@app.get("/api/health", tags=["system"])
def health():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ok"}
