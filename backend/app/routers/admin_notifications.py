from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.admin_schemas import NotificationOut, NotificationPage
from app.db import get_db
from app.deps import require_admin
from app.services import notifications as service

router = APIRouter(prefix="/api/admin/notifications", tags=["admin notifications"], dependencies=[Depends(require_admin)])


@router.get("", response_model=NotificationPage)
def list_notifications(
    unread_only: bool = False,
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> NotificationPage:
    rows, unread = service.list_notifications(db, unread_only=unread_only, limit=limit)
    return NotificationPage(items=[NotificationOut.model_validate(r) for r in rows], unread_count=unread)


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: UUID, db: Session = Depends(get_db)) -> NotificationOut:
    return NotificationOut.model_validate(service.mark_read(db, notification_id))


@router.post("/read-all")
def mark_all_read(db: Session = Depends(get_db)) -> dict[str, int]:
    return {"marked": service.mark_all_read(db)}
