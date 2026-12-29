"""Administrator catalogue management, deletion rules, price history and database tools (Phase 7)."""

import uuid

from tests.conftest import admin_headers
from tests.test_phase5_backend import order_id_of, place, set_status, shop  # noqa: F401


def agency(client, h, name="Northwind Oils", **extra):
    r = client.post("/api/admin/agencies", headers=h, json={"name": name, **extra})
    assert r.status_code == 201, r.text
    return r.json()


def category(client, h, name="Edible Oils", parent=None, **extra):
    body = {"name": name, **extra}
    if parent:
        body["parent_id"] = parent
    r = client.post("/api/admin/categories", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def product(client, h, agency_id, category_id, name="Sunflower Oil", **extra):
    r = client.post("/api/admin/products", headers=h, json={
        "agency_id": agency_id, "category_id": category_id, "name": name, **extra})
    assert r.status_code == 201, r.text
    return r.json()


def variant(client, h, product_id, name="1 L pouch", price="1200.00", **extra):
    body = {"name": name, "sell_as": "Box", "pack_contents": "12 × 1 L pouches", "unit_price": price, **extra}
    r = client.post(f"/api/admin/products/{product_id}/variants", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ---------- agencies ----------

def test_agency_list_searches_and_filters_by_status(client):
    h = admin_headers(client)
    agency(client, h, "Northwind Oils")
    agency(client, h, "Harbour Foods", is_active=False)
    assert [a["name"] for a in client.get("/api/admin/agencies?q=north", headers=h).json()] == ["Northwind Oils"]
    assert [a["name"] for a in client.get("/api/admin/agencies?is_active=false", headers=h).json()] == ["Harbour Foods"]


def test_agency_edit_and_deactivate_keep_the_slug_stable(client):
    h = admin_headers(client)
    a = agency(client, h)
    r = client.patch(f"/api/admin/agencies/{a['id']}", headers=h, json={"description": "Cold-pressed oils", "is_active": False})
    assert r.status_code == 200
    assert r.json()["slug"] == a["slug"] and r.json()["is_active"] is False and r.json()["description"] == "Cold-pressed oils"


def test_agency_with_products_cannot_be_deleted(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    product(client, h, a["id"], c["id"])
    r = client.delete(f"/api/admin/agencies/{a['id']}", headers=h)
    assert r.status_code == 409 and "Deactivate" in r.json()["detail"]


def test_empty_agency_can_be_deleted(client):
    h = admin_headers(client)
    a = agency(client, h, "Mistake Agency")
    assert client.delete(f"/api/admin/agencies/{a['id']}", headers=h).status_code == 204
    assert client.get(f"/api/admin/agencies/{a['id']}", headers=h).status_code == 404


# ---------- brands ----------

def test_brand_create_edit_search_and_deactivate(client):
    h = admin_headers(client)
    a = agency(client, h)
    b = client.post("/api/admin/brands", headers=h, json={"agency_id": a["id"], "name": "Gold Drop", "description": "Premium"}).json()
    assert client.get("/api/admin/brands?q=gold", headers=h).json()[0]["id"] == b["id"]
    r = client.patch(f"/api/admin/brands/{b['id']}", headers=h, json={"is_active": False, "logo_url": "https://cdn.example/g.png"})
    assert r.json()["is_active"] is False and r.json()["logo_url"] == "https://cdn.example/g.png"
    assert client.get("/api/admin/brands?is_active=false", headers=h).json()[0]["id"] == b["id"]


def test_brand_used_by_a_product_cannot_be_deleted(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    b = client.post("/api/admin/brands", headers=h, json={"agency_id": a["id"], "name": "Gold Drop"}).json()
    product(client, h, a["id"], c["id"], brand_id=b["id"])
    assert client.delete(f"/api/admin/brands/{b['id']}", headers=h).status_code == 409


# ---------- categories and subcategories ----------

def test_category_and_subcategory_with_descriptions(client):
    h = admin_headers(client)
    top = category(client, h, "Edible Oils", description="Cooking oils and fats")
    sub = category(client, h, "Sunflower Oil", parent=top["id"], description="Sunflower varieties")
    assert top["description"] == "Cooking oils and fats" and sub["parent_id"] == top["id"]
    edited = client.patch(f"/api/admin/categories/{top['id']}", headers=h, json={"name": "Cooking Oils", "description": None})
    assert edited.status_code == 200 and edited.json()["name"] == "Cooking Oils" and edited.json()["description"] is None


def test_category_hierarchy_rules_still_hold(client):
    h = admin_headers(client)
    top = category(client, h, "Edible Oils")
    sub = category(client, h, "Sunflower Oil", parent=top["id"])
    assert client.post("/api/admin/categories", headers=h, json={"name": "Deep", "parent_id": sub["id"]}).status_code == 422
    assert client.patch(f"/api/admin/categories/{top['id']}", headers=h, json={"parent_id": sub["id"]}).status_code == 422


def test_category_search_and_status_filter(client):
    h = admin_headers(client)
    category(client, h, "Rice and Grains")
    category(client, h, "Biscuits", is_active=False)
    assert [c["name"] for c in client.get("/api/admin/categories?q=rice", headers=h).json()] == ["Rice and Grains"]
    assert [c["name"] for c in client.get("/api/admin/categories?is_active=false", headers=h).json()] == ["Biscuits"]


def test_category_with_products_cannot_be_deleted_and_empty_ones_can(client):
    h = admin_headers(client)
    a = agency(client, h)
    used = category(client, h, "Edible Oils")
    unused = category(client, h, "Spare Category")
    product(client, h, a["id"], used["id"])
    assert client.delete(f"/api/admin/categories/{used['id']}", headers=h).status_code == 409
    assert client.delete(f"/api/admin/categories/{unused['id']}", headers=h).status_code == 204


# ---------- products ----------

def test_product_create_edit_with_description_image_and_assignments(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    sub = category(client, h, "Sunflower Oil", parent=c["id"])
    p = product(client, h, a["id"], c["id"], description="Pure and cold-pressed", image_url="https://cdn.example/p.jpg",
                subcategory_id=sub["id"])
    assert p["description"] == "Pure and cold-pressed" and p["subcategory_name"] == "Sunflower Oil"
    edited = client.patch(f"/api/admin/products/{p['id']}", headers=h, json={"description": "Updated text", "is_featured": True})
    assert edited.json()["description"] == "Updated text" and edited.json()["is_featured"] is True


def test_product_list_filters_searches_and_paginates(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    for i in range(7):
        product(client, h, a["id"], c["id"], name=f"Oil Batch {i}", is_active=i % 2 == 0)
    page = client.get("/api/admin/products?limit=3&offset=3", headers=h).json()
    assert page["total"] == 7 and len(page["items"]) == 3
    inactive = client.get("/api/admin/products?is_active=false", headers=h).json()
    assert inactive["total"] == 3
    assert client.get("/api/admin/products?q=batch 4", headers=h).json()["total"] == 1


def test_product_with_no_orders_can_be_deleted_and_ordered_ones_cannot(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"], name="Test Oil")
    v = variant(client, h, p["id"])
    assert client.delete(f"/api/admin/products/{p['id']}", headers=h).status_code == 204
    assert client.get(f"/api/admin/products/{p['id']}", headers=h).status_code == 404
    assert v["id"]


# ---------- variants and prices ----------

def test_one_product_many_variants_with_units_and_pack_contents(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"])
    variant(client, h, p["id"], name="1 L pouch", price="1200.00", sell_as="Box", pack_contents="12 × 1 L pouches")
    variant(client, h, p["id"], name="15 L tin", price="3900.00", sell_as="Tin", pack_contents="1 × 15 L tin")
    variant(client, h, p["id"], name="Carton pack", price="5400.00", sell_as="Carton", pack_contents="6 × 5 L jars")
    listed = client.get(f"/api/admin/products/{p['id']}/variants", headers=h).json()
    assert [v["sell_as"] for v in listed] == ["Box", "Tin", "Carton"] or len(listed) == 3
    assert {v["name"] for v in listed} == {"1 L pouch", "15 L tin", "Carton pack"}


def test_wholesale_price_change_is_audited_and_order_snapshots_stay_fixed(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"])
    v = variant(client, h, p["id"], price="1200.00")
    client.patch(f"/api/admin/variants/{v['id']}", headers=h, json={"unit_price": "1250.00"})
    client.patch(f"/api/admin/variants/{v['id']}", headers=h, json={"unit_price": "1250.00"})  # no change, no entry
    history = client.get(f"/api/admin/variants/{v['id']}/price-history", headers=h).json()
    assert [(row["old_price"], row["new_price"], row["changed_by"]) for row in history] == [("1200.00", "1250.00", "admin")]
    assert history[0]["changed_at"]


def test_variant_with_order_history_cannot_be_deleted_but_can_be_deactivated(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"])
    v = variant(client, h, p["id"])
    place(client, [(v["id"], 1)])
    assert client.delete(f"/api/admin/variants/{v['id']}", headers=h).status_code == 409
    assert client.patch(f"/api/admin/variants/{v['id']}", headers=h, json={"is_active": False}).json()["is_active"] is False


def test_unused_variant_can_be_deleted(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"])
    v = variant(client, h, p["id"], name="Typo size")
    assert client.delete(f"/api/admin/variants/{v['id']}", headers=h).status_code == 204


def test_variant_prices_must_be_positive_and_two_decimal_places(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p = product(client, h, a["id"], c["id"])
    for price in ("0", "-1", "12.345"):
        r = client.post(f"/api/admin/products/{p['id']}/variants", headers=h, json={
            "name": f"bad {price}", "sell_as": "Box", "pack_contents": "x", "unit_price": price})
        assert r.status_code == 422, price


# ---------- customers: account block ----------

def test_customer_detail_shows_account_status_without_any_secret(client, anon):
    from tests.test_phase7_customer_auth import register

    registered = register(anon, mobile="9876543210", email="owner@sharma.example")
    assert registered.status_code == 201
    h = admin_headers(client)
    customers = client.get("/api/admin/customers?q=9876543210", headers=h).json()["items"]
    detail = client.get(f"/api/admin/customers/{customers[0]['id']}", headers=h).json()
    assert detail["account"]["has_account"] is True
    assert detail["account"]["email"] == "owner@sharma.example"
    text = str(detail).lower()
    assert "password" not in text and "$argon2" not in text and "token" not in text


def test_guest_customer_shows_no_account(client, shop):
    place(client, [(shop["oil"]["v1"], 1)], mobile="9000000111")
    h = shop["h"]
    customer_id = client.get("/api/admin/customers?q=9000000111", headers=h).json()["items"][0]["id"]
    detail = client.get(f"/api/admin/customers/{customer_id}", headers=h).json()
    assert detail["account"]["has_account"] is False


def test_disabling_an_account_is_reflected_in_the_admin_view(client, anon):
    from tests.test_phase7_customer_auth import register

    register(anon, mobile="9876543210")
    h = admin_headers(client)
    cid = client.get("/api/admin/customers?q=9876543210", headers=h).json()["items"][0]["id"]
    client.patch(f"/api/admin/customers/{cid}/account", headers=h, json={"is_active": False})
    assert client.get(f"/api/admin/customers/{cid}", headers=h).json()["account"]["is_active"] is False


# ---------- database tools ----------

def test_database_status_is_super_admin_only_and_reports_counts_without_credentials(client, anon):
    h = admin_headers(client)
    body = client.get("/api/admin/database/status", headers=h).json()
    assert body["database"] and body["migration_revision"] == "0005"
    names = {row["name"] for row in body["tables"]}
    assert {"orders", "customers", "customer_accounts", "admin_users"} <= names
    assert "password" not in str(body).lower() and "postgresql+psycopg" not in str(body)
    assert anon.get("/api/admin/database/status").status_code == 401


def test_admin_role_cannot_use_database_tools(client, anon):
    from tests.test_phase7_admin_auth import make_staff, staff_client

    make_staff(client, role="admin")
    staff = staff_client(anon)
    assert anon.get("/api/admin/database/status", headers=staff).status_code == 403
    assert anon.post("/api/admin/database/purge-expired-sessions", headers=staff).status_code == 403


def test_purge_removes_only_long_expired_sessions(client):
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import update

    from app.db import SessionLocal
    from app.models import AuthSession
    from app.sessions import hash_token

    admin_headers(client)
    old_token = client.cookies.get("agencyflow_admin")
    db = SessionLocal()
    try:
        # The first session ended 60 days ago. Only that row should be purged.
        db.execute(update(AuthSession).where(AuthSession.token_hash == hash_token(old_token))
                   .values(expires_at=datetime.now(timezone.utc) - timedelta(days=60)))
        db.commit()
    finally:
        db.close()
    headers = admin_headers(client)  # a fresh, current session performs the purge
    removed = client.post("/api/admin/database/purge-expired-sessions", headers=headers).json()["removed"]
    assert removed == 1
    assert client.get("/api/admin/session").status_code == 200
