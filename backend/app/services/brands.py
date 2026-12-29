from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.errors import ConflictError, NotFoundError
from app.models import Agency, Brand, Product
from app.schemas import BrandIn, BrandUpdate
from app.services.common import slugify


def _unique_slug(db: Session, agency_id: UUID, base: str) -> str:
    candidate, suffix = base, 2
    while db.scalar(select(Brand.id).where(Brand.agency_id == agency_id, Brand.slug == candidate)) is not None:
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def get_brand(db: Session, brand_id: UUID) -> Brand:
    brand = db.get(Brand, brand_id)
    if brand is None:
        raise NotFoundError("Brand not found")
    return brand


def list_brands(
    db: Session, agency_id: UUID | None = None, include_inactive: bool = True,
    q: str | None = None, is_active: bool | None = None,
) -> list[Brand]:
    stmt = select(Brand).order_by(Brand.name)
    if agency_id is not None:
        stmt = stmt.where(Brand.agency_id == agency_id)
    if not include_inactive:
        stmt = stmt.where(Brand.is_active.is_(True))
    if is_active is not None:
        stmt = stmt.where(Brand.is_active.is_(is_active))
    if q and q.strip():
        needle = f"%{q.strip()}%"
        stmt = stmt.where(or_(Brand.name.ilike(needle), Brand.slug.ilike(needle)))
    return list(db.scalars(stmt))


def create_brand(db: Session, data: BrandIn) -> Brand:
    if db.get(Agency, data.agency_id) is None:
        raise NotFoundError("Agency not found")
    brand = Brand(
        agency_id=data.agency_id,
        name=data.name,
        slug=_unique_slug(db, data.agency_id, slugify(data.name)),
        description=data.description,
        logo_url=data.logo_url,
        is_active=data.is_active,
    )
    db.add(brand)
    db.commit()
    db.refresh(brand)
    return brand


def update_brand(db: Session, brand_id: UUID, data: BrandUpdate) -> Brand:
    brand = get_brand(db, brand_id)
    for field in data.model_fields_set:
        setattr(brand, field, getattr(data, field))
    db.commit()
    db.refresh(brand)
    return brand


def delete_brand(db: Session, brand_id: UUID) -> None:
    brand = get_brand(db, brand_id)
    if db.scalar(select(Product.id).where(Product.brand_id == brand.id).limit(1)):
        raise ConflictError("Products use this brand. Deactivate the brand instead of deleting it.")
    db.delete(brand)
    db.commit()
