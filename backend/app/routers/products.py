from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas import (
    ProductDetailOut,
    ProductIn,
    ProductPage,
    ProductUpdate,
    VariantIn,
    VariantOut,
)
from app.services import products as product_service
from app.services import variants as variant_service

router = APIRouter(
    prefix="/api/admin/products",
    tags=["products"],
    dependencies=[Depends(require_admin)],
)


@router.get("", response_model=ProductPage)
def list_products(
    agency_id: UUID | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    subcategory_id: UUID | None = Query(default=None),
    brand_id: UUID | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    is_available: bool | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ProductPage:
    items, total = product_service.list_products(
        db,
        agency_id=agency_id,
        category_id=category_id,
        subcategory_id=subcategory_id,
        brand_id=brand_id,
        is_active=is_active,
        is_available=is_available,
        q=q,
        limit=limit,
        offset=offset,
    )
    return ProductPage(
        items=[product_service.product_out(p) for p in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=ProductDetailOut, status_code=201)
def create_product(body: ProductIn, db: Session = Depends(get_db)) -> ProductDetailOut:
    return product_service.product_detail_out(product_service.create_product(db, body))


@router.get("/{product_id}", response_model=ProductDetailOut)
def get_product(product_id: UUID, db: Session = Depends(get_db)) -> ProductDetailOut:
    return product_service.product_detail_out(product_service.load_product(db, product_id))


@router.patch("/{product_id}", response_model=ProductDetailOut)
def update_product(
    product_id: UUID, body: ProductUpdate, db: Session = Depends(get_db)
) -> ProductDetailOut:
    return product_service.product_detail_out(
        product_service.update_product(db, product_id, body)
    )


@router.delete("/{product_id}", status_code=204)
def delete_product(product_id: UUID, db: Session = Depends(get_db)):
    from fastapi import Response

    product_service.delete_product(db, product_id)
    return Response(status_code=204)


@router.post("/{product_id}/deactivate", response_model=ProductDetailOut)
def deactivate_product(product_id: UUID, db: Session = Depends(get_db)) -> ProductDetailOut:
    return product_service.product_detail_out(
        product_service.set_product_active(db, product_id, False)
    )


@router.post("/{product_id}/activate", response_model=ProductDetailOut)
def activate_product(product_id: UUID, db: Session = Depends(get_db)) -> ProductDetailOut:
    return product_service.product_detail_out(
        product_service.set_product_active(db, product_id, True)
    )


@router.get("/{product_id}/variants", response_model=list[VariantOut])
def list_variants(product_id: UUID, db: Session = Depends(get_db)) -> list[VariantOut]:
    return [VariantOut.model_validate(v) for v in variant_service.list_variants(db, product_id)]


@router.post("/{product_id}/variants", response_model=VariantOut, status_code=201)
def create_variant(product_id: UUID, body: VariantIn, db: Session = Depends(get_db)) -> VariantOut:
    return VariantOut.model_validate(variant_service.create_variant(db, product_id, body))
