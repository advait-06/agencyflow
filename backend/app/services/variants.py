from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import BusinessRuleError, ConflictError, NotFoundError
from app.models import PriceAuditLog, Product, ProductVariant
from app.schemas import VariantIn, VariantUpdate

# The app has one administrator, so every audit entry is attributed to this actor.
ADMIN_ACTOR = "admin"


def get_variant(db: Session, variant_id: UUID) -> ProductVariant:
    variant = db.get(ProductVariant, variant_id)
    if variant is None:
        raise NotFoundError("Variant not found")
    return variant


def list_variants(db: Session, product_id: UUID) -> list[ProductVariant]:
    if db.get(Product, product_id) is None:
        raise NotFoundError("Product not found")
    stmt = (
        select(ProductVariant)
        .where(ProductVariant.product_id == product_id)
        .order_by(ProductVariant.sort_order, ProductVariant.name)
    )
    return list(db.scalars(stmt))


def _ensure_unique_name(
    db: Session, product_id: UUID, name: str, exclude_id: UUID | None = None
) -> None:
    stmt = select(ProductVariant.id).where(
        ProductVariant.product_id == product_id, ProductVariant.name == name
    )
    if exclude_id is not None:
        stmt = stmt.where(ProductVariant.id != exclude_id)
    if db.scalar(stmt.limit(1)) is not None:
        raise ConflictError("A variant with this name already exists for this product")


def _check_individual_units(
    allow: bool, unit_name: str | None, unit_price: Decimal | None
) -> None:
    if allow and (not unit_name or unit_price is None):
        raise BusinessRuleError(
            "Selling single pieces needs an individual unit name and an individual unit price"
        )


def create_variant(db: Session, product_id: UUID, data: VariantIn) -> ProductVariant:
    if db.get(Product, product_id) is None:
        raise NotFoundError("Product not found")
    _ensure_unique_name(db, product_id, data.name)
    _check_individual_units(
        data.allow_individual_units, data.individual_unit_name, data.individual_unit_price
    )
    variant = ProductVariant(product_id=product_id, **data.model_dump())
    db.add(variant)
    db.commit()
    db.refresh(variant)
    return variant


def update_variant(db: Session, variant_id: UUID, data: VariantUpdate) -> ProductVariant:
    variant = get_variant(db, variant_id)
    fs = data.model_fields_set

    new_name = data.name if "name" in fs else variant.name
    if new_name != variant.name:
        _ensure_unique_name(db, variant.product_id, new_name, exclude_id=variant.id)

    new_allow = data.allow_individual_units if "allow_individual_units" in fs else variant.allow_individual_units
    new_unit_name = data.individual_unit_name if "individual_unit_name" in fs else variant.individual_unit_name
    new_unit_price = data.individual_unit_price if "individual_unit_price" in fs else variant.individual_unit_price
    _check_individual_units(new_allow, new_unit_name, new_unit_price)

    old_price = variant.unit_price
    if "unit_price" in fs and data.unit_price != old_price:
        db.add(
            PriceAuditLog(
                variant_id=variant.id,
                old_price=old_price,
                new_price=data.unit_price,
                changed_by=ADMIN_ACTOR,
            )
        )

    for field in fs:
        setattr(variant, field, getattr(data, field))
    db.commit()
    db.refresh(variant)
    return variant


def list_price_history(db: Session, variant_id: UUID) -> list[PriceAuditLog]:
    get_variant(db, variant_id)
    stmt = (
        select(PriceAuditLog)
        .where(PriceAuditLog.variant_id == variant_id)
        .order_by(PriceAuditLog.changed_at.desc(), PriceAuditLog.id.desc())
    )
    return list(db.scalars(stmt))


def delete_variant(db: Session, variant_id: UUID) -> None:
    from sqlalchemy import select as _select

    from app.errors import ConflictError as _Conflict
    from app.models import OrderItem as _OrderItem

    variant = get_variant(db, variant_id)
    if db.scalar(_select(_OrderItem.id).where(_OrderItem.variant_id == variant.id).limit(1)):
        raise _Conflict("Customers have ordered this size. Deactivate it instead of deleting it.")
    if db.scalar(_select(PriceAuditLog.id).where(PriceAuditLog.variant_id == variant.id).limit(1)):
        raise _Conflict("This size has price history. Deactivate it instead of deleting it.")
    db.delete(variant)
    db.commit()


def list_all_variants(db: Session, *, q: str | None, product_id: UUID | None, is_active: bool | None, limit: int, offset: int):
    """Every variant across products, for the Product Variants page. Returns (rows, total)."""
    from sqlalchemy import func, or_

    from app.models import Agency

    conditions = []
    if product_id is not None:
        conditions.append(ProductVariant.product_id == product_id)
    if is_active is not None:
        conditions.append(ProductVariant.is_active.is_(is_active))
    if q and q.strip():
        needle = f"%{q.strip()}%"
        conditions.append(or_(ProductVariant.name.ilike(needle), ProductVariant.pack_contents.ilike(needle), Product.name.ilike(needle)))
    base = select(ProductVariant, Product, Agency).join(Product, ProductVariant.product_id == Product.id).join(
        Agency, Product.agency_id == Agency.id
    ).where(*conditions)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.execute(base.order_by(Product.name, ProductVariant.sort_order, ProductVariant.name).limit(limit).offset(offset)).all()
    return rows, int(total)
