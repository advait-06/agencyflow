"""
Customer-visible catalogue queries.

A product is visible only when its product, agency and category are active,
its subcategory (if any) is active, and it has at least one active variant.
Every public route goes through these rules, so deactivated items never leak.
"""

from collections import Counter
from uuid import UUID

from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.errors import NotFoundError
from app.models import Agency, Brand, Category, Product, ProductVariant
from app.public_schemas import (
    PublicAgencyDetail,
    PublicAgency,
    PublicBrand,
    PublicBrandRef,
    PublicAgencyRef,
    PublicCategory,
    PublicCategoryRef,
    PublicProductDetail,
    PublicProductSummary,
    PublicSubcategory,
    PublicVariant,
)

SubCategory = aliased(Category, name="subcategory")
ActiveVariant = aliased(ProductVariant, name="active_variant")


def _join_visibility(stmt):
    return (
        stmt.join(Agency, Product.agency_id == Agency.id)
        .join(Category, Product.category_id == Category.id)
        .outerjoin(SubCategory, Product.subcategory_id == SubCategory.id)
        .where(
            Product.is_active.is_(True),
            Agency.is_active.is_(True),
            Category.is_active.is_(True),
            or_(Product.subcategory_id.is_(None), SubCategory.is_active.is_(True)),
            exists().where(
                ActiveVariant.product_id == Product.id,
                ActiveVariant.is_active.is_(True),
            ),
        )
    )


def _with_relations(stmt):
    return stmt.options(
        selectinload(Product.agency),
        selectinload(Product.category),
        selectinload(Product.subcategory),
        selectinload(Product.brand),
        selectinload(Product.variants),
    )


def _visible_rows(db: Session, *conditions) -> list[Product]:
    stmt = _join_visibility(_with_relations(select(Product))).where(*conditions)
    return list(db.scalars(stmt).all())


def get_active_agency_by_slug(db: Session, slug: str) -> Agency:
    agency = db.scalar(select(Agency).where(Agency.slug == slug, Agency.is_active.is_(True)))
    if agency is None:
        raise NotFoundError("Agency not found")
    return agency


def get_active_category_by_slug(db: Session, slug: str) -> Category:
    category = db.scalar(select(Category).where(Category.slug == slug, Category.is_active.is_(True)))
    if category is None:
        raise NotFoundError("Category not found")
    return category


# ---------- serialisers ----------

def _variant_out(variant: ProductVariant) -> PublicVariant:
    return PublicVariant(
        id=variant.id,
        name=variant.name,
        sell_as=variant.sell_as,
        pack_contents=variant.pack_contents,
        unit_price=variant.unit_price,
        image_url=variant.image_url,
        is_available=variant.is_available,
    )


def _product_summary(product: Product) -> PublicProductSummary:
    variants = sorted(
        (v for v in product.variants if v.is_active),
        key=lambda v: (v.sort_order, v.name),
    )
    return PublicProductSummary(
        id=product.id,
        name=product.name,
        image_url=product.image_url,
        is_available=product.is_available,
        is_featured=product.is_featured,
        created_at=product.created_at,
        agency=PublicAgencyRef(
            id=product.agency.id,
            slug=product.agency.slug,
            name=product.agency.name,
            logo_url=product.agency.logo_url,
        ),
        brand=PublicBrandRef(id=product.brand.id, name=product.brand.name) if product.brand else None,
        category=PublicCategoryRef(id=product.category.id, slug=product.category.slug, name=product.category.name),
        subcategory=(
            PublicCategoryRef(id=product.subcategory.id, slug=product.subcategory.slug, name=product.subcategory.name)
            if product.subcategory
            else None
        ),
        variants=[_variant_out(v) for v in variants],
    )


# ---------- public queries ----------

def list_agencies(db: Session) -> list[PublicAgency]:
    rows = _visible_rows(db)
    counts = Counter(p.agency_id for p in rows)
    agencies = db.scalars(
        select(Agency).where(Agency.is_active.is_(True)).order_by(Agency.name)
    ).all()
    return [
        PublicAgency(
            id=a.id, slug=a.slug, name=a.name, description=a.description,
            logo_url=a.logo_url, product_count=counts.get(a.id, 0),
        )
        for a in agencies
    ]


def _category_tree(rows: list[Product], db: Session) -> list[PublicCategory]:
    """Top-level categories and their subcategories, counting visible products."""
    top_counts: Counter = Counter()
    sub_counts: Counter = Counter()
    for p in rows:
        top_counts[p.category_id] += 1
        if p.subcategory_id:
            sub_counts[p.subcategory_id] += 1

    if not top_counts:
        return []
    top_levels = db.scalars(
        select(Category)
        .where(Category.id.in_(list(top_counts)), Category.is_active.is_(True))
        .order_by(Category.sort_order, Category.name)
    ).all()
    children = db.scalars(
        select(Category)
        .where(Category.parent_id.in_([c.id for c in top_levels]), Category.is_active.is_(True))
        .order_by(Category.sort_order, Category.name)
    ).all()
    result = []
    for top in top_levels:
        subs = [
            PublicSubcategory(id=c.id, slug=c.slug, name=c.name, product_count=sub_counts.get(c.id, 0))
            for c in children
            if c.parent_id == top.id and sub_counts.get(c.id, 0) > 0
        ]
        result.append(
            PublicCategory(
                id=top.id, slug=top.slug, name=top.name,
                product_count=top_counts[top.id], subcategories=subs,
            )
        )
    return result


def list_categories(db: Session) -> list[PublicCategory]:
    return _category_tree(_visible_rows(db), db)


def list_brands(db: Session, agency_slug: str | None = None) -> list[PublicBrand]:
    conditions = []
    if agency_slug:
        conditions.append(Agency.slug == agency_slug)
    rows = _visible_rows(db, *conditions)
    counts = Counter(p.brand_id for p in rows if p.brand_id)
    if not counts:
        return []
    brands = db.scalars(
        select(Brand).join(Agency, Brand.agency_id == Agency.id)
        .where(Brand.id.in_(list(counts)), Brand.is_active.is_(True))
        .order_by(Brand.name)
    ).all()
    result = []
    for b in brands:
        agency = db.get(Agency, b.agency_id)
        result.append(
            PublicBrand(
                id=b.id, agency_id=agency.id, agency_slug=agency.slug, agency_name=agency.name,
                name=b.name, logo_url=b.logo_url, product_count=counts[b.id],
            )
        )
    return result


def get_agency_detail(db: Session, slug: str) -> PublicAgencyDetail:
    agency = get_active_agency_by_slug(db, slug)
    rows = _visible_rows(db, Product.agency_id == agency.id)
    brand_counts = Counter(p.brand_id for p in rows if p.brand_id)
    brands = []
    if brand_counts:
        for b in db.scalars(select(Brand).where(Brand.id.in_(list(brand_counts)), Brand.is_active.is_(True)).order_by(Brand.name)):
            brands.append(
                PublicBrand(
                    id=b.id, agency_id=agency.id, agency_slug=agency.slug, agency_name=agency.name,
                    name=b.name, logo_url=b.logo_url, product_count=brand_counts[b.id],
                )
            )
    return PublicAgencyDetail(
        id=agency.id, slug=agency.slug, name=agency.name, description=agency.description,
        logo_url=agency.logo_url, product_count=len(rows),
        brands=brands, categories=_category_tree(rows, db),
    )


def _product_conditions(
    *,
    q: str | None,
    agency_slug: str | None,
    category_slug: str | None,
    subcategory_slug: str | None,
    brand_id: UUID | None,
    featured: bool | None,
    in_stock: bool | None,
    db: Session,
) -> list:
    conditions = []
    if q:
        needle = q.strip()
        brand_match = select(Brand.id).where(Brand.id == Product.brand_id, Brand.name.icontains(needle, autoescape=True)).exists()
        conditions.append(or_(Product.name.icontains(needle, autoescape=True), brand_match))
    if agency_slug:
        conditions.append(Product.agency_id == get_active_agency_by_slug(db, agency_slug).id)
    if category_slug:
        category = get_active_category_by_slug(db, category_slug)
        conditions.append(or_(Product.category_id == category.id, Product.subcategory_id == category.id))
    if subcategory_slug:
        sub = get_active_category_by_slug(db, subcategory_slug)
        conditions.append(Product.subcategory_id == sub.id)
    if brand_id:
        conditions.append(Product.brand_id == brand_id)
    if featured:
        conditions.append(Product.is_featured.is_(True))
    if in_stock:
        conditions.append(Product.is_available.is_(True))
    return conditions


def list_products(
    db: Session,
    *,
    q: str | None = None,
    agency_slug: str | None = None,
    category_slug: str | None = None,
    subcategory_slug: str | None = None,
    brand_id: UUID | None = None,
    featured: bool | None = None,
    in_stock: bool | None = None,
    sort: str = "newest",
    limit: int = 24,
    offset: int = 0,
) -> tuple[list[PublicProductSummary], int]:
    conditions = _product_conditions(
        q=q, agency_slug=agency_slug, category_slug=category_slug,
        subcategory_slug=subcategory_slug, brand_id=brand_id,
        featured=featured, in_stock=in_stock, db=db,
    )
    base = _join_visibility(select(Product)).where(*conditions)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0

    order = (Product.name.asc(), Product.id) if sort == "name" else (Product.created_at.desc(), Product.id)
    stmt = _with_relations(base).order_by(*order).limit(limit).offset(offset)
    products = db.scalars(stmt).all()
    return [_product_summary(p) for p in products], int(total)


def get_product_detail(db: Session, product_id: UUID) -> PublicProductDetail:
    stmt = _with_relations(_join_visibility(select(Product)).where(Product.id == product_id))
    product = db.scalar(stmt)
    if product is None:
        raise NotFoundError("Product not found")
    summary = _product_summary(product)
    return PublicProductDetail(**summary.model_dump(), description=product.description)
