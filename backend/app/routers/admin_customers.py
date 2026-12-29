from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.admin_schemas import AccountInfo, AdminCustomerDetail, AdminCustomerPage, AdminCustomerSummary, AdminOrderSummary, CumulativePurchase
from app.db import get_db
from app.deps import require_admin
from app.services import admin_customers as service
from app.services.customer_accounts import account_for_customer, set_account_active
from pydantic import BaseModel as _BaseModel


class AccountStatusIn(_BaseModel):
    is_active: bool

router = APIRouter(prefix="/api/admin/customers", tags=["admin customers"], dependencies=[Depends(require_admin)])


@router.get("", response_model=AdminCustomerPage)
def list_customers(
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminCustomerPage:
    rows, total = service.list_customers(db, q=q, limit=limit, offset=offset)
    return AdminCustomerPage(items=[AdminCustomerSummary(**r) for r in rows], total=total, limit=limit, offset=offset)


@router.get("/{customer_id}", response_model=AdminCustomerDetail)
def get_customer(customer_id: UUID, db: Session = Depends(get_db)) -> AdminCustomerDetail:
    data = service.get_customer(db, customer_id)
    orders = [
        AdminOrderSummary(
            id=o.id, order_number=o.order_number, shop_name=o.shop_name_snapshot, mobile=o.mobile_snapshot,
            status=o.status.value, item_count=o.item_count, total_units=o.total_units,
            internal_value=o.internal_value, created_at=o.created_at,
        )
        for o in data.pop("orders")
    ]
    purchases = [CumulativePurchase(**p) for p in data.pop("purchases")]
    account = data.pop("account")
    return AdminCustomerDetail(**data, orders=orders, purchases=purchases, account=AccountInfo(**account))


@router.patch("/{customer_id}/account")
def set_customer_account(customer_id: UUID, body: AccountStatusIn, db: Session = Depends(get_db)) -> dict:
    account = set_account_active(db, customer_id, body.is_active)
    return {"customer_id": str(customer_id), "has_account": True, "is_active": account.is_active}
