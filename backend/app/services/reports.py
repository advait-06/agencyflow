"""
Administrator reports. Every figure is calculated from stored orders on request.

Conventions:
- A report covers orders placed within a date range, in the business timezone.
- "Active" means not cancelled. Money and unit totals use active orders only.
- Status counts (pending, completed, cancelled) cover every order in the range.
- Agency and product figures sum order lines, so an order that spans two agencies
  adds to both. The agency figures therefore add up to the overall total.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import BusinessRuleError
from app.models import Customer, Order, OrderItem, OrderStatus
from app.services.admin_orders import day_bounds_utc

MAX_RANGE_DAYS = 1095  # three years
TWO_PLACES = Decimal("0.01")
ACTIVE = Order.status != OrderStatus.CANCELLED


def resolve_range(date_from: date | None, date_to: date | None) -> tuple[date, date]:
    """Defaults to the last 30 business days, ending today."""
    today = datetime.now(_zone()).date()
    end = date_to or today
    start = date_from or (end - timedelta(days=29))
    if start > end:
        raise BusinessRuleError("date_from must be on or before date_to")
    if (end - start).days > MAX_RANGE_DAYS:
        raise BusinessRuleError("Reports cover at most three years at a time")
    return start, end


def _zone():
    from zoneinfo import ZoneInfo

    return ZoneInfo(get_settings().business_timezone)


def _in_range(start: date, end: date):
    start_utc, _ = day_bounds_utc(start)
    _, end_utc = day_bounds_utc(end)
    return [Order.created_at >= start_utc, Order.created_at < end_utc]


def _money(value) -> str:
    return str(Decimal(value or 0).quantize(TWO_PLACES))


def summary(db: Session, start: date, end: date) -> dict:
    conditions = _in_range(start, end)

    status_counts = {s.value: 0 for s in OrderStatus}
    for status, count in db.execute(
        select(Order.status, func.count(Order.id)).where(*conditions).group_by(Order.status)
    ).all():
        status_counts[status.value] = int(count)

    orders, units, value = db.execute(
        select(
            func.count(Order.id),
            func.coalesce(func.sum(Order.total_units), 0),
            func.coalesce(func.sum(Order.internal_value), 0),
        ).where(*conditions, ACTIVE)
    ).one()
    orders = int(orders)

    buyers = db.execute(
        select(Order.customer_id, func.count(Order.id))
        .where(*conditions, ACTIVE)
        .group_by(Order.customer_id)
    ).all()
    repeat = sum(1 for _, count in buyers if count >= 2)

    average = (Decimal(value) / orders).quantize(TWO_PLACES) if orders else Decimal("0.00")
    return {
        "date_from": start.isoformat(),
        "date_to": end.isoformat(),
        "timezone": get_settings().business_timezone,
        "internal_order_value": _money(value),
        "active_orders": orders,
        "wholesale_units": int(units),
        "average_order_value": str(average),
        "pending": status_counts["pending"],
        "confirmed": status_counts["confirmed"],
        "dispatched": status_counts["dispatched"],
        "completed": status_counts["completed"],
        "cancelled": status_counts["cancelled"],
        "ordering_customers": len(buyers),
        "repeat_customers": repeat,
        "repeat_rate_percent": round(repeat * 100 / len(buyers), 1) if buyers else 0.0,
    }


def sales_by_day(db: Session, start: date, end: date) -> list[dict]:
    tz_name = get_settings().business_timezone
    day = func.date(func.timezone(tz_name, Order.created_at)).label("day")
    rows = db.execute(
        select(
            day,
            func.count(Order.id),
            func.coalesce(func.sum(Order.total_units), 0),
            func.coalesce(func.sum(Order.internal_value), 0),
        )
        .where(*_in_range(start, end), ACTIVE)
        .group_by(day)
    ).all()
    by_day = {row[0]: row for row in rows}

    series = []
    current = start
    while current <= end:
        row = by_day.get(current)
        series.append(
            {
                "date": current.isoformat(),
                "order_count": int(row[1]) if row else 0,
                "units": int(row[2]) if row else 0,
                "value": _money(row[3]) if row else "0.00",
            }
        )
        current += timedelta(days=1)
    return series


def top_items(db: Session, start: date, end: date, by: str, limit: int) -> list[dict]:
    if by == "variant":
        keys = [OrderItem.variant_id]
    else:
        keys = [OrderItem.agency_id, OrderItem.product_id]
    stmt = (
        select(
            *keys,
            func.max(OrderItem.agency_name_snapshot).label("agency_name"),
            func.max(OrderItem.product_name_snapshot).label("product_name"),
            func.max(OrderItem.brand_snapshot).label("brand_name"),
            func.max(OrderItem.variant_name_snapshot).label("variant_name"),
            func.max(OrderItem.sell_as_snapshot).label("sell_as"),
            func.max(OrderItem.pack_contents_snapshot).label("pack_contents"),
            func.sum(OrderItem.quantity).label("units"),
            func.sum(OrderItem.line_amount).label("value"),
            func.count(func.distinct(Order.id)).label("orders"),
        )
        .join(Order, OrderItem.order_id == Order.id)
        .where(*_in_range(start, end), ACTIVE)
        .group_by(*keys)
        .order_by(func.sum(OrderItem.quantity).desc(), func.sum(OrderItem.line_amount).desc(), func.max(OrderItem.product_name_snapshot))
        .limit(limit)
    )
    rows = db.execute(stmt).all()
    return [
        {
            "agency_name": r.agency_name,
            "product_name": r.product_name,
            "brand_name": r.brand_name,
            "variant_name": r.variant_name if by == "variant" else None,
            "sell_as": r.sell_as if by == "variant" else None,
            "pack_contents": r.pack_contents if by == "variant" else None,
            "units": int(r.units),
            "order_count": int(r.orders),
            "value": _money(r.value),
        }
        for r in rows
    ]


def agencies(db: Session, start: date, end: date) -> dict:
    rows = db.execute(
        select(
            OrderItem.agency_id,
            func.max(OrderItem.agency_name_snapshot).label("agency_name"),
            func.sum(OrderItem.quantity).label("units"),
            func.sum(OrderItem.line_amount).label("value"),
            func.count(func.distinct(Order.id)).label("orders"),
        )
        .join(Order, OrderItem.order_id == Order.id)
        .where(*_in_range(start, end), ACTIVE)
        .group_by(OrderItem.agency_id)
        .order_by(func.sum(OrderItem.line_amount).desc())
    ).all()
    total = sum((Decimal(r.value) for r in rows), Decimal("0"))
    return {
        "total_value": _money(total),
        "agencies": [
            {
                "agency_id": str(r.agency_id),
                "agency_name": r.agency_name,
                "order_count": int(r.orders),
                "units": int(r.units),
                "value": _money(r.value),
                "share_percent": round(float(Decimal(r.value) * 100 / total), 1) if total else 0.0,
            }
            for r in rows
        ],
    }


def customer_frequency(db: Session, start: date, end: date, limit: int) -> list[dict]:
    rows = db.execute(
        select(
            Customer.id,
            Customer.shop_name,
            Customer.mobile_normalized,
            func.count(func.distinct(Order.id)).label("orders"),
            func.sum(Order.total_units).label("units"),
            func.sum(Order.internal_value).label("value"),
            func.min(Order.created_at).label("first_order"),
            func.max(Order.created_at).label("last_order"),
        )
        .join(Order, Order.customer_id == Customer.id)
        .where(*_in_range(start, end), ACTIVE)
        .group_by(Customer.id, Customer.shop_name, Customer.mobile_normalized)
        .order_by(func.count(func.distinct(Order.id)).desc(), func.sum(Order.internal_value).desc(), Customer.shop_name)
        .limit(limit)
    ).all()
    result = []
    for r in rows:
        orders = int(r.orders)
        span_days = (r.last_order - r.first_order).total_seconds() / 86400 if orders > 1 else None
        result.append(
            {
                "customer_id": str(r.id),
                "shop_name": r.shop_name,
                "mobile": r.mobile_normalized,
                "order_count": orders,
                "units": int(r.units),
                "value": _money(r.value),
                "average_days_between_orders": round(span_days / (orders - 1), 1) if span_days is not None else None,
                "first_order_at": r.first_order.isoformat(),
                "last_order_at": r.last_order.isoformat(),
            }
        )
    return result
