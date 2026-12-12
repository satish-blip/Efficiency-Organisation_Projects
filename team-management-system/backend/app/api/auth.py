"""Authentication: local username/password and Microsoft Entra ID (OpenID Connect, auth-code + PKCE)."""
from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import Principal, get_principal
from app.core.security import (
    create_access_token,
    hash_password,
    validate_password_strength,
    verify_password,
)
from app.db import get_db
from app.models import Employee, Role, User
from app.schemas import LoginIn, PasswordChange, UserOut
from app.services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session(response: Response, user: User) -> str:
    s = get_settings()
    token = create_access_token(user.id, user.role.value)
    response.set_cookie(s.cookie_name, token, httponly=True, secure=s.cookie_secure, samesite="lax",
                        max_age=s.access_token_minutes * 60, path="/")
    return token


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    user = db.scalar(select(User).where(func.lower(User.username) == body.username.strip().lower()))
    now = datetime.now(UTC)
    if user and user.locked_until and user.locked_until > now:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Try again later.")
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        if user:
            user.failed_logins += 1
            if user.failed_logins >= s.login_max_attempts:
                user.locked_until = now + timedelta(minutes=s.login_lockout_minutes)
                user.failed_logins = 0
            audit.log(db, Principal(user=user, role=user.role, employee_id=None,
                                    ip=request.client.host if request.client else None),
                      "login_failed", "user", user.id, f"Failed login for {user.username}")
            db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid username or password")
    user.failed_logins = 0
    user.locked_until = None
    user.last_login_at = now
    token = _set_session(response, user)
    audit.log(db, Principal(user=user, role=user.role, employee_id=user.employee_id,
                            ip=request.client.host if request.client else None), "login", "user", user.id,
              f"{user.username} signed in")
    db.commit()
    return {"user": UserOut.model_validate(user), "access_token": token, "token_type": "bearer"}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(get_settings().cookie_name, path="/")
    return {"ok": True}


@router.get("/me")
def me(p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    emp = db.get(Employee, p.employee_id) if p.employee_id else None
    return {"user": UserOut.model_validate(p.user),
            "employee": {"id": emp.id, "name": emp.name, "job_title": emp.job_title} if emp else None,
            "scope_size": None if p.scope is None else len(p.scope),
            "microsoft_enabled": bool(get_settings().ms_client_id)}


@router.post("/password")
def change_password(body: PasswordChange, p: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, p.user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    if err := validate_password_strength(body.new_password):
        raise HTTPException(400, err)
    p.user.password_hash = hash_password(body.new_password)
    audit.log(db, p, "password_change", "user", p.user.id, "Password changed")
    db.commit()
    return {"ok": True}


@router.get("/config")
def auth_config():
    return {"microsoft_enabled": bool(get_settings().ms_client_id)}


# --------------------------------------------------------------------------- Microsoft Entra ID
def _ms_base() -> str:
    return f"https://login.microsoftonline.com/{get_settings().ms_tenant_id}"


@router.get("/microsoft/login")
def microsoft_login():
    s = get_settings()
    if not (s.ms_client_id and s.ms_tenant_id):
        raise HTTPException(404, "Microsoft login is not configured")
    state, nonce, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    params = {"client_id": s.ms_client_id, "response_type": "code", "redirect_uri": s.ms_redirect_uri,
              "response_mode": "query", "scope": "openid profile email", "state": state, "nonce": nonce,
              "code_challenge": challenge, "code_challenge_method": "S256"}
    resp = RedirectResponse(f"{_ms_base()}/oauth2/v2.0/authorize?{urlencode(params)}")
    flow = jwt.encode({"state": state, "nonce": nonce, "verifier": verifier,
                       "exp": datetime.now(UTC) + timedelta(minutes=10)}, s.secret_key, algorithm="HS256")
    resp.set_cookie("tms_oidc", flow, httponly=True, secure=s.cookie_secure, samesite="lax", max_age=600, path="/")
    return resp


@router.get("/microsoft/callback")
def microsoft_callback(request: Request, code: str, state: str, db: Session = Depends(get_db)):
    s = get_settings()
    try:
        flow = jwt.decode(request.cookies.get("tms_oidc", ""), s.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(400, "Sign-in session expired, please try again")
    if not secrets.compare_digest(flow["state"], state):
        raise HTTPException(400, "Invalid sign-in state")
    token_resp = httpx.post(f"{_ms_base()}/oauth2/v2.0/token", timeout=15, data={
        "client_id": s.ms_client_id, "client_secret": s.ms_client_secret, "grant_type": "authorization_code",
        "code": code, "redirect_uri": s.ms_redirect_uri, "code_verifier": flow["verifier"]})
    if token_resp.status_code != 200:
        raise HTTPException(400, "Microsoft sign-in failed")
    id_token = token_resp.json().get("id_token")
    jwks = jwt.PyJWKClient(f"{_ms_base()}/discovery/v2.0/keys")
    try:
        claims = jwt.decode(id_token, jwks.get_signing_key_from_jwt(id_token).key, algorithms=["RS256"],
                            audience=s.ms_client_id, issuer=f"{_ms_base()}/v2.0")
    except jwt.PyJWTError:
        raise HTTPException(400, "Invalid Microsoft identity token")
    if claims.get("nonce") != flow["nonce"]:
        raise HTTPException(400, "Invalid sign-in nonce")

    oid = claims["oid"]
    upn = (claims.get("preferred_username") or claims.get("email") or "").lower()
    user = db.scalar(select(User).where(User.microsoft_oid == oid))
    if not user and upn:
        # Link a pre-provisioned account whose username is the Microsoft sign-in name.
        user = db.scalar(select(User).where(func.lower(User.username) == upn, User.microsoft_oid.is_(None)))
        if user:
            user.microsoft_oid = oid
    if not user and s.ms_auto_provision:
        user = User(username=upn or oid, display_name=claims.get("name"), role=Role.employee, microsoft_oid=oid)
        db.add(user)
        db.flush()
    if not user or not user.is_active:
        raise HTTPException(403, "Your Microsoft account is not enabled for this system. Ask an administrator.")
    user.last_login_at = datetime.now(UTC)
    resp = RedirectResponse(s.frontend_url + "/")
    _set_session(resp, user)
    resp.delete_cookie("tms_oidc", path="/")
    audit.log(db, Principal(user=user, role=user.role, employee_id=user.employee_id,
                            ip=request.client.host if request.client else None),
              "login", "user", user.id, f"{user.username} signed in with Microsoft")
    db.commit()
    return resp
