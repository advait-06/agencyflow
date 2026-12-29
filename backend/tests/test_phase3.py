import uuid
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.db import SessionLocal
from app.main import app
from app.models import Customer, Order, OrderItem, Product
from scripts.seed_demo import seed
from tests.conftest import admin_headers


# ---------- helpers ----------

def make_agency(client, h, name="Fortune Oil Agency", **extra):
    r = client.post("/api/admin/agencies", json={"name": name, **extra}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def make_category(client, h, name, parent_id=None):
    body = {"name": name}
    if parent_id:
        body["parent_id"] = parent_id
    r = client.post("/api/admin/categories", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def make_brand(client, h, agency_id, name="Fortune"):
    r = client.post("/api/admin/brands", json={"agency_id": agency_id, "name": name}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def make_product(client, h, agency_id, category_id, name="Fortune Sunflower Oil", **extra):
    body = {"agency_id": agency_id, "category_id": category_id, "name": name, **extra}
    r = client.post("/api/admin/products", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def make_variant(client, h, product_id, name="1 L pouch", price="1200.00", **extra):
    body = {
        "name": name,
        "sell_as": "Box",
        "pack_contents": "12 × 1 L pouches",
        "unit_price": price,
        **extra,
    }
    r = client.post(f"/api/admin/products/{product_id}/variants", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture
def world(client):
    """An admin session, one agency, one top-level category, one subcategory, one brand."""
    h = admin_headers(client)
    agency = make_agency(client, h)
    oils = make_category(client, h, "Edible Oils")
    sunflower = make_category(client, h, "Sunflower Oil", parent_id=oils["id"])
    brand = make_brand(client, h, agency["id"])
    return {"h": h, "agency": agency, "oils": oils, "sunflower": sunflower, "brand": brand}


# ---------- brands ----------

def test_brand_slugs_are_unique_per_agency_only(client, world):
    h = world["h"]
    other = make_agency(client, h, name="Agency Two")
    # The fixture already created "Fortune" (slug "fortune") for the first agency.
    assert world["brand"]["slug"] == "fortune"
    same_name_there = make_brand(client, h, other["id"], name="Fortune")
    assert same_name_there["slug"] == "fortune"  # slugs are unique per agency, not globally
    second_here = make_brand(client, h, world["agency"]["id"], name="Fortune")
    assert second_here["slug"] == "fortune-2"


def test_brand_must_belong_to_existing_agency_and_can_be_deactivated(client, world):
    h = world["h"]
    missing = client.post("/api/admin/brands", json={"agency_id": str(uuid.uuid4()), "name": "Ghost"}, headers=h)
    assert missing.status_code == 404
    r = client.patch(f"/api/admin/brands/{world['brand']['id']}", json={"is_active": False}, headers=h)
    assert r.status_code == 200 and r.json()["is_active"] is False


# ---------- product creation, editing, listing ----------

def test_product_creation_records_agency_category_and_brand(client, world):
    p = make_product(
        client, world["h"], world["agency"]["id"], world["oils"]["id"],
        subcategory_id=world["sunflower"]["id"], brand_id=world["brand"]["id"],
        description="Refined sunflower oil",
    )
    assert p["agency_name"] == "Fortune Oil Agency"
    assert p["category_name"] == "Edible Oils"
    assert p["subcategory_name"] == "Sunflower Oil"
    assert p["brand_name"] == "Fortune"
    assert p["variant_count"] == 0
    assert p["is_active"] is True and p["is_available"] is True and p["is_featured"] is False


def test_product_requires_an_existing_active_agency(client, world):
    h = world["h"]
    missing = client.post(
        "/api/admin/products",
        json={"agency_id": str(uuid.uuid4()), "category_id": world["oils"]["id"], "name": "Oil"},
        headers=h,
    )
    assert missing.status_code == 404

    client.patch(f"/api/admin/agencies/{world['agency']['id']}", json={"is_active": False}, headers=h)
    inactive = client.post(
        "/api/admin/products",
        json={"agency_id": world["agency"]["id"], "category_id": world["oils"]["id"], "name": "Oil"},
        headers=h,
    )
    assert inactive.status_code == 422


def test_product_edit_changes_only_supplied_fields(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"], description="old")
    r = client.patch(f"/api/admin/products/{p['id']}", json={"name": "Fortune Sunflower Oil 2", "is_featured": True}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["name"] == "Fortune Sunflower Oil 2"
    assert body["is_featured"] is True
    assert body["description"] == "old"
    assert body["agency_id"] == world["agency"]["id"]


def test_product_edit_rejects_null_required_fields(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    for body in ({"name": None}, {"agency_id": None}, {"is_active": None}):
        r = client.patch(f"/api/admin/products/{p['id']}", json=body, headers=h)
        assert r.status_code == 422, body


def test_identical_product_names_from_different_agencies_stay_separate(client, world):
    h = world["h"]
    other = make_agency(client, h, name="Agency Two")
    other_cat = make_category(client, h, "Cooking Oils")
    a = make_product(client, h, world["agency"]["id"], world["oils"]["id"], name="Sunflower Oil")
    b = make_product(client, h, other["id"], other_cat["id"], name="Sunflower Oil")
    assert a["id"] != b["id"]
    listed = client.get(f"/api/admin/products?q=sunflower&agency_id={other['id']}", headers=h).json()
    assert [item["id"] for item in listed["items"]] == [b["id"]]


def test_product_listing_filters_and_pagination(client, world):
    h = world["h"]
    for i in range(3):
        make_product(client, h, world["agency"]["id"], world["oils"]["id"], name=f"Oil {i:02d}")
    page = client.get("/api/admin/products?limit=2&offset=0", headers=h).json()
    assert page["total"] == 3 and len(page["items"]) == 2
    second = client.get("/api/admin/products?limit=2&offset=2", headers=h).json()
    assert len(second["items"]) == 1
    by_name = client.get("/api/admin/products?q=oil 01", headers=h).json()
    assert by_name["total"] == 1


# ---------- agency, category and subcategory assignment ----------

def test_subcategory_must_belong_to_the_chosen_category(client, world):
    h = world["h"]
    rice = make_category(client, h, "Rice & Grains")
    r = client.post(
        "/api/admin/products",
        json={
            "agency_id": world["agency"]["id"],
            "category_id": rice["id"],
            "subcategory_id": world["sunflower"]["id"],
            "name": "Mismatch",
        },
        headers=h,
    )
    assert r.status_code == 422


def test_product_cannot_be_placed_directly_in_a_subcategory(client, world):
    h = world["h"]
    r = client.post(
        "/api/admin/products",
        json={"agency_id": world["agency"]["id"], "category_id": world["sunflower"]["id"], "name": "Oil"},
        headers=h,
    )
    assert r.status_code == 422


def test_brand_from_another_agency_is_rejected(client, world):
    h = world["h"]
    other = make_agency(client, h, name="Agency Two")
    foreign_brand = make_brand(client, h, other["id"], name="Saffola")
    r = client.post(
        "/api/admin/products",
        json={"agency_id": world["agency"]["id"], "category_id": world["oils"]["id"],
              "brand_id": foreign_brand["id"], "name": "Oil"},
        headers=h,
    )
    assert r.status_code == 422


def test_changing_category_clears_subcategory_and_changing_agency_clears_brand(client, world):
    h = world["h"]
    p = make_product(
        client, h, world["agency"]["id"], world["oils"]["id"],
        subcategory_id=world["sunflower"]["id"], brand_id=world["brand"]["id"],
    )
    rice = make_category(client, h, "Rice & Grains")
    moved = client.patch(f"/api/admin/products/{p['id']}", json={"category_id": rice["id"]}, headers=h).json()
    assert moved["category_name"] == "Rice & Grains"
    assert moved["subcategory_id"] is None
    assert moved["brand_id"] == world["brand"]["id"]

    other = make_agency(client, h, name="Agency Two")
    switched = client.patch(f"/api/admin/products/{p['id']}", json={"agency_id": other["id"]}, headers=h).json()
    assert switched["agency_name"] == "Agency Two"
    assert switched["brand_id"] is None


def test_null_clears_optional_assignments(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"],
                     subcategory_id=world["sunflower"]["id"], brand_id=world["brand"]["id"])
    cleared = client.patch(
        f"/api/admin/products/{p['id']}", json={"subcategory_id": None, "brand_id": None}, headers=h
    ).json()
    assert cleared["subcategory_id"] is None and cleared["brand_id"] is None


# ---------- multiple variants ----------

def test_one_product_can_hold_many_variants(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    make_variant(client, h, p["id"], name="1 L pouch", price="1200.00")
    make_variant(client, h, p["id"], name="5 L jar", price="2100.00", sell_as="Box", pack_contents="4 × 5 L jars")
    make_variant(client, h, p["id"], name="15 L tin", price="3900.00", sell_as="Tin", pack_contents="1 × 15 L tin")
    for i in range(3):
        make_variant(client, h, p["id"], name=f"Extra {i}", price="500.00", sort_order=10 + i)

    detail = client.get(f"/api/admin/products/{p['id']}", headers=h).json()
    assert detail["variant_count"] == 6
    assert len(detail["variants"]) == 6
    by_name = {v["name"]: v for v in detail["variants"]}
    assert by_name["5 L jar"]["unit_price"] == "2100.00"
    assert by_name["15 L tin"]["sell_as"] == "Tin"


def test_variant_names_are_unique_within_a_product(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    make_variant(client, h, p["id"], name="1 L pouch")
    dup = client.post(
        f"/api/admin/products/{p['id']}/variants",
        json={"name": "1 L pouch", "sell_as": "Box", "pack_contents": "x", "unit_price": "10"},
        headers=h,
    )
    assert dup.status_code == 409

    other = make_product(client, h, world["agency"]["id"], world["oils"]["id"], name="Other Oil")
    make_variant(client, h, other["id"], name="1 L pouch")  # same name, different product: allowed


def test_variant_prices_must_be_positive_with_two_decimals(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    base = {"name": "Bad", "sell_as": "Box", "pack_contents": "x"}
    for price in ("0", "-5", "1200.005", "not-a-number"):
        r = client.post(f"/api/admin/products/{p['id']}/variants", json={**base, "unit_price": price}, headers=h)
        assert r.status_code == 422, price


def test_variant_edit_and_availability_controls(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    v = make_variant(client, h, p["id"])
    r = client.patch(
        f"/api/admin/variants/{v['id']}",
        json={"sort_order": 3, "is_available": False, "pack_contents": "12 × 1 L pouches (new pack)"},
        headers=h,
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["is_available"] is False
    assert body["sort_order"] == 3
    assert body["pack_contents"] == "12 × 1 L pouches (new pack)"

    unavailable = client.get(f"/api/admin/products?is_available=false", headers=h).json()["total"]
    assert unavailable == 0  # product-level availability is separate from variant availability
    assert client.patch(f"/api/admin/variants/{v['id']}", json={"name": None}, headers=h).status_code == 422


def test_individual_pieces_are_off_by_default_and_need_a_price_when_enabled(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    v = make_variant(client, h, p["id"])
    assert v["allow_individual_units"] is False
    assert v["individual_unit_name"] is None

    incomplete = client.post(
        f"/api/admin/products/{p['id']}/variants",
        json={"name": "Loose", "sell_as": "Box", "pack_contents": "x", "unit_price": "10",
              "allow_individual_units": True},
        headers=h,
    )
    assert incomplete.status_code == 422

    enabled = client.patch(
        f"/api/admin/variants/{v['id']}",
        json={"allow_individual_units": True, "individual_unit_name": "pouch", "individual_unit_price": "105.00"},
        headers=h,
    )
    assert enabled.status_code == 200
    assert enabled.json()["individual_unit_price"] == "105.00"


# ---------- price-change audit ----------

def test_price_history_records_old_new_price_and_timestamp(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    v = make_variant(client, h, p["id"], price="1200.00")

    client.patch(f"/api/admin/variants/{v['id']}", json={"unit_price": "1250.00"}, headers=h)
    client.patch(f"/api/admin/variants/{v['id']}", json={"unit_price": "1250.00"}, headers=h)  # no change
    client.patch(f"/api/admin/variants/{v['id']}", json={"unit_price": "1100.00"}, headers=h)
    client.patch(f"/api/admin/variants/{v['id']}", json={"name": "1 L pouch (new)"}, headers=h)  # not a price change

    history = client.get(f"/api/admin/variants/{v['id']}/price-history", headers=h)
    assert history.status_code == 200
    rows = history.json()
    assert len(rows) == 2, rows
    newest, oldest = rows
    assert (oldest["old_price"], oldest["new_price"]) == ("1200.00", "1250.00")
    assert (newest["old_price"], newest["new_price"]) == ("1250.00", "1100.00")
    assert newest["changed_by"] == "admin"
    assert newest["changed_at"] >= oldest["changed_at"]


def test_price_changes_do_not_alter_existing_order_snapshots(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    v = make_variant(client, h, p["id"], price="1200.00")
    db = SessionLocal()
    try:
        customer = Customer(mobile_normalized="9876543210", shop_name="Sharma General Stores")
        db.add(customer); db.flush()
        order = Order(order_number="ORD-000001", customer_id=customer.id,
                      shop_name_snapshot="Sharma General Stores", mobile_snapshot="9876543210",
                      item_count=1, total_units=5, internal_value=Decimal("6000.00"))
        db.add(order); db.flush()
        item = OrderItem(
            order_id=order.id, agency_id=uuid.UUID(world["agency"]["id"]),
            product_id=uuid.UUID(p["id"]), variant_id=uuid.UUID(v["id"]),
            agency_name_snapshot="Fortune Oil Agency", product_name_snapshot=p["name"],
            brand_snapshot=None, variant_name_snapshot="1 L pouch", sell_as_snapshot="Box",
            pack_contents_snapshot="12 × 1 L pouches", unit_price_snapshot=Decimal("1200.00"),
            quantity=5, line_amount=Decimal("6000.00"),
        )
        db.add(item); db.commit(); item_id = item.id
    finally:
        db.close()

    client.patch(f"/api/admin/variants/{v['id']}", json={"unit_price": "1500.00"}, headers=h)

    db = SessionLocal()
    try:
        kept = db.get(OrderItem, item_id)
        assert kept.unit_price_snapshot == Decimal("1200.00")
        assert kept.line_amount == Decimal("6000.00")
    finally:
        db.close()


def test_price_history_is_admin_only_and_never_on_public_routes(client, anon, world):
    assert anon.get(f"/api/admin/variants/{uuid.uuid4()}/price-history").status_code == 401
    assert client.get(f"/api/admin/variants/{uuid.uuid4()}/price-history", headers=world["h"]).status_code == 404
    # FastAPI nests included routers, so app.routes does not show their paths.
    # The OpenAPI document lists every real route, so check that instead.
    paths = app.openapi()["paths"]
    assert "/api/admin/variants/{variant_id}/price-history" in paths  # the check is not vacuous
    for path in paths:
        if any(word in path for word in ("price", "audit", "history")):
            assert path.startswith("/api/admin/"), f"public exposure: {path}"


# ---------- deactivation keeps history ----------

def test_deactivation_keeps_products_variants_and_order_history(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"])
    v = make_variant(client, h, p["id"])

    db = SessionLocal()
    try:
        customer = Customer(mobile_normalized="9123456789", shop_name="Gupta Traders")
        db.add(customer); db.flush()
        order = Order(order_number="ORD-000002", customer_id=customer.id,
                      shop_name_snapshot="Gupta Traders", mobile_snapshot="9123456789",
                      item_count=1, total_units=2, internal_value=Decimal("2400.00"))
        db.add(order); db.flush()
        db.add(OrderItem(
            order_id=order.id, agency_id=uuid.UUID(world["agency"]["id"]),
            product_id=uuid.UUID(p["id"]), variant_id=uuid.UUID(v["id"]),
            agency_name_snapshot="Fortune Oil Agency", product_name_snapshot=p["name"],
            variant_name_snapshot="1 L pouch", sell_as_snapshot="Box",
            pack_contents_snapshot="12 × 1 L pouches", unit_price_snapshot=Decimal("1200.00"),
            quantity=2, line_amount=Decimal("2400.00"),
        ))
        db.commit()
        order_id = order.id
    finally:
        db.close()

    deactivated = client.post(f"/api/admin/products/{p['id']}/deactivate", headers=h).json()
    assert deactivated["is_active"] is False
    client.patch(f"/api/admin/variants/{v['id']}", json={"is_active": False, "is_available": False}, headers=h)

    # Deactivated products stay listed for the admin and can be filtered out.
    assert client.get("/api/admin/products?is_active=false", headers=h).json()["total"] == 1
    detail = client.get(f"/api/admin/products/{p['id']}", headers=h).json()
    assert detail["variants"][0]["is_active"] is False

    db = SessionLocal()
    try:
        assert db.get(Order, order_id) is not None
        assert db.scalar(select(OrderItem.id).where(OrderItem.order_id == order_id)) is not None
        # The database refuses to hard-delete a product that has order history.
        db.delete(db.get(Product, uuid.UUID(p["id"])))
        with pytest.raises(IntegrityError):
            db.commit()
    finally:
        db.rollback()
        db.close()

    # Reactivation restores the product without changing history.
    assert client.post(f"/api/admin/products/{p['id']}/activate", headers=h).json()["is_active"] is True


# ---------- image URLs ----------

def test_image_urls_are_syntax_checked_on_save(client, world):
    h = world["h"]
    bad = [
        "javascript:alert(1)",
        "file:///etc/passwd",
        "ftp://example.com/a.png",
        "https://user:pass@example.com/a.png",
        "https://example.com/has space.png",
        "https:///missing-host.png",
        "https://example.com/" + "a" * 500,
    ]
    for url in bad:
        r = client.post(
            "/api/admin/products",
            json={"agency_id": world["agency"]["id"], "category_id": world["oils"]["id"],
                  "name": "Oil", "image_url": url},
            headers=h,
        )
        assert r.status_code == 422, url


def test_good_image_url_is_saved_on_product_and_variant(client, world):
    h = world["h"]
    p = make_product(client, h, world["agency"]["id"], world["oils"]["id"],
                     image_url="https://cdn.example.com/products/oil.jpg")
    assert p["image_url"] == "https://cdn.example.com/products/oil.jpg"
    v = make_variant(client, h, p["id"], image_url="https://cdn.example.com/products/oil-5l.webp")
    assert v["image_url"].endswith("oil-5l.webp")
    bad = client.patch(f"/api/admin/variants/{v['id']}", json={"image_url": "javascript:x"}, headers=h)
    assert bad.status_code == 422


def test_image_check_blocks_private_and_local_addresses(client, world):
    h = world["h"]
    for url in ("http://127.0.0.1/a.png", "http://localhost/a.png", "http://10.0.0.5/a.png",
                "http://169.254.169.254/latest/meta-data"):
        r = client.post("/api/admin/images/check", json={"url": url}, headers=h)
        assert r.status_code == 200
        body = r.json()
        assert body["valid"] is False, url
        assert "private or local" in body["reason"], url


def test_image_check_rejects_bad_syntax_without_network_access(client, anon, world):
    h = world["h"]
    r = client.post("/api/admin/images/check", json={"url": "javascript:alert(1)"}, headers=h)
    assert r.json()["valid"] is False
    assert anon.post("/api/admin/images/check", json={"url": "https://x.example"}).status_code == 401


# ---------- authorization on every new route ----------

def test_every_phase3_route_requires_admin_login(anon, world):
    pid = str(uuid.uuid4())
    checks = [
        ("get", "/api/admin/brands", None),
        ("post", "/api/admin/brands", {}),
        ("get", "/api/admin/products", None),
        ("post", "/api/admin/products", {}),
        ("get", f"/api/admin/products/{pid}", None),
        ("patch", f"/api/admin/products/{pid}", {}),
        ("post", f"/api/admin/products/{pid}/deactivate", None),
        ("get", f"/api/admin/products/{pid}/variants", None),
        ("post", f"/api/admin/products/{pid}/variants", {}),
        ("patch", f"/api/admin/variants/{pid}", {}),
        ("get", f"/api/admin/variants/{pid}/price-history", None),
        ("post", "/api/admin/images/check", {"url": "https://a.example/x.png"}),
    ]
    for method, path, body in checks:
        kwargs = {"json": body} if body is not None else {}
        assert getattr(anon, method)(path, **kwargs).status_code == 401, f"{method} {path}"


# ---------- demo seed ----------

def test_demo_seed_is_idempotent_and_marked_as_demo(client):
    db = SessionLocal()
    try:
        first = seed(db)
        second = seed(db)
    finally:
        db.close()
    assert first.created is True and second.created is False
    assert first.agency_id == second.agency_id

    h = admin_headers(client)
    agencies = client.get("/api/admin/agencies", headers=h).json()
    fortune = [a for a in agencies if a["slug"] == "fortune-oil-agency"]
    assert len(fortune) == 1 and "DEMO DATA" in fortune[0]["description"]

    listed = client.get(f"/api/admin/products?agency_id={fortune[0]['id']}", headers=h).json()
    assert listed["total"] == 1
    variants = client.get(f"/api/admin/products/{listed['items'][0]['id']}/variants", headers=h).json()
    assert [v["name"] for v in variants] == ["1 L pouch", "5 L jar", "15 L tin"]
    assert [v["pack_contents"] for v in variants] == ["12 × 1 L pouches", "4 × 5 L jars", "1 × 15 L tin"]
    assert all(v["allow_individual_units"] is False for v in variants)
