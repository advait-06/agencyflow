from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.errors import NotFoundError
from app.models import AdminNotification


def list_notifications(db: Session, *, unread_only: bool, limit: int) -> tuple[list[AdminNotification], int]:
    stmt = select(AdminNotification).order_by(AdminNotification.created_at.desc(), AdminNotification.id.desc()).limit(limit)
    if unread_only:
        stmt = stmt.where(AdminNotification.read_at.is_(None))
    unread = db.scalar(select(func.count(AdminNotification.id)).where(AdminNotification.read_at.is_(None))) or 0
    return list(db.scalars(stmt).all()), int(unread)


def mark_read(db: Session, notification_id: UUID) -> AdminNotification:
    notification = db.get(AdminNotification, notification_id)
    if notification is None:
        raise NotFoundError("Notification not found")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
    return notification


def mark_all_read(db: Session) -> int:
    result = db.execute(
        update(AdminNotification)
        .where(AdminNotification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc))
    )
    db.commit()
    return result.rowcount or 0
