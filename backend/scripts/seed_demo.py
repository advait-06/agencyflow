"""
Demo seed data. Not run automatically.

Creates the Fortune Oil Agency with one product and placeholder prices so the
admin screens and the upcoming customer site have something to show. Running it
twice does nothing the second time.

Run inside Docker:   docker compose exec api python -m scripts.seed_demo
Add sample orders:   docker compose exec api python -m scripts.seed_demo --orders
Run locally:         cd backend && python -m scripts.seed_demo [--orders]

Sample orders are placed through the real ordering service, then dated in the past
so the reports have a spread of days to show. Running the command again adds nothing.
"""

import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Agency, Category, Order, Product
from app.public_schemas import OrderSubmitIn
from app.schemas import AgencyIn, BrandIn, CategoryIn, ProductIn, VariantIn
from app.services import agencies, brands, categories, products, variants
from app.services.orders import submit_order
from app.services.common import slugify

DEMO_AGENCY_NAME = "Fortune Oil Agency"
DEMO_NOTE = "DEMO DATA. Prices are placeholders, not real prices. Replace before live use."

# (name, sell_as, pack contents, placeholder price)
DEMO_VARIANTS = [
    ("1 L pouch", "Box", "12 × 1 L pouches", "1200.00"),
    ("5 L jar", "Box", "4 × 5 L jars", "2100.00"),
    ("15 L tin", "Tin", "1 × 15 L tin", "3900.00"),
]


@dataclass(frozen=True)
class SeedResult:
    created: bool
    agency_id: UUID
    product_id: UUID | None


def _category(db: Session, name: str, parent_id: UUID | None) -> Category:
    stmt = select(Category).where(Category.name == name)
    stmt = stmt.where(Category.parent_id.is_(None) if parent_id is None else Category.parent_id == parent_id)
    existing = db.scalar(stmt)
    if existing is not None:
        return existing
    return categories.create_category(db, CategoryIn(name=name, parent_id=parent_id))


def seed(db: Session) -> SeedResult:
    existing = db.scalar(select(Agency).where(Agency.slug == slugify(DEMO_AGENCY_NAME)))
    if existing is not None:
        return SeedResult(created=False, agency_id=existing.id, product_id=None)

    agency = agencies.create_agency(
        db, AgencyIn(name=DEMO_AGENCY_NAME, description=DEMO_NOTE)
    )
    oils = _category(db, "Edible Oils", None)
    sunflower = _category(db, "Sunflower Oil", oils.id)
    brand = brands.create_brand(db, BrandIn(agency_id=agency.id, name="Fortune", description=DEMO_NOTE))
    product = products.create_product(
        db,
        ProductIn(
            agency_id=agency.id,
            category_id=oils.id,
            subcategory_id=sunflower.id,
            brand_id=brand.id,
            name="Fortune Sunflower Oil",
            description=DEMO_NOTE,
        ),
    )
    for index, (name, sell_as, pack, price) in enumerate(DEMO_VARIANTS):
        variants.create_variant(
            db,
            product.id,
            VariantIn(
                name=name,
                sell_as=sell_as,
                pack_contents=pack,
                unit_price=Decimal(price),
                sort_order=index,
            ),
        )
    return SeedResult(created=True, agency_id=agency.id, product_id=product.id)


# (request key, shop, mobile, days ago, [(variant name, selling units)])
DEMO_ORDERS = [
    ("demo-order-1", "Sharma General Stores", "9000000001", 12, [("1 L pouch", 5)]),
    ("demo-order-2", "Gupta Traders", "9000000002", 6, [("5 L jar", 2), ("1 L pouch", 1)]),
    ("demo-order-3", "Sharma General Stores", "9000000001", 1, [("15 L tin", 1)]),
    ("demo-order-4", "Lakshmi Provision Store", "9000000003", 3, [("1 L pouch", 2), ("15 L tin", 1)]),
]


def seed_demo_orders(db: Session) -> int:
    """Places the sample orders that are not already present. Returns how many were added."""
    agency = db.scalar(select(Agency).where(Agency.slug == slugify(DEMO_AGENCY_NAME)))
    if agency is None:
        raise RuntimeError("Run the demo seed first (without --orders).")
    product = db.scalar(
        select(Product).where(Product.agency_id == agency.id, Product.name == "Fortune Sunflower Oil")
    )
    by_name = {v.name: v.id for v in product.variants}

    added = 0
    for key, shop, mobile, days_ago, lines in DEMO_ORDERS:
        if db.scalar(select(Order.id).where(Order.client_request_id == key)) is not None:
            continue
        body = OrderSubmitIn(
            shop_name=shop,
            mobile=mobile,
            client_request_id=key,
            items=[{"variant_id": by_name[name], "quantity": qty} for name, qty in lines],
        )
        order = submit_order(db, body)
        order.created_at = datetime.now(timezone.utc) - timedelta(days=days_ago)
        db.commit()
        added += 1
    return added


def main() -> None:
    with_orders = "--orders" in sys.argv[1:]
    db = SessionLocal()
    try:
        result = seed(db)
        if result.created:
            print("Demo data created: Fortune Oil Agency with 3 placeholder variants.")
        else:
            print("Demo data already exists. Nothing changed.")
        if with_orders:
            added = seed_demo_orders(db)
            print(f"Sample orders added: {added}.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
