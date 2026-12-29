from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.errors import BusinessRuleError, NotFoundError
from app.models import Agency, Brand, Category, Product
from app.schemas import ProductDetailOut, ProductIn, ProductOut, VariantOut, ProductUpdate

PLACEMENT_FIELDS = frozenset({"agency_id", "category_id", "subcategory_id", "brand_id"})


def _with_relations(stmt):
    return stmt.options(
        selectinload(Product.agency),
        selectinload(Product.category),
        selectinload(Product.subcategory),
        selectinload(Product.brand),
        selectinload(Product.variants),
    )


def load_product(db: Session, product_id: UUID) -> Product:
    """Re-read a product with its relations, bypassing stale session state."""
    stmt = _with_relations(select(Product).where(Product.id == product_id)).execution_options(
        populate_existing=True
    )
    product = db.scalar(stmt)
    if product is None:
        raise NotFoundError("Product not found")
    return product


def product_out(product: Product) -> ProductOut:
    return ProductOut(
        id=product.id,
        agency_id=product.agency_id,
        agency_name=product.agency.name,
        category_id=product.category_id,
        category_name=product.category.name,
        subcategory_id=product.subcategory_id,
        subcategory_name=product.subcategory.name if product.subcategory else None,
        brand_id=product.brand_id,
        brand_name=product.brand.name if product.brand else None,
        name=product.name,
        description=product.description,
        image_url=product.image_url,
        is_active=product.is_active,
        is_available=product.is_available,
        is_featured=product.is_featured,
        variant_count=len(product.variants),
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def product_detail_out(product: Product) -> ProductDetailOut:
    base = product_out(product).model_dump()
    variants = [VariantOut.model_validate(v) for v in product.variants]
    return ProductDetailOut(**base, variants=variants)


def _validate_placement(
    db: Session,
    agency_id: UUID,
    category_id: UUID,
    subcategory_id: UUID | None,
    brand_id: UUID | None,
) -> None:
    agency = db.get(Agency, agency_id)
    if agency is None:
        raise NotFoundError("Agency not found")
    if not agency.is_active:
        raise BusinessRuleError("Agency is inactive. Reactivate it before assigning products.")

    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found")
    if category.parent_id is not None:
        raise BusinessRuleError(
            "Products must sit in a top-level category. Use subcategory_id for the subcategory."
        )
    if not category.is_active:
        raise BusinessRuleError("Category is inactive")

    if subcategory_id is not None:
        subcategory = db.get(Category, subcategory_id)
        if subcategory is None:
            raise NotFoundError("Subcategory not found")
        if subcategory.parent_id != category.id:
            raise BusinessRuleError("Subcategory does not belong to the selected category")
        if not subcategory.is_active:
            raise BusinessRuleError("Subcategory is inactive")

    if brand_id is not None:
        brand = db.get(Brand, brand_id)
        if brand is None:
            raise NotFoundError("Brand not found")
        if brand.agency_id != agency_id:
            raise BusinessRuleError("Brand belongs to a different agency")
        if not brand.is_active:
            raise BusinessRuleError("Brand is inactive")


def create_product(db: Session, data: ProductIn) -> Product:
    _validate_placement(db, data.agency_id, data.category_id, data.subcategory_id, data.brand_id)
    product = Product(
        agency_id=data.agency_id,
        category_id=data.category_id,
        subcategory_id=data.subcategory_id,
        brand_id=data.brand_id,
        name=data.name,
        description=data.description,
        image_url=data.image_url,
        is_active=data.is_active,
        is_available=data.is_available,
        is_featured=data.is_featured,
    )
    db.add(product)
    db.commit()
    return load_product(db, product.id)


def update_product(db: Session, product_id: UUID, data: ProductUpdate) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")

    fs = data.model_fields_set
    agency_id = data.agency_id if "agency_id" in fs else product.agency_id
    category_id = data.category_id if "category_id" in fs else product.category_id

    if "subcategory_id" in fs:
        subcategory_id = data.subcategory_id
    elif "category_id" in fs:
        subcategory_id = None  # the old subcategory belongs to the old category
    else:
        subcategory_id = product.subcategory_id

    if "brand_id" in fs:
        brand_id = data.brand_id
    elif "agency_id" in fs and agency_id != product.agency_id:
        brand_id = None  # brands belong to one agency
    else:
        brand_id = product.brand_id

    old_placement = (product.agency_id, product.category_id, product.subcategory_id, product.brand_id)
    new_placement = (agency_id, category_id, subcategory_id, brand_id)
    if new_placement != old_placement:
        _validate_placement(db, agency_id, category_id, subcategory_id, brand_id)

    for field in fs - PLACEMENT_FIELDS:
        setattr(product, field, getattr(data, field))
    product.agency_id = agency_id
    product.category_id = category_id
    product.subcategory_id = subcategory_id
    product.brand_id = brand_id

    db.commit()
    return load_product(db, product_id)


def set_product_active(db: Session, product_id: UUID, active: bool) -> Product:
    """Deactivate or reactivate. Rows and historical order items are never deleted."""
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    product.is_active = active
    db.commit()
    return load_product(db, product_id)


def list_products(
    db: Session,
    *,
    agency_id: UUID | None = None,
    category_id: UUID | None = None,
    subcategory_id: UUID | None = None,
    brand_id: UUID | None = None,
    is_active: bool | None = None,
    is_available: bool | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Product], int]:
    conditions = []
    if agency_id is not None:
        conditions.append(Product.agency_id == agency_id)
    if category_id is not None:
        conditions.append(Product.category_id == category_id)
    if subcategory_id is not None:
        conditions.append(Product.subcategory_id == subcategory_id)
    if brand_id is not None:
        conditions.append(Product.brand_id == brand_id)
    if is_active is not None:
        conditions.append(Product.is_active.is_(is_active))
    if is_available is not None:
        conditions.append(Product.is_available.is_(is_available))
    if q:
        conditions.append(Product.name.icontains(q.strip(), autoescape=True))

    total = db.scalar(select(func.count(Product.id)).where(*conditions))
    stmt = (
        _with_relations(select(Product).where(*conditions))
        .order_by(Product.name, Product.id)
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt).all()), int(total or 0)


def delete_product(db: Session, product_id: UUID) -> None:
    """Permanent removal only when no order and no price history refers to the product."""
    from sqlalchemy import select as _select

    from app.errors import ConflictError as _Conflict
    from app.models import OrderItem as _OrderItem
    from app.models import PriceAuditLog as _Audit

    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError("Product not found")
    variant_ids = [v.id for v in product.variants]
    if db.scalar(_select(_OrderItem.id).where(_OrderItem.product_id == product.id).limit(1)):
        raise _Conflict("Customers have ordered this product. Deactivate it instead of deleting it.")
    if variant_ids and db.scalar(_select(_Audit.id).where(_Audit.variant_id.in_(variant_ids)).limit(1)):
        raise _Conflict("This product has price history. Deactivate it instead of deleting it.")
    for variant in product.variants:
        db.delete(variant)
    db.delete(product)
    db.commit()
