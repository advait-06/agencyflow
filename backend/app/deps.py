"""
Authentication and authorisation dependencies.

Every administrator and customer route depends on one of these. The check happens on the
server, so hiding a button in the browser is never the only protection.
"""

import hmac
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import AdminUser, AuthSession, Customer, CustomerAccount
from app.sessions import COOKIE_NAMES, SAFE_METHODS, find_session


@dataclass(frozen=True)
class AdminPrincipal:
    user: AdminUser
    session: AuthSession


@dataclass(frozen=True)
class CustomerPrincipal:
    account: CustomerAccount
    customer: Customer
    session: AuthSession


def _csrf_failed() -> HTTPException:
    return HTTPException(status_code=403, detail="Security check failed. Refresh the page and try again.")


def _enforce_csrf(request: Request, session: AuthSession) -> None:
    if request.method in SAFE_METHODS:
        return
    provided = request.headers.get("x-csrf-token", "")
    if not provided or not hmac.compare_digest(provided, session.csrf_token):
        raise _csrf_failed()


def current_admin(request: Request, db: Session) -> AdminPrincipal | None:
    session = find_session(db, "admin", request.cookies.get(COOKIE_NAMES["admin"]))
    if session is None:
        return None
    user = db.get(AdminUser, session.subject_id)
    if user is None or not user.is_active:
        return None
    return AdminPrincipal(user=user, session=session)


def require_admin(request: Request, db: Session = Depends(get_db)) -> AdminPrincipal:
    principal = current_admin(request, db)
    if principal is None:
        raise HTTPException(status_code=401, detail="Admin login required")
    _enforce_csrf(request, principal.session)
    return principal


def require_super_admin(principal: AdminPrincipal = Depends(require_admin)) -> AdminPrincipal:
    if principal.user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Super admin role required")
    return principal


def current_customer(request: Request, db: Session) -> CustomerPrincipal | None:
    session = find_session(db, "customer", request.cookies.get(COOKIE_NAMES["customer"]))
    if session is None:
        return None
    account = db.get(CustomerAccount, session.subject_id)
    if account is None or not account.is_active:
        return None
    return CustomerPrincipal(account=account, customer=account.customer, session=session)


def require_customer(request: Request, db: Session = Depends(get_db)) -> CustomerPrincipal:
    principal = current_customer(request, db)
    if principal is None:
        raise HTTPException(status_code=401, detail="Please sign in to continue")
    _enforce_csrf(request, principal.session)
    return principal


def optional_customer(request: Request, db: Session = Depends(get_db)) -> CustomerPrincipal | None:
    """For public routes that behave differently for signed-in customers (guest checkout still works)."""
    principal = current_customer(request, db)
    if principal is not None:
        _enforce_csrf(request, principal.session)
    return principal
