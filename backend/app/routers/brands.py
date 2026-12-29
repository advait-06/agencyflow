from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas import BrandIn, BrandOut, BrandUpdate
from app.services import brands as service

router = APIRouter(prefix="/api/admin/brands", tags=["brands"], dependencies=[Depends(require_admin)])


@router.get("", response_model=list[BrandOut])
def list_brands(
    agency_id: UUID | None = Query(default=None),
    include_inactive: bool = Query(default=True),
    q: str | None = Query(default=None, max_length=100),
    is_active: bool | None = None,
    db: Session = Depends(get_db),
) -> list[BrandOut]:
    return [BrandOut.model_validate(b) for b in service.list_brands(db, agency_id, include_inactive, q, is_active)]


@router.post("", response_model=BrandOut, status_code=201)
def create_brand(body: BrandIn, db: Session = Depends(get_db)) -> BrandOut:
    return BrandOut.model_validate(service.create_brand(db, body))


@router.get("/{brand_id}", response_model=BrandOut)
def get_brand(brand_id: UUID, db: Session = Depends(get_db)) -> BrandOut:
    return BrandOut.model_validate(service.get_brand(db, brand_id))


@router.patch("/{brand_id}", response_model=BrandOut)
def update_brand(brand_id: UUID, body: BrandUpdate, db: Session = Depends(get_db)) -> BrandOut:
    return BrandOut.model_validate(service.update_brand(db, brand_id, body))


@router.delete("/{brand_id}", status_code=204)
def delete_brand(brand_id: UUID, db: Session = Depends(get_db)) -> Response:
    service.delete_brand(db, brand_id)
    return Response(status_code=204)
