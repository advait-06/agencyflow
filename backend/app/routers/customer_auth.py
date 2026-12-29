"""Customer registration, sign-in, profile, password and own-order routes."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import CustomerPrincipal, require_customer
from app.models import Customer, CustomerAccount
from app.public_schemas import OrderConfirmationOut
from app.ratelimit import RequestLimiter, login_throttle
from app.services import customer_accounts as service
from app.services.orders import to_confirmation
from app.sessions import clear_session_cookie, create_session, revoke_session, set_session_cookie

router = APIRouter(prefix="/api/customer", tags=["customer accounts"])
registration_limiter = RequestLimiter(limit=20, window_seconds=3600)


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shop_name: str = Field(min_length=2, max_length=200)
    owner_name: str = Field(min_length=2, max_length=120)
    mobile: str = Field(min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=254)
    password: str = Field(min_length=12, max_length=128)
    confirm_password: str = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def blank_email_is_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None


class LoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mobile: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=1, max_length=200)


class ProfileUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    owner_name: str | None = Field(default=None, min_length=2, max_length=120)
    shop_name: str | None = Field(default=None, min_length=2, max_length=200)
    email: str | None = Field(default=None, max_length=254)


class PasswordChangeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=12, max_length=128)
    confirm_password: str = Field(min_length=12, max_length=128)


class ProfileOut(BaseModel):
    customer_id: str
    shop_name: str
    owner_name: str
    mobile: str
    email: str | None
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None
    first_order_at: datetime | None
    last_order_at: datetime | None


class SessionOut(BaseModel):
    profile: ProfileOut
    csrf_token: str


class CustomerOrderSummary(BaseModel):
    id: str
    order_number: str
    status: str
    created_at: datetime
    item_count: int
    total_units: int


class CustomerOrderPage(BaseModel):
    items: list[CustomerOrderSummary]
    total: int
    limit: int
    offset: int


def profile_out(account: CustomerAccount) -> ProfileOut:
    customer: Customer = account.customer
    return ProfileOut(
        customer_id=str(customer.id),
        shop_name=customer.shop_name,
        owner_name=account.owner_name,
        mobile=customer.mobile_normalized,
        email=account.email,
        is_active=account.is_active,
        created_at=account.created_at,
        last_login_at=account.last_login_at,
        first_order_at=customer.first_order_at,
        last_order_at=customer.last_order_at,
    )


def _start_session(response: Response, db: Session, request: Request, account: CustomerAccount) -> SessionOut:
    token, session = create_session(db, "customer", account.id, request)
    db.commit()
    set_session_cookie(response, "customer", token)
    return SessionOut(profile=profile_out(account), csrf_token=session.csrf_token)


@router.post("/register", response_model=SessionOut, status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)) -> SessionOut:
    if not registration_limiter.allow(service.client_key(request)):
        raise HTTPException(status_code=429, detail="Too many registrations from this connection. Please try again later.")
    account = service.register(
        db, shop_name=body.shop_name, owner_name=body.owner_name, mobile=body.mobile, email=body.email,
        password=body.password, confirm_password=body.confirm_password,
    )
    return _start_session(response, db, request, account)


@router.post("/login", response_model=SessionOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> SessionOut:
    key = f"customer-login:{service.client_key(request)}"
    if login_throttle.is_blocked(key):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
    try:
        account = service.authenticate(db, mobile=body.mobile, password=body.password)
    except HTTPException as exc:
        if exc.status_code == 401:
            login_throttle.record_failure(key)
        raise
    login_throttle.reset(key)
    return _start_session(response, db, request, account)


@router.post("/logout")
def logout(request: Request, response: Response, principal: CustomerPrincipal = Depends(require_customer), db: Session = Depends(get_db)) -> dict[str, bool]:
    revoke_session(db, principal.session)
    db.commit()
    clear_session_cookie(response, "customer")
    return {"logged_out": True}


@router.get("/session", response_model=SessionOut)
def session(request: Request, db: Session = Depends(get_db)) -> SessionOut:
    from app.deps import current_customer

    principal = current_customer(request, db)
    if principal is None:
        raise HTTPException(status_code=401, detail="Please sign in to continue")
    return SessionOut(profile=profile_out(principal.account), csrf_token=principal.session.csrf_token)


@router.get("/profile", response_model=ProfileOut)
def get_profile(principal: CustomerPrincipal = Depends(require_customer)) -> ProfileOut:
    return profile_out(principal.account)


@router.patch("/profile", response_model=ProfileOut)
def update_profile(body: ProfileUpdateIn, principal: CustomerPrincipal = Depends(require_customer), db: Session = Depends(get_db)) -> ProfileOut:
    fields = body.model_dump(exclude_unset=True)
    account = service.update_profile(
        db, principal.account,
        owner_name=fields.get("owner_name"), shop_name=fields.get("shop_name"),
        email=fields.get("email"), email_given="email" in fields,
    )
    return profile_out(account)


@router.post("/password")
def change_password(body: PasswordChangeIn, principal: CustomerPrincipal = Depends(require_customer), db: Session = Depends(get_db)) -> dict[str, int | bool]:
    others = service.change_password(
        db, principal.account, current=body.current_password, new=body.new_password,
        confirm=body.confirm_password, keep_session_id=principal.session.id,
    )
    return {"ok": True, "other_sessions_revoked": others}


@router.get("/orders", response_model=CustomerOrderPage)
def my_orders(
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    principal: CustomerPrincipal = Depends(require_customer),
    db: Session = Depends(get_db),
) -> CustomerOrderPage:
    rows, total = service.orders_for(db, principal.account.id, limit, offset)
    return CustomerOrderPage(
        items=[
            CustomerOrderSummary(
                id=str(o.id), order_number=o.order_number, status=o.status.value, created_at=o.created_at,
                item_count=o.item_count, total_units=o.total_units,
            )
            for o in rows
        ],
        total=total, limit=limit, offset=offset,
    )


@router.get("/orders/{order_id}", response_model=OrderConfirmationOut)
def my_order(order_id: UUID, principal: CustomerPrincipal = Depends(require_customer), db: Session = Depends(get_db)) -> OrderConfirmationOut:
    order = service.order_for_customer(db, principal.account.id, order_id)
    return to_confirmation(order, db)
