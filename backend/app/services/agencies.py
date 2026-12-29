from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.errors import ConflictError, NotFoundError
from app.models import Agency, Brand, Product
from app.schemas import AgencyIn, AgencyUpdate
from app.services.common import slugify, unique_slug


def list_agencies(db: Session, q: str | None = None, is_active: bool | None = None) -> list[Agency]:
    stmt = select(Agency).order_by(Agency.name)
    if q and q.strip():
        needle = f"%{q.strip()}%"
        stmt = stmt.where(or_(Agency.name.ilike(needle), Agency.slug.ilike(needle)))
    if is_active is not None:
        stmt = stmt.where(Agency.is_active.is_(is_active))
    return list(db.scalars(stmt))


def get_agency(db: Session, agency_id: UUID) -> Agency:
    agency = db.get(Agency, agency_id)
    if agency is None:
        raise NotFoundError("Agency not found")
    return agency


def create_agency(db: Session, data: AgencyIn) -> Agency:
    agency = Agency(
        slug=unique_slug(db, Agency, slugify(data.name)),
        name=data.name,
        description=data.description,
        logo_url=data.logo_url,
        is_active=data.is_active,
    )
    db.add(agency)
    db.commit()
    db.refresh(agency)
    return agency


def update_agency(db: Session, agency_id: UUID, data: AgencyUpdate) -> Agency:
    agency = get_agency(db, agency_id)
    for field in data.model_fields_set:
        setattr(agency, field, getattr(data, field))
    db.commit()
    db.refresh(agency)
    return agency


def delete_agency(db: Session, agency_id: UUID) -> None:
    """Permanent removal, only when nothing refers to the agency. Otherwise deactivate it."""
    agency = get_agency(db, agency_id)
    if db.scalar(select(Product.id).where(Product.agency_id == agency.id).limit(1)) or db.scalar(
        select(Brand.id).where(Brand.agency_id == agency.id).limit(1)
    ):
        raise ConflictError("This agency has products or brands. Deactivate it instead of deleting it.")
    db.delete(agency)
    db.commit()
