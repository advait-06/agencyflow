"""Administrator account management. Super admin only."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import AdminPrincipal, require_super_admin
from app.models import AdminUser
from app.routers.auth import AdminUserOut, user_out
from app.services import admin_accounts as service
from app.sessions import revoke_all

router = APIRouter(prefix="/api/admin/users", tags=["admin users"], dependencies=[Depends(require_super_admin)])


class AdminUserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=254)
    display_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=12, max_length=128)
    role: str = Field(pattern="^(super_admin|admin)$")

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        return value.strip()


class AdminUserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: str | None = Field(default=None, pattern="^(super_admin|admin)$")
    is_active: bool | None = None


class TemporaryPasswordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=12, max_length=128)
    confirm_password: str = Field(min_length=12, max_length=128)


@router.get("", response_model=list[AdminUserOut])
def list_users(
    q: str | None = Query(default=None, max_length=100),
    role: str | None = Query(default=None, pattern="^(super_admin|admin)$"),
    is_active: bool | None = None,
    db: Session = Depends(get_db),
) -> list[AdminUserOut]:
    stmt = select(AdminUser).order_by(AdminUser.display_name, AdminUser.email)
    if q and q.strip():
        needle = f"%{q.strip().lower()}%"
        stmt = stmt.where(AdminUser.email.like(needle) | AdminUser.display_name.ilike(needle))
    if role:
        stmt = stmt.where(AdminUser.role == role)
    if is_active is not None:
        stmt = stmt.where(AdminUser.is_active.is_(is_active))
    return [user_out(u) for u in db.scalars(stmt).all()]


@router.post("", response_model=AdminUserOut, status_code=201)
def create_user(body: AdminUserCreate, db: Session = Depends(get_db)) -> AdminUserOut:
    user = service.create_admin_user(
        db, email=body.email, display_name=body.display_name, password=body.password, role=body.role
    )
    return user_out(user)


@router.get("/{user_id}", response_model=AdminUserOut)
def get_user(user_id: UUID, db: Session = Depends(get_db)) -> AdminUserOut:
    return user_out(service.get_admin_user(db, user_id))


@router.patch("/{user_id}", response_model=AdminUserOut)
def update_user(
    user_id: UUID,
    body: AdminUserUpdate,
    principal: AdminPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AdminUserOut:
    changes = body.model_dump(exclude_unset=True)
    if "display_name" in changes and changes["display_name"] is None:
        changes.pop("display_name")
    if "role" in changes and changes["role"] is None:
        changes.pop("role")
    if "is_active" in changes and changes["is_active"] is None:
        changes.pop("is_active")
    return user_out(service.update_admin_user(db, actor=principal.user, target_id=user_id, changes=changes))


@router.post("/{user_id}/set-password", response_model=AdminUserOut)
def set_password(
    user_id: UUID,
    body: TemporaryPasswordIn,
    principal: AdminPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AdminUserOut:
    if body.password != body.confirm_password:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="The passwords do not match")
    return user_out(service.set_temporary_password(db, actor=principal.user, target_id=user_id, password=body.password))


@router.post("/{user_id}/revoke-sessions")
def revoke_user_sessions(
    user_id: UUID,
    principal: AdminPrincipal = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    service.get_admin_user(db, user_id)
    count = revoke_all(db, "admin", user_id)
    db.commit()
    return {"revoked": count}
