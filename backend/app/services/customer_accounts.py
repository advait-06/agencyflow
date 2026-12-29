"""
Customer accounts.

A customer account is attached to the existing customer row for the same normalised mobile
number. Guests who have already ordered keep their history: registering links the account to
that row, so no duplicate customer is created.
"""

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import BusinessRuleError, ConflictError, NotFoundError
from app.models import Customer, CustomerAccount, Order
from app.passwords import hash_password, normalize_email, spend_equal_time, validate_new_password, verify_password
from app.sessions import revoke_all
from app.utils import normalize_mobile

LOCK_THRESHOLD = 5
LOCK_MINUTES = 15
GENERIC_LOGIN_FAILURE = "Mobile number or password is incorrect"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def register(db: Session, *, shop_name: str, owner_name: str, mobile: str, email: str | None, password: str, confirm_password: str) -> CustomerAccount:
    try:
        clean_mobile = normalize_mobile(mobile)
        clean_email = normalize_email(email) if email else None
        validate_new_password(password)
    except ValueError as exc:
        raise BusinessRuleError(str(exc))
    if password != confirm_password:
        raise BusinessRuleError("The passwords do not match")
    shop = shop_name.strip()
    owner = owner_name.strip()
    if len(shop) < 2 or len(owner) < 2:
        raise BusinessRuleError("Enter your shop name and the owner's name")

    for attempt in (1, 2):
        customer = db.scalar(select(Customer).where(Customer.mobile_normalized == clean_mobile))
        if customer is not None and db.scalar(select(CustomerAccount.id).where(CustomerAccount.customer_id == customer.id)):
            raise ConflictError("An account already exists for this mobile number. Sign in instead.")
        if clean_email and db.scalar(select(CustomerAccount.id).where(CustomerAccount.email == clean_email)):
            raise ConflictError("An account already uses this email address")

        if customer is None:
            customer = Customer(mobile_normalized=clean_mobile, shop_name=shop)
            db.add(customer)
            db.flush()
        else:
            customer.shop_name = shop

        account = CustomerAccount(
            customer_id=customer.id,
            owner_name=owner,
            email=clean_email,
            password_hash=hash_password(password),
            is_active=True,
            password_changed_at=_now(),
        )
        db.add(account)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            if attempt == 2:
                raise ConflictError("An account already exists for this mobile number. Sign in instead.")
            continue
        db.refresh(account)
        return account
    raise ConflictError("Registration could not be completed. Please try again.")


def authenticate(db: Session, *, mobile: str, password: str) -> CustomerAccount:
    """Returns the account on success. Raises with messages that do not reveal which part was wrong."""
    try:
        clean_mobile = normalize_mobile(mobile)
    except ValueError:
        spend_equal_time(password)
        raise _generic()

    account = db.scalar(
        select(CustomerAccount).join(Customer, CustomerAccount.customer_id == Customer.id).where(Customer.mobile_normalized == clean_mobile)
    )
    if account is None:
        spend_equal_time(password)
        raise _generic()

    now = _now()
    if account.locked_until and account.locked_until > now:
        raise _locked()

    valid, needs_rehash = verify_password(account.password_hash, password)
    if not valid:
        account.failed_login_count += 1
        if account.failed_login_count >= LOCK_THRESHOLD:
            account.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            account.failed_login_count = 0
        db.commit()
        raise _generic()

    if not account.is_active:
        # The password was right, so say that the account is disabled. Nothing is revealed to a stranger.
        from fastapi import HTTPException as _HTTPException

        raise _HTTPException(status_code=403, detail="This account is disabled. Please contact the store.")

    account.failed_login_count = 0
    account.locked_until = None
    account.last_login_at = now
    if needs_rehash:
        account.password_hash = hash_password(password)
    db.commit()
    return account


def _generic():
    from fastapi import HTTPException

    return HTTPException(status_code=401, detail=GENERIC_LOGIN_FAILURE)


def _locked():
    from fastapi import HTTPException

    return HTTPException(status_code=423, detail="This account is temporarily locked. Try again later.")


def update_profile(db: Session, account: CustomerAccount, *, owner_name: str | None, shop_name: str | None, email: str | None, email_given: bool) -> CustomerAccount:
    if owner_name is not None:
        owner = owner_name.strip()
        if len(owner) < 2:
            raise BusinessRuleError("Enter the owner's name")
        account.owner_name = owner
    if shop_name is not None:
        shop = shop_name.strip()
        if len(shop) < 2:
            raise BusinessRuleError("Enter your shop name")
        account.customer.shop_name = shop
    if email_given:
        if email:
            try:
                clean = normalize_email(email)
            except ValueError as exc:
                raise BusinessRuleError(str(exc))
            taken = db.scalar(select(CustomerAccount.id).where(CustomerAccount.email == clean, CustomerAccount.id != account.id))
            if taken:
                raise ConflictError("An account already uses this email address")
            account.email = clean
        else:
            account.email = None
    db.commit()
    db.refresh(account)
    return account


def change_password(db: Session, account: CustomerAccount, *, current: str, new: str, confirm: str, keep_session_id: UUID) -> int:
    valid, _ = verify_password(account.password_hash, current)
    if not valid:
        from fastapi import HTTPException as _HTTPException

        raise _HTTPException(status_code=400, detail="Your current password is incorrect")
    if new != confirm:
        raise BusinessRuleError("The new passwords do not match")
    try:
        validate_new_password(new)
    except ValueError as exc:
        raise BusinessRuleError(str(exc))
    if new == current:
        raise BusinessRuleError("Choose a password different from the current one")
    account.password_hash = hash_password(new)
    account.password_changed_at = _now()
    others = revoke_all(db, "customer", account.id, except_id=keep_session_id)
    db.commit()
    return others


def set_account_active(db: Session, customer_id: UUID, active: bool) -> CustomerAccount:
    account = db.scalar(select(CustomerAccount).where(CustomerAccount.customer_id == customer_id))
    if account is None:
        raise NotFoundError("This customer has no account")
    account.is_active = active
    if not active:
        revoke_all(db, "customer", account.id)
    db.commit()
    db.refresh(account)
    return account


def account_for_customer(db: Session, customer_id: UUID) -> CustomerAccount | None:
    return db.scalar(select(CustomerAccount).where(CustomerAccount.customer_id == customer_id))


def orders_for(db: Session, account_id: UUID, limit: int, offset: int) -> tuple[list[Order], int]:
    from sqlalchemy import func

    total = db.scalar(select(func.count(Order.id)).where(Order.account_id == account_id)) or 0
    rows = db.scalars(
        select(Order).where(Order.account_id == account_id).order_by(Order.created_at.desc(), Order.id.desc()).limit(limit).offset(offset)
    ).all()
    return list(rows), int(total)


def order_for_customer(db: Session, account_id: UUID, order_id: UUID) -> Order:
    """Returns the order only if it belongs to this customer. Anything else is reported as not found."""
    from app.services.orders import load_order

    order = db.get(Order, order_id)
    if order is None or order.account_id != account_id:
        raise NotFoundError("Order not found")
    return load_order(db, order_id)


def client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"
