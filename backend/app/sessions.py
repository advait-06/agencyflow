"""
Server-side browser sessions.

The cookie carries a random token. The database stores only its SHA-256 hash, so a
database leak does not expose working sessions. Each session also has a CSRF token,
returned in JSON and required in the X-CSRF-Token header on state-changing requests.
Sessions can be revoked individually or all at once, and they end at expires_at.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import Request, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuthSession

COOKIE_NAMES = {"admin": "agencyflow_admin", "customer": "agencyflow_customer"}
SAME_SITE = {"admin": "strict", "customer": "lax"}
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _now() -> datetime:
    return datetime.now(timezone.utc)


def lifetime(subject_type: str) -> timedelta:
    settings = get_settings()
    if subject_type == "admin":
        return timedelta(hours=settings.admin_session_hours)
    return timedelta(days=settings.customer_session_days)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def create_session(db: Session, subject_type: str, subject_id: UUID, request: Request) -> tuple[str, AuthSession]:
    token = secrets.token_urlsafe(32)
    session = AuthSession(
        subject_type=subject_type,
        subject_id=subject_id,
        token_hash=hash_token(token),
        csrf_token=secrets.token_urlsafe(32),
        expires_at=_now() + lifetime(subject_type),
        ip_address=client_ip(request),
        user_agent=(request.headers.get("user-agent") or "")[:255] or None,
    )
    db.add(session)
    db.flush()
    return token, session


def find_session(db: Session, subject_type: str, token: str | None) -> AuthSession | None:
    if not token or len(token) > 200:
        return None
    return db.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == hash_token(token),
            AuthSession.subject_type == subject_type,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > _now(),
        )
    )


def revoke_session(db: Session, session: AuthSession) -> None:
    if session.revoked_at is None:
        session.revoked_at = _now()


def revoke_all(db: Session, subject_type: str, subject_id: UUID, except_id: UUID | None = None) -> int:
    stmt = (
        update(AuthSession)
        .where(
            AuthSession.subject_type == subject_type,
            AuthSession.subject_id == subject_id,
            AuthSession.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )
    if except_id is not None:
        stmt = stmt.where(AuthSession.id != except_id)
    return db.execute(stmt).rowcount or 0


def set_session_cookie(response: Response, subject_type: str, token: str) -> None:
    response.set_cookie(
        key=COOKIE_NAMES[subject_type],
        value=token,
        max_age=int(lifetime(subject_type).total_seconds()),
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite=SAME_SITE[subject_type],
        path="/",
    )


def clear_session_cookie(response: Response, subject_type: str) -> None:
    response.delete_cookie(
        key=COOKIE_NAMES[subject_type],
        path="/",
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite=SAME_SITE[subject_type],
    )
