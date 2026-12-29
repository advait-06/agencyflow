from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.errors import BusinessRuleError, ConflictError, NotFoundError
from app.models import Category, Product
from app.schemas import CategoryIn, CategoryUpdate
from app.services.common import slugify, unique_slug


def list_categories(db: Session, q: str | None = None, is_active: bool | None = None) -> list[Category]:
    stmt = select(Category).order_by(Category.sort_order, Category.name)
    if q and q.strip():
        needle = f"%{q.strip()}%"
        stmt = stmt.where(or_(Category.name.ilike(needle), Category.slug.ilike(needle)))
    if is_active is not None:
        stmt = stmt.where(Category.is_active.is_(is_active))
    return list(db.scalars(stmt))


def get_category(db: Session, category_id: UUID) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found")
    return category


def _check_parent(db: Session, category_id: UUID | None, parent_id: UUID | None) -> None:
    """Keep the tree two levels deep: category, then subcategory. No cycles."""
    if parent_id is None:
        return
    if category_id is not None and parent_id == category_id:
        raise BusinessRuleError("A category cannot be its own parent")

    parent = db.get(Category, parent_id)
    if parent is None:
        raise NotFoundError("Parent category not found")
    if parent.parent_id is not None:
        raise BusinessRuleError("Subcategories can only be one level deep")

    if category_id is not None:
        has_children = db.scalar(select(Category.id).where(Category.parent_id == category_id).limit(1))
        if has_children is not None:
            raise BusinessRuleError("This category has subcategories, so it cannot become a subcategory")


def create_category(db: Session, data: CategoryIn) -> Category:
    _check_parent(db, None, data.parent_id)
    category = Category(
        slug=unique_slug(db, Category, slugify(data.name)),
        name=data.name,
        description=data.description,
        parent_id=data.parent_id,
        sort_order=data.sort_order,
        is_active=data.is_active,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


def update_category(db: Session, category_id: UUID, data: CategoryUpdate) -> Category:
    category = get_category(db, category_id)
    if "parent_id" in data.model_fields_set:
        _check_parent(db, category.id, data.parent_id)
    for field in data.model_fields_set:
        setattr(category, field, getattr(data, field))
    db.commit()
    db.refresh(category)
    return category


def delete_category(db: Session, category_id: UUID) -> None:
    category = get_category(db, category_id)
    if db.scalar(select(Category.id).where(Category.parent_id == category.id).limit(1)):
        raise ConflictError("This category has subcategories. Delete or move them first, or deactivate it.")
    if db.scalar(select(Product.id).where(or_(Product.category_id == category.id, Product.subcategory_id == category.id)).limit(1)):
        raise ConflictError("Products use this category. Deactivate it instead of deleting it.")
    db.delete(category)
    db.commit()
