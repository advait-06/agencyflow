"""Administrator account management: creation, roles, activation and password changes."""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import BusinessRuleError, ConflictError, NotFoundError
from app.models import AdminUser
from app.passwords import hash_password, normalize_email, validate_new_password
from app.sessions import revoke_all

ROLES = ("super_admin", "admin")


def create_admin_user(db: Session, *, email: str, display_name: str, password: str, role: str) -> AdminUser:
    if role not in ROLES:
        raise BusinessRuleError("Role must be super_admin or admin")
    try:
        clean_email = normalize_email(email)
        validate_new_password(password)
    except ValueError as exc:
        raise BusinessRuleError(str(exc))
    clean_name = (display_name or "").strip()
    if len(clean_name) < 2:
        raise BusinessRuleError("Enter the administrator's name")
    if db.scalar(select(AdminUser.id).where(AdminUser.email == clean_email)) is not None:
        raise ConflictError("An administrator with this email already exists")
    user = AdminUser(
        email=clean_email,
        display_name=clean_name,
        role=role,
        password_hash=hash_password(password),
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ConflictError("An administrator with this email already exists")
    db.refresh(user)
    return user


def get_admin_user(db: Session, user_id: UUID) -> AdminUser:
    user = db.get(AdminUser, user_id)
    if user is None:
        raise NotFoundError("Administrator not found")
    return user


def active_super_admins(db: Session) -> int:
    return int(
        db.scalar(
            select(func.count(AdminUser.id)).where(AdminUser.role == "super_admin", AdminUser.is_active.is_(True))
        )
        or 0
    )


def update_admin_user(db: Session, *, actor: AdminUser, target_id: UUID, changes: dict) -> AdminUser:
    target = get_admin_user(db, target_id)
    is_self = target.id == actor.id

    new_role = changes.get("role", target.role)
    new_active = changes.get("is_active", target.is_active)
    if "role" in changes and new_role not in ROLES:
        raise BusinessRuleError("Role must be super_admin or admin")

    loses_super = target.role == "super_admin" and target.is_active and (new_role != "super_admin" or not new_active)
    if is_self and (new_role != target.role or not new_active):
        raise BusinessRuleError("You cannot change your own role or disable your own account")
    if loses_super and active_super_admins(db) <= 1:
        raise BusinessRuleError("At least one active super admin must remain")

    for field, value in changes.items():
        setattr(target, field, value)
    if not new_active or new_role != target.role:
        revoke_all(db, "admin", target.id)
    db.commit()
    db.refresh(target)
    return target


def set_temporary_password(db: Session, *, actor: AdminUser, target_id: UUID, password: str) -> AdminUser:
    if actor.id == target_id:
        raise BusinessRuleError("Use the password change form to change your own password")
    target = get_admin_user(db, target_id)
    try:
        validate_new_password(password)
    except ValueError as exc:
        raise BusinessRuleError(str(exc))
    from datetime import datetime, timezone

    target.password_hash = hash_password(password)
    target.password_changed_at = datetime.now(timezone.utc)
    target.failed_login_count = 0
    target.locked_until = None
    revoke_all(db, "admin", target.id)
    db.commit()
    db.refresh(target)
    return target
