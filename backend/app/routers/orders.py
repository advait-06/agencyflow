from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import CustomerPrincipal, optional_customer
from app.public_schemas import OrderConfirmationOut, OrderSubmitIn
from app.ratelimit import order_submit_limiter
from app.services import orders as service

# Public order endpoints. No login: customers identify themselves with shop name and mobile.
router = APIRouter(prefix="/api/orders", tags=["orders (public)"])


@router.post("", response_model=OrderConfirmationOut, status_code=201)
def submit_order(
    body: OrderSubmitIn,
    request: Request,
    principal: CustomerPrincipal | None = Depends(optional_customer),
    db: Session = Depends(get_db),
) -> OrderConfirmationOut:
    client = request.client.host if request.client else "unknown"
    if not order_submit_limiter.allow(client):
        raise HTTPException(status_code=429, detail="Too many orders from this connection. Please wait a few minutes.")
    if principal is not None and body.mobile != principal.customer.mobile_normalized:
        # A signed-in customer can only order for the mobile number on their account.
        raise HTTPException(status_code=403, detail="Signed-in customers must order with their registered mobile number")
    order = service.submit_order(db, body, principal.account.id if principal else None)
    return service.to_confirmation(order, db)


@router.get("/lookup", response_model=OrderConfirmationOut)
def lookup_order(
    order_number: str = Query(min_length=4, max_length=20),
    mobile: str = Query(min_length=10, max_length=20),
    db: Session = Depends(get_db),
) -> OrderConfirmationOut:
    return service.to_confirmation(service.lookup_order(db, order_number, mobile), db)
