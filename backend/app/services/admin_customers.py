"""
Customer directory and cumulative purchases.

Totals are computed from stored order items on every request, so they cannot
drift from the orders they summarise. Cancelled orders are excluded from totals
and purchases, and are counted separately.
"""

import re
from uuid import UUID

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.errors import NotFoundError
from app.models import Customer, Order, OrderItem, OrderStatus

ACTIVE = Order.status != OrderStatus.CANCELLED


def _summary_query(*conditions):
    active_units = func.coalesce(func.sum(case((ACTIVE, Order.total_units), else_=0)), 0)
    active_value = func.coalesce(func.sum(case((ACTIVE, Order.internal_value), else_=0)), 0)
    return (
        select(
            Customer.id,
            Customer.shop_name,
            Customer.mobile_normalized,
            Customer.first_order_at,
            Customer.last_order_at,
            func.count(case((ACTIVE, Order.id))).label("active_order_count"),
            func.count(case((~ACTIVE, Order.id))).label("cancelled_count"),
            active_units.label("active_units"),
            active_value.label("active_value"),
        )
        .select_from(Customer)
        .outerjoin(Order, Order.customer_id == Customer.id)
        .where(*conditions)
        .group_by(Customer.id)
    )


def _row_to_dict(row) -> dict:
    return {
        "id": row.id,
        "shop_name": row.shop_name,
        "mobile": row.mobile_normalized,
        "active_order_count": int(row.active_order_count),
        "cancelled_count": int(row.cancelled_count),
        "active_units": int(row.active_units),
        "active_value": row.active_value,
        "first_order_at": row.first_order_at,
        "last_order_at": row.last_order_at,
    }


def list_customers(db: Session, *, q: str | None, limit: int, offset: int) -> tuple[list[dict], int]:
    conditions = []
    if q and q.strip():
        needle = q.strip()
        digits = re.sub(r"\D", "", needle)
        matches = [Customer.shop_name.icontains(needle, autoescape=True)]
        if digits:
            matches.append(Customer.mobile_normalized.contains(digits))
        conditions.append(or_(*matches))

    total = db.scalar(select(func.count(Customer.id)).where(*conditions)) or 0
    stmt = _summary_query(*conditions).order_by(Customer.last_order_at.desc().nulls_last(), Customer.shop_name).limit(limit).offset(offset)
    return [_row_to_dict(r) for r in db.execute(stmt).all()], int(total)


def get_customer(db: Session, customer_id: UUID) -> dict:
    rows = db.execute(_summary_query(Customer.id == customer_id)).all()
    if not rows:
        raise NotFoundError("Customer not found")
    summary = _row_to_dict(rows[0])

    orders = db.scalars(
        select(Order).where(Order.customer_id == customer_id).order_by(Order.created_at.desc(), Order.id.desc())
    ).all()
    summary["orders"] = list(orders)

    from app.services.customer_accounts import account_for_customer

    account = account_for_customer(db, customer_id)
    summary["account"] = (
        {
            "has_account": True,
            "owner_name": account.owner_name,
            "email": account.email,
            "is_active": account.is_active,
            "last_login_at": account.last_login_at,
        }
        if account
        else {"has_account": False, "owner_name": None, "email": None, "is_active": None, "last_login_at": None}
    )

    purchases = db.execute(
        select(
            OrderItem.agency_id,
            func.max(OrderItem.agency_name_snapshot).label("agency_name"),
            OrderItem.product_id,
            func.max(OrderItem.product_name_snapshot).label("product_name"),
            func.max(OrderItem.brand_snapshot).label("brand_name"),
            OrderItem.variant_id,
            func.max(OrderItem.variant_name_snapshot).label("variant_name"),
            func.max(OrderItem.sell_as_snapshot).label("sell_as"),
            func.max(OrderItem.pack_contents_snapshot).label("pack_contents"),
            func.sum(OrderItem.quantity).label("total_quantity"),
            func.count(func.distinct(Order.id)).label("order_count"),
            func.max(Order.created_at).label("last_ordered_at"),
        )
        .join(Order, OrderItem.order_id == Order.id)
        .where(Order.customer_id == customer_id, ACTIVE)
        .group_by(OrderItem.agency_id, OrderItem.product_id, OrderItem.variant_id)
        .order_by(func.max(OrderItem.agency_name_snapshot), func.max(OrderItem.product_name_snapshot), func.max(OrderItem.variant_name_snapshot))
    ).all()
    summary["purchases"] = [
        {
            "agency_id": p.agency_id,
            "agency_name": p.agency_name,
            "product_id": p.product_id,
            "product_name": p.product_name,
            "brand_name": p.brand_name,
            "variant_id": p.variant_id,
            "variant_name": p.variant_name,
            "sell_as": p.sell_as,
            "pack_contents": p.pack_contents,
            "total_quantity": int(p.total_quantity),
            "order_count": int(p.order_count),
            "last_ordered_at": p.last_ordered_at,
        }
        for p in purchases
    ]
    return summary
