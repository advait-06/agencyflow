from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.services import reports as service

# Administrator only. These figures are internal and are never mounted on a public route.
router = APIRouter(prefix="/api/admin/reports", tags=["admin reports"], dependencies=[Depends(require_admin)])


@router.get("/summary")
def summary(date_from: date | None = None, date_to: date | None = None, db: Session = Depends(get_db)) -> dict:
    start, end = service.resolve_range(date_from, date_to)
    return service.summary(db, start, end)


@router.get("/sales-by-day")
def sales_by_day(date_from: date | None = None, date_to: date | None = None, db: Session = Depends(get_db)) -> dict:
    start, end = service.resolve_range(date_from, date_to)
    return {"date_from": start.isoformat(), "date_to": end.isoformat(), "days": service.sales_by_day(db, start, end)}


@router.get("/top-items")
def top_items(
    by: str = Query(default="product", pattern="^(product|variant)$"),
    limit: int = Query(default=10, ge=1, le=50),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
) -> dict:
    start, end = service.resolve_range(date_from, date_to)
    return {"by": by, "items": service.top_items(db, start, end, by, limit)}


@router.get("/agencies")
def agencies(date_from: date | None = None, date_to: date | None = None, db: Session = Depends(get_db)) -> dict:
    start, end = service.resolve_range(date_from, date_to)
    return service.agencies(db, start, end)


@router.get("/customers")
def customers(
    limit: int = Query(default=25, ge=1, le=100),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
) -> dict:
    start, end = service.resolve_range(date_from, date_to)
    return {"customers": service.customer_frequency(db, start, end, limit)}
