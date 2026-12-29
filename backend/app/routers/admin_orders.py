from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.admin_schemas import AdminOrderDetail, AdminOrderPage, AdminOrderSummary, OverviewOut, StatusChangeIn
from app.db import get_db
from app.deps import require_admin, require_super_admin
from app.models import AppSetting
from app.services.visibility import KEY
from pydantic import BaseModel, StrictBool
from app.services import admin_orders as service
from app.services.admin_orders import next_statuses

router = APIRouter(prefix="/api/admin", tags=["admin orders"], dependencies=[Depends(require_admin)])


class TotalVisibility(BaseModel):
    show_order_total: StrictBool


@router.patch("/settings/order-total", dependencies=[Depends(require_super_admin)])
def change_visibility(body: TotalVisibility, db: Session = Depends(get_db)) -> TotalVisibility:
    db.merge(AppSetting(key=KEY, value="true" if body.show_order_total else "false"))
    db.commit()
    return body


def _summary(order) -> AdminOrderSummary:
    return AdminOrderSummary(
        id=order.id, order_number=order.order_number, shop_name=order.shop_name_snapshot,
        mobile=order.mobile_snapshot, status=order.status.value, item_count=order.item_count,
        total_units=order.total_units, internal_value=order.internal_value, created_at=order.created_at,
    )


def _detail(order) -> AdminOrderDetail:
    from app.admin_schemas import AdminOrderLine, AdminStatusEvent

    lines = sorted(order.items, key=lambda i: (i.agency_name_snapshot, i.product_name_snapshot, i.variant_name_snapshot))
    return AdminOrderDetail(
        **_summary(order).model_dump(),
        customer_id=order.customer_id,
        items=[
            AdminOrderLine(
                id=i.id, agency_id=i.agency_id, agency_name=i.agency_name_snapshot,
                product_id=i.product_id, product_name=i.product_name_snapshot, brand_name=i.brand_snapshot,
                variant_id=i.variant_id, variant_name=i.variant_name_snapshot, sell_as=i.sell_as_snapshot,
                pack_contents=i.pack_contents_snapshot, unit_price=i.unit_price_snapshot,
                quantity=i.quantity, line_amount=i.line_amount,
            )
            for i in lines
        ],
        events=[
            AdminStatusEvent(
                id=e.id, from_status=e.from_status.value if e.from_status else None,
                to_status=e.to_status.value, note=e.note, changed_by=e.changed_by, changed_at=e.changed_at,
            )
            for e in order.events
        ],
        next_statuses=next_statuses(order),
    )


@router.get("/orders", response_model=AdminOrderPage)
def list_orders(
    q: str | None = Query(default=None, max_length=100),
    status: str | None = Query(default=None, pattern="^(pending|confirmed|dispatched|completed|cancelled)$"),
    agency_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminOrderPage:
    if date_from and date_to and date_from > date_to:
        from app.errors import BusinessRuleError

        raise BusinessRuleError("date_from must be on or before date_to")
    rows, total = service.list_orders(
        db, q=q, status=status, agency_id=agency_id, date_from=date_from, date_to=date_to,
        limit=limit, offset=offset,
    )
    return AdminOrderPage(items=[_summary(o) for o in rows], total=total, limit=limit, offset=offset)


@router.get("/orders/{order_id}", response_model=AdminOrderDetail)
def get_order(order_id: UUID, db: Session = Depends(get_db)) -> AdminOrderDetail:
    return _detail(service.get_order(db, order_id))


@router.patch("/orders/{order_id}/status", response_model=AdminOrderDetail)
def change_status(order_id: UUID, body: StatusChangeIn, db: Session = Depends(get_db)) -> AdminOrderDetail:
    return _detail(service.change_status(db, order_id, body.status, body.note))


@router.get("/overview", response_model=OverviewOut)
def overview(db: Session = Depends(get_db)) -> OverviewOut:
    return OverviewOut(**service.overview(db))
