"""Administrator sign-in, session and self-service routes."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import AdminPrincipal, current_admin, require_admin
from app.models import AdminUser
from app.passwords import hash_password, normalize_email, spend_equal_time, validate_new_password, verify_password
from app.ratelimit import login_throttle
from app.sessions import clear_session_cookie, create_session, lifetime, revoke_all, revoke_session, set_session_cookie

router = APIRouter(prefix="/api/admin", tags=["admin auth"])
LOCK_THRESHOLD = 5
LOCK_MINUTES = 15
GENERIC_FAILURE = "Email or password is incorrect"


class AdminLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class AdminUserOut(BaseModel):
    id: str
    email: str
    display_name: str
    role: str
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


class AdminLoginOut(BaseModel):
    user: AdminUserOut
    csrf_token: str
    expires_at: datetime


class AdminSessionOut(BaseModel):
    authenticated: bool
    role: str
    user: AdminUserOut
    csrf_token: str


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=12, max_length=128)
    confirm_password: str = Field(min_length=12, max_length=128)


def user_out(user: AdminUser) -> AdminUserOut:
    return AdminUserOut(
        id=str(user.id), email=user.email, display_name=user.display_name, role=user.role,
        is_active=user.is_active, last_login_at=user.last_login_at, created_at=user.created_at,
    )


def _throttle_key(request: Request) -> str:
    return f"admin-login:{request.client.host if request.client else 'unknown'}"


@router.post("/login", response_model=AdminLoginOut)
def login(body: AdminLoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> AdminLoginOut:
    key = _throttle_key(request)
    if login_throttle.is_blocked(key):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")

    try:
        email = normalize_email(body.email)
    except ValueError:
        spend_equal_time(body.password)
        login_throttle.record_failure(key)
        raise HTTPException(status_code=401, detail=GENERIC_FAILURE)

    user = db.scalar(select(AdminUser).where(AdminUser.email == email))
    now = datetime.now(timezone.utc)
    if user is None:
        spend_equal_time(body.password)
        login_throttle.record_failure(key)
        raise HTTPException(status_code=401, detail=GENERIC_FAILURE)

    if user.locked_until and user.locked_until > now:
        raise HTTPException(status_code=423, detail="This account is temporarily locked. Try again later.")

    valid, needs_rehash = verify_password(user.password_hash, body.password)
    if not valid:
        user.failed_login_count += 1
        if user.failed_login_count >= LOCK_THRESHOLD:
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_login_count = 0
        db.commit()
        login_throttle.record_failure(key)
        raise HTTPException(status_code=401, detail=GENERIC_FAILURE)

    if not user.is_active:
        # Same message as a wrong password, so disabled accounts are not revealed.
        login_throttle.record_failure(key)
        raise HTTPException(status_code=401, detail=GENERIC_FAILURE)

    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now
    if needs_rehash:
        user.password_hash = hash_password(body.password)
    token, session = create_session(db, "admin", user.id, request)
    db.commit()

    login_throttle.reset(key)
    set_session_cookie(response, "admin", token)
    return AdminLoginOut(
        user=user_out(user),
        csrf_token=session.csrf_token,
        expires_at=session.expires_at,
    )


@router.get("/session", response_model=AdminSessionOut)
def session(request: Request, db: Session = Depends(get_db)) -> AdminSessionOut:
    principal = current_admin(request, db)
    if principal is None:
        raise HTTPException(status_code=401, detail="Admin login required")
    return AdminSessionOut(
        authenticated=True,
        role=principal.user.role,
        user=user_out(principal.user),
        csrf_token=principal.session.csrf_token,
    )


@router.post("/logout")
def logout(
    response: Response,
    principal: AdminPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    revoke_session(db, principal.session)
    db.commit()
    clear_session_cookie(response, "admin")
    return {"logged_out": True}


@router.post("/me/sessions/revoke-all")
def revoke_own_sessions(
    response: Response,
    principal: AdminPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    count = revoke_all(db, "admin", principal.user.id)
    db.commit()
    clear_session_cookie(response, "admin")
    return {"revoked": count}


@router.post("/me/password")
def change_own_password(
    body: PasswordChangeIn,
    principal: AdminPrincipal = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, int | bool]:
    user = principal.user
    valid, _ = verify_password(user.password_hash, body.current_password)
    if not valid:
        raise HTTPException(status_code=400, detail="Your current password is incorrect")
    if body.new_password != body.confirm_password:
        raise HTTPException(status_code=422, detail="The new passwords do not match")
    try:
        validate_new_password(body.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if body.new_password == body.current_password:
        raise HTTPException(status_code=422, detail="Choose a password different from the current one")

    user.password_hash = hash_password(body.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    other_sessions = revoke_all(db, "admin", user.id, except_id=principal.session.id)
    db.commit()
    return {"ok": True, "other_sessions_revoked": other_sessions}
