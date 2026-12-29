"""
Customer order submission.

Rules enforced here, on the server:
- Prices come from the database, never from the request.
- Quantities are counts of complete selling units.
- Only visible, available variants can be ordered.
- A repeated submission with the same client_request_id returns the same order.
- The store owner controls whether order totals appear in confirmations.
"""

import logging
import secrets
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.errors import BusinessRuleError, NotFoundError
from app.models import Customer, Order, OrderItem, OrderStatus, OrderStatusEvent, Product, ProductVariant
from app.notifications.base import OrderNotice, get_notifier
from app.public_schemas import OrderConfirmationOut, OrderLineOut, OrderSubmitIn
from app.services.catalog import _join_visibility
from app.utils import normalize_mobile
from app.models import CustomerAccount

logger = logging.getLogger(__name__)
TWO_PLACES = Decimal("0.01")


def _find_by_request(db: Session, client_request_id: str) -> Order | None:
    return db.scalar(select(Order).where(Order.client_request_id == client_request_id))


def _merge_lines(items) -> list[tuple[UUID, int]]:
    merged: dict[UUID, int] = {}
    for item in items:
        merged[item.variant_id] = merged.get(item.variant_id, 0) + item.quantity
    return list(merged.items())


def _variant_label(variant: ProductVariant) -> str:
    return f"{variant.product.name} ({variant.name})"


def _load_orderable(db: Session, variant_ids: list[UUID]) -> dict[UUID, ProductVariant]:
    stmt = (
        _join_visibility(select(ProductVariant).join(Product, ProductVariant.product_id == Product.id))
        .where(
            ProductVariant.id.in_(variant_ids),
            ProductVariant.is_active.is_(True),
            ProductVariant.is_available.is_(True),
            Product.is_available.is_(True),
        )
        .options(selectinload(ProductVariant.product).selectinload(Product.agency))
        .options(selectinload(ProductVariant.product).selectinload(Product.brand))
    )
    return {v.id: v for v in db.scalars(stmt).all()}


def _create_order(db: Session, data: OrderSubmitIn, lines: list[tuple[UUID, int]], account_id: UUID | None) -> Order:
    mobile = normalize_mobile(data.mobile)
    orderable = _load_orderable(db, [variant_id for variant_id, _ in lines])

    unavailable = [variant_id for variant_id, _ in lines if variant_id not in orderable]
    if unavailable:
        names = db.scalars(select(ProductVariant).where(ProductVariant.id.in_(unavailable))).all()
        labels = [f"{v.product.name} ({v.name})" for v in names if v.product]
        detail = "These items are no longer available: " + ", ".join(labels) if labels else \
            "Some items in your order are no longer available. Please review your cart."
        raise BusinessRuleError(detail)

    customer = db.scalar(select(Customer).where(Customer.mobile_normalized == mobile))
    now = datetime.now(timezone.utc)
    if customer is None:
        customer = Customer(mobile_normalized=mobile, shop_name=data.shop_name, first_order_at=now)
        db.add(customer)
    if account_id is not None or customer.id is None or db.scalar(select(CustomerAccount.id).where(CustomerAccount.customer_id == customer.id)) is None:
        customer.shop_name = data.shop_name
    customer.first_order_at = customer.first_order_at or now
    customer.last_order_at = now
    db.flush()

    order = Order(
        order_number="ORD-" + secrets.token_hex(8).upper(),
        account_id=account_id,
        customer_id=customer.id,
        shop_name_snapshot=data.shop_name,
        mobile_snapshot=mobile,
        status=OrderStatus.PENDING,
        item_count=len(lines),
        total_units=sum(qty for _, qty in lines),
        internal_value=Decimal("0"),
        client_request_id=data.client_request_id,
    )
    internal_total = Decimal("0")
    for variant_id, quantity in lines:
        variant = orderable[variant_id]
        product = variant.product
        unit_price = Decimal(variant.unit_price)
        line_amount = (unit_price * quantity).quantize(TWO_PLACES)
        internal_total += line_amount
        order.items.append(
            OrderItem(
                agency_id=product.agency_id,
                product_id=product.id,
                variant_id=variant.id,
                agency_name_snapshot=product.agency.name,
                product_name_snapshot=product.name,
                brand_snapshot=product.brand.name if product.brand else None,
                variant_name_snapshot=variant.name,
                sell_as_snapshot=variant.sell_as,
                pack_contents_snapshot=variant.pack_contents,
                unit_price_snapshot=unit_price,
                quantity=quantity,
                line_amount=line_amount,
            )
        )
    order.internal_value = internal_total
    order.events.append(
        OrderStatusEvent(from_status=None, to_status=OrderStatus.PENDING, changed_by="customer", note="Order placed")
    )
    db.add(order)
    return order


def submit_order(db: Session, data: OrderSubmitIn, account_id: UUID | None = None) -> Order:
    def replay(saved: Order) -> Order:
        if saved.account_id != account_id or saved.mobile_snapshot != normalize_mobile(data.mobile):
            raise BusinessRuleError("This request identifier is already in use")
        return saved

    existing = _find_by_request(db, data.client_request_id)
    if existing is not None:
        return replay(existing)

    lines = _merge_lines(data.items)
    for attempt in (1, 2):
        try:
            order = _create_order(db, data, lines, account_id)
            db.commit()
            break
        except IntegrityError:
            # A concurrent request with the same key, or the same new customer, won the race.
            db.rollback()
            existing = _find_by_request(db, data.client_request_id)
            if existing is not None:
                return replay(existing)
            if attempt == 2:
                raise

    saved = load_order(db, order.id)
    try:
        get_notifier().order_created(
            OrderNotice(
                order_id=saved.id,
                order_number=saved.order_number,
                shop_name=saved.shop_name_snapshot,
                mobile=saved.mobile_snapshot,
                item_count=saved.item_count,
                total_units=saved.total_units,
            )
        )
    except Exception:  # a notification failure must never lose an order
        logger.exception("Order notification failed for %s", saved.order_number)
    return saved


def load_order(db: Session, order_id: UUID) -> Order:
    stmt = select(Order).where(Order.id == order_id).options(selectinload(Order.items)).execution_options(populate_existing=True)
    return db.scalar(stmt)


def to_confirmation(order: Order, db: Session) -> OrderConfirmationOut:
    lines = sorted(order.items, key=lambda i: (i.agency_name_snapshot, i.product_name_snapshot, i.variant_name_snapshot))
    from app.services.visibility import show_total
    return OrderConfirmationOut(
        order_total=order.internal_value if show_total(db) else None,
        order_number=order.order_number,
        status=order.status.value,
        created_at=order.created_at,
        shop_name=order.shop_name_snapshot,
        item_count=order.item_count,
        total_units=order.total_units,
        items=[
            OrderLineOut(
                product_name=i.product_name_snapshot,
                brand_name=i.brand_snapshot,
                agency_name=i.agency_name_snapshot,
                variant_name=i.variant_name_snapshot,
                sell_as=i.sell_as_snapshot,
                pack_contents=i.pack_contents_snapshot,
                quantity=i.quantity,
            )
            for i in lines
        ],
    )


def lookup_order(db: Session, order_number: str, mobile: str) -> Order:
    """Both the order number and the mobile number must match, so order numbers alone reveal nothing."""
    normalized = normalize_mobile(mobile)
    order = db.scalar(
        select(Order).where(Order.order_number == order_number.strip().upper(), Order.mobile_snapshot == normalized)
    )
    if order is None:
        raise NotFoundError("Order not found. Check the order number and mobile number.")
    return load_order(db, order.id)
