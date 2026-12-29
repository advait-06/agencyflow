from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.services.visibility import show_total
from app.public_schemas import (
    PublicAgency,
    PublicAgencyDetail,
    PublicBrand,
    PublicCategory,
    PublicProductDetail,
    PublicProductPage,
    StoreConfigOut,
)
from app.services import catalog

# Public, read-only, and limited to visible data. Admin data never comes from here.
router = APIRouter(prefix="/api/catalog", tags=["catalog (public)"])


@router.get("/config", response_model=StoreConfigOut)
def store_config(db: Session = Depends(get_db)) -> StoreConfigOut:
    settings = get_settings()
    return StoreConfigOut(
        show_order_total=show_total(db),
        store_name=settings.store_name,
        platform_name=settings.platform_name,
        currency=settings.currency,
        whatsapp_number=settings.whatsapp_share_number or None,
        password_reset_available=False,  # no SMS, WhatsApp or e-mail provider is configured
    )


@router.get("/agencies", response_model=list[PublicAgency])
def list_agencies(db: Session = Depends(get_db)) -> list[PublicAgency]:
    return catalog.list_agencies(db)


@router.get("/agencies/{slug}", response_model=PublicAgencyDetail)
def agency_detail(slug: str, db: Session = Depends(get_db)) -> PublicAgencyDetail:
    return catalog.get_agency_detail(db, slug)


@router.get("/categories", response_model=list[PublicCategory])
def list_categories(db: Session = Depends(get_db)) -> list[PublicCategory]:
    return catalog.list_categories(db)


@router.get("/brands", response_model=list[PublicBrand])
def list_brands(agency_slug: str | None = Query(default=None, max_length=80), db: Session = Depends(get_db)) -> list[PublicBrand]:
    return catalog.list_brands(db, agency_slug)


@router.get("/products", response_model=PublicProductPage)
def list_products(
    q: str | None = Query(default=None, max_length=100),
    agency_slug: str | None = Query(default=None, max_length=80),
    category_slug: str | None = Query(default=None, max_length=120),
    subcategory_slug: str | None = Query(default=None, max_length=120),
    brand_id: UUID | None = None,
    featured: bool | None = None,
    in_stock: bool | None = None,
    sort: str = Query(default="newest", pattern="^(newest|name)$"),
    limit: int = Query(default=24, ge=1, le=60),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PublicProductPage:
    items, total = catalog.list_products(
        db, q=q, agency_slug=agency_slug, category_slug=category_slug,
        subcategory_slug=subcategory_slug, brand_id=brand_id, featured=featured,
        in_stock=in_stock, sort=sort, limit=limit, offset=offset,
    )
    return PublicProductPage(items=items, total=total, limit=limit, offset=offset)


@router.get("/products/{product_id}", response_model=PublicProductDetail)
def product_detail(product_id: UUID, db: Session = Depends(get_db)) -> PublicProductDetail:
    return catalog.get_product_detail(db, product_id)
