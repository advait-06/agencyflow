"""
Admin-only schemas. These are the only place internal money values appear.
They must never be imported by public routes.
"""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

OrderStatusName = Literal["pending", "confirmed", "dispatched", "completed", "cancelled"]


class AdminOrderSummary(BaseModel):
    id: UUID
    order_number: str
    shop_name: str
    mobile: str
    status: str
    item_count: int
    total_units: int
    internal_value: Decimal
    created_at: datetime


class AdminOrderPage(BaseModel):
    items: list[AdminOrderSummary]
    total: int
    limit: int
    offset: int


class AdminOrderLine(BaseModel):
    id: UUID
    agency_id: UUID
    agency_name: str
    product_id: UUID
    product_name: str
    brand_name: str | None
    variant_id: UUID
    variant_name: str
    sell_as: str
    pack_contents: str
    unit_price: Decimal
    quantity: int
    line_amount: Decimal


class AdminStatusEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: str | None
    to_status: str
    note: str | None
    changed_by: str
    changed_at: datetime


class AdminOrderDetail(AdminOrderSummary):
    customer_id: UUID
    items: list[AdminOrderLine]
    events: list[AdminStatusEvent]
    next_statuses: list[str]


class StatusChangeIn(BaseModel):
    status: OrderStatusName
    note: str | None = Field(default=None, max_length=500)


class OverviewOut(BaseModel):
    timezone: str
    total_orders: int
    orders_today: int
    pending: int
    confirmed: int
    dispatched: int
    completed: int
    cancelled: int
    active_sales_value: Decimal
    active_sales_note: str


class AdminCustomerSummary(BaseModel):
    id: UUID
    shop_name: str
    mobile: str
    active_order_count: int
    cancelled_count: int
    active_units: int
    active_value: Decimal
    first_order_at: datetime | None
    last_order_at: datetime | None


class AdminCustomerPage(BaseModel):
    items: list[AdminCustomerSummary]
    total: int
    limit: int
    offset: int


class CumulativePurchase(BaseModel):
    agency_id: UUID
    agency_name: str
    product_id: UUID
    product_name: str
    brand_name: str | None
    variant_id: UUID
    variant_name: str
    sell_as: str
    pack_contents: str
    total_quantity: int
    order_count: int
    last_ordered_at: datetime


class AccountInfo(BaseModel):
    has_account: bool
    owner_name: str | None
    email: str | None
    is_active: bool | None
    last_login_at: datetime | None


class AdminCustomerDetail(AdminCustomerSummary):
    orders: list[AdminOrderSummary]
    purchases: list[CumulativePurchase]
    account: AccountInfo


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: str
    title: str
    body: str
    order_id: UUID | None
    created_at: datetime
    read_at: datetime | None


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    unread_count: int
