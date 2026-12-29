"""
Admin order management: listing, detail, status changes and the overview.

Status rules are enforced here on the server, with the order row locked for
the duration of the change, so two admins cannot race each other.
"""

import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.config import get_settings
from app.errors import BusinessRuleError, NotFoundError
from app.models import Order, OrderItem, OrderStatus, OrderStatusEvent
from app.utils import normalize_mobile

ALLOWED_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.PENDING: {OrderStatus.CONFIRMED, OrderStatus.CANCELLED},
    OrderStatus.CONFIRMED: {OrderStatus.DISPATCHED, OrderStatus.CANCELLED},
    OrderStatus.DISPATCHED: {OrderStatus.COMPLETED},
    OrderStatus.COMPLETED: set(),
    OrderStatus.CANCELLED: set(),
}
ADMIN_ACTOR = "admin"


def business_zone() -> ZoneInfo:
    return ZoneInfo(get_settings().business_timezone)


def day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    """UTC start and end of a calendar day in the business timezone."""
    zone = business_zone()
    start = datetime.combine(day, time.min, tzinfo=zone).astimezone(timezone.utc)
    end = datetime.combine(day + timedelta(days=1), time.min, tzinfo=zone).astimezone(timezone.utc)
    return start, end


def next_statuses(order: Order) -> list[str]:
    return sorted(s.value for s in ALLOWED_TRANSITIONS[order.status])


def list_orders(
    db: Session,
    *,
    q: str | None = None,
    status: str | None = None,
    agency_id=None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = 25,
    offset: int = 0,
) -> tuple[list[Order], int]:
    conditions = []
    if q and q.strip():
        needle = q.strip()
        digits = re.sub(r"\D", "", needle)
        matches = [
            Order.order_number.icontains(needle, autoescape=True),
            Order.shop_name_snapshot.icontains(needle, autoescape=True),
        ]
        if digits:
            matches.append(Order.mobile_snapshot.contains(digits))
        conditions.append(or_(*matches))
    if status:
        conditions.append(Order.status == OrderStatus(status))
    if agency_id is not None:
        item = aliased(OrderItem)
        conditions.append(
            select(item.id).where(item.order_id == Order.id, item.agency_id == agency_id).exists()
        )
    if date_from is not None:
        start, _ = day_bounds_utc(date_from)
        conditions.append(Order.created_at >= start)
    if date_to is not None:
        _, end = day_bounds_utc(date_to)
        conditions.append(Order.created_at < end)

    total = db.scalar(select(func.count(Order.id)).where(*conditions)) or 0
    rows = db.scalars(
        select(Order).where(*conditions).order_by(Order.created_at.desc(), Order.id.desc()).limit(limit).offset(offset)
    ).all()
    return list(rows), int(total)


def get_order(db: Session, order_id) -> Order:
    stmt = (
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items), selectinload(Order.events))
        .execution_options(populate_existing=True)
    )
    order = db.scalar(stmt)
    if order is None:
        raise NotFoundError("Order not found")
    return order


def change_status(db: Session, order_id, target: str, note: str | None) -> Order:
    # Lock the row so concurrent status changes are applied one after another.
    locked = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if locked is None:
        raise NotFoundError("Order not found")

    new_status = OrderStatus(target)
    if new_status == locked.status:
        raise BusinessRuleError(f"The order is already {locked.status.value}")
    if new_status not in ALLOWED_TRANSITIONS[locked.status]:
        raise BusinessRuleError(
            f"An order cannot move from {locked.status.value} to {new_status.value}"
        )

    previous = locked.status
    locked.status = new_status
    db.add(
        OrderStatusEvent(
            order_id=locked.id,
            from_status=previous,
            to_status=new_status,
            note=(note or "").strip() or None,
            changed_by=ADMIN_ACTOR,
        )
    )
    db.commit()
    return get_order(db, order_id)


def overview(db: Session) -> dict:
    counts = dict(db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all())
    today_start, today_end = day_bounds_utc(datetime.now(business_zone()).date())
    orders_today = db.scalar(
        select(func.count(Order.id)).where(Order.created_at >= today_start, Order.created_at < today_end)
    ) or 0
    active_value = db.scalar(
        select(func.coalesce(func.sum(Order.internal_value), 0)).where(Order.status != OrderStatus.CANCELLED)
    )
    total = sum(counts.values())
    return {
        "timezone": get_settings().business_timezone,
        "total_orders": int(total),
        "orders_today": int(orders_today),
        "pending": int(counts.get(OrderStatus.PENDING, 0)),
        "confirmed": int(counts.get(OrderStatus.CONFIRMED, 0)),
        "dispatched": int(counts.get(OrderStatus.DISPATCHED, 0)),
        "completed": int(counts.get(OrderStatus.COMPLETED, 0)),
        "cancelled": int(counts.get(OrderStatus.CANCELLED, 0)),
        "active_sales_value": active_value,
        "active_sales_note": "Internal value of all orders except cancelled ones. Visible to the administrator only.",
    }


__all__ = ["list_orders", "get_order", "change_status", "overview", "next_statuses", "normalize_mobile"]
