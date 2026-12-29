"""Public catalogue and ordering API (Phase 4)."""

import re
import uuid
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Order, OrderItem, ProductVariant, Product
from app.ratelimit import order_submit_limiter
from app.services import orders as order_service
from tests.conftest import admin_headers

MONEY_KEY = re.compile(r"price|amount|value|gst|payable|subtotal|grand|total(?!_units)", re.I)


# ---------- helpers: build catalogue through the admin API ----------

def _admin_make(client, h, agency_name, category_name, product_name, variants, *, brand=None):
    ag = client.post("/api/admin/agencies", json={"name": agency_name, "description": f"{agency_name} wholesale"}, headers=h).json()
    cat = client.post("/api/admin/categories", json={"name": category_name}, headers=h).json()
    sub = client.post("/api/admin/categories", json={"name": f"{category_name} Sub", "parent_id": cat["id"]}, headers=h).json()
    brand_id = None
    if brand:
        brand_id = client.post("/api/admin/brands", json={"agency_id": ag["id"], "name": brand}, headers=h).json()["id"]
    body = {"agency_id": ag["id"], "category_id": cat["id"], "subcategory_id": sub["id"], "name": product_name,
            "description": "Pure and fresh", "brand_id": brand_id}
    product = client.post("/api/admin/products", json=body, headers=h).json()
    for i, (name, sell_as, pack, price) in enumerate(variants):
        r = client.post(f"/api/admin/products/{product['id']}/variants", headers=h, json={
            "name": name, "sell_as": sell_as, "pack_contents": pack, "unit_price": price, "sort_order": i})
        assert r.status_code == 201, r.text
    product = client.get(f"/api/admin/products/{product['id']}", headers=h).json()  # include the new variants
    return {"agency": ag, "category": cat, "subcategory": sub, "product": product}


@pytest.fixture
def catalogue(client):
    h = admin_headers(client)
    oils = _admin_make(client, h, "Fortune Oil Agency", "Edible Oils", "Fortune Sunflower Oil",
                       [("1 L pouch", "Box", "12 × 1 L pouches", "1200.00"),
                        ("5 L jar", "Box", "4 × 5 L jars", "2100.00"),
                        ("15 L tin", "Tin", "1 × 15 L tin", "3900.00")], brand="Fortune")
    # A second agency with a product that has the SAME name, to prove products are never merged.
    other = _admin_make(client, h, "Saffola House", "Cooking Oils", "Fortune Sunflower Oil",
                        [("1 L bottle", "Box", "12 × 1 L bottles", "1350.00")])
    return {"h": h, "oils": oils, "other": other}


def _order_body(variant_id, qty=1, *, shop="Sharma General Stores", mobile="98765 43210", rid=None):
    return {
        "shop_name": shop,
        "mobile": mobile,
        "client_request_id": rid or str(uuid.uuid4()),
        "items": [{"variant_id": variant_id, "quantity": qty}],
    }


def _variant_ids(product):
    return [v["id"] for v in product["variants"]]


def _no_money_keys(payload, path=""):
    """Walk any JSON payload and fail if a money-like key appears."""
    if isinstance(payload, dict):
        for key, value in payload.items():
            assert not MONEY_KEY.search(key), f"money-like key {path}.{key}"
            _no_money_keys(value, f"{path}.{key}")
    elif isinstance(payload, list):
        for index, value in enumerate(payload):
            _no_money_keys(value, f"{path}[{index}]")


# ---------- store config and catalogue ----------

def test_store_config_is_public_and_has_no_secrets(client):
    r = client.get("/api/catalog/config")
    assert r.status_code == 200
    body = r.json()
    assert body["store_name"] == "Amrut Traders"
    assert body["currency"] == "INR"
    assert set(body) == {"store_name", "platform_name", "currency", "whatsapp_number", "password_reset_available", "show_order_total"}


def test_catalogue_needs_no_login_but_admin_routes_still_do(client):
    assert client.get("/api/catalog/agencies").status_code == 200
    assert client.get("/api/admin/agencies").status_code == 401


def test_agencies_list_only_active_agencies_with_counts(client, catalogue):
    agencies = client.get("/api/catalog/agencies").json()
    assert {a["name"] for a in agencies} == {"Fortune Oil Agency", "Saffola House"}
    assert all(a["product_count"] == 1 for a in agencies)

    client.patch(f"/api/admin/agencies/{catalogue['oils']['agency']['id']}", json={"is_active": False}, headers=catalogue["h"])
    names = {a["name"] for a in client.get("/api/catalog/agencies").json()}
    assert names == {"Saffola House"}
    assert client.get("/api/catalog/agencies/fortune-oil-agency").status_code == 404


def test_products_with_identical_names_stay_separate_per_agency(client, catalogue):
    page = client.get("/api/catalog/products?q=fortune sunflower").json()
    assert page["total"] == 2
    agencies = {item["agency"]["name"] for item in page["items"]}
    assert agencies == {"Fortune Oil Agency", "Saffola House"}
    assert len({item["id"] for item in page["items"]}) == 2


def test_listing_filters_by_agency_category_subcategory_brand_and_search(client, catalogue):
    base = "/api/catalog/products"
    assert client.get(f"{base}?agency_slug=fortune-oil-agency").json()["total"] == 1
    assert client.get(f"{base}?category_slug=edible-oils").json()["total"] == 1
    assert client.get(f"{base}?category_slug=edible-oils-sub").json()["total"] == 1
    assert client.get(f"{base}?subcategory_slug=cooking-oils-sub").json()["total"] == 1
    brand_id = catalogue["oils"]["product"]["brand_id"]
    assert client.get(f"{base}?brand_id={brand_id}").json()["total"] == 1
    assert client.get(f"{base}?q=fortune").json()["total"] == 2
    assert client.get(f"{base}?q=%25").json()["total"] == 0  # % is escaped, not a wildcard


def test_listing_pagination_and_sorting(client, catalogue):
    h = catalogue["h"]
    for i in range(4):
        bulk = client.post("/api/admin/products", headers=h, json={
            "agency_id": catalogue["oils"]["agency"]["id"], "category_id": catalogue["oils"]["category"]["id"],
            "name": f"Bulk Oil {i}", "is_featured": i == 0}).json()
        # Without an active variant a product is not orderable, so it stays hidden from customers.
        client.post(f"/api/admin/products/{bulk['id']}/variants", headers=h, json={
            "name": "1 L pouch", "sell_as": "Box", "pack_contents": "12 × 1 L pouches", "unit_price": "900.00"})
    page1 = client.get("/api/catalog/products?limit=2&offset=0&sort=name").json()
    assert page1["total"] == 6 and len(page1["items"]) == 2
    assert page1["items"][0]["name"] <= page1["items"][1]["name"]
    assert len(client.get("/api/catalog/products?featured=true").json()["items"]) == 1


def test_products_without_active_variants_or_inactive_parents_are_hidden(client, catalogue):
    h = catalogue["h"]
    product_id = catalogue["oils"]["product"]["id"]
    detail = client.get(f"/api/catalog/products/{product_id}").json()
    assert len(detail["variants"]) == 3

    client.patch(f"/api/admin/variants/{detail['variants'][0]['id']}", json={"is_active": False}, headers=h)
    assert len(client.get(f"/api/catalog/products/{product_id}").json()["variants"]) == 2

    for v in client.get(f"/api/admin/products/{product_id}", headers=h).json()["variants"]:
        client.patch(f"/api/admin/variants/{v['id']}", json={"is_active": False}, headers=h)
    assert client.get(f"/api/catalog/products/{product_id}").status_code == 404
    assert client.get("/api/catalog/products?agency_slug=fortune-oil-agency").json()["total"] == 0


def test_deactivated_category_hides_its_products(client, catalogue):
    client.patch(f"/api/admin/categories/{catalogue['oils']['category']['id']}", json={"is_active": False}, headers=catalogue["h"])
    page = client.get("/api/catalog/products").json()
    assert {i["agency"]["name"] for i in page["items"]} == {"Saffola House"}
    assert client.get("/api/catalog/categories").json()[0]["name"] == "Cooking Oils"


def test_unavailable_products_are_shown_but_filterable(client, catalogue):
    h = catalogue["h"]
    client.patch(f"/api/admin/products/{catalogue['oils']['product']['id']}", json={"is_available": False}, headers=h)
    assert client.get("/api/catalog/products?in_stock=true").json()["total"] == 1
    item = client.get(f"/api/catalog/products/{catalogue['oils']['product']['id']}").json()
    assert item["is_available"] is False


def test_agency_storefront_detail_lists_its_brands_and_categories(client, catalogue):
    detail = client.get("/api/catalog/agencies/fortune-oil-agency").json()
    assert detail["name"] == "Fortune Oil Agency"
    assert [b["name"] for b in detail["brands"]] == ["Fortune"]
    assert detail["categories"][0]["name"] == "Edible Oils"
    assert detail["categories"][0]["subcategories"][0]["name"] == "Edible Oils Sub"


def test_brands_and_categories_endpoints(client, catalogue):
    brands = client.get("/api/catalog/brands").json()
    assert [b["name"] for b in brands] == ["Fortune"]
    assert brands[0]["agency_slug"] == "fortune-oil-agency"
    cats = client.get("/api/catalog/categories").json()
    assert {c["name"] for c in cats} == {"Edible Oils", "Cooking Oils"}


def test_public_product_payload_hides_admin_and_piece_fields(client, catalogue):
    product_id = catalogue["oils"]["product"]["id"]
    body = client.get(f"/api/catalog/products/{product_id}").json()
    text = str(body)
    for hidden in ("allow_individual_units", "individual_unit", "audit", "internal_value", "line_amount", "created_by"):
        assert hidden not in text
    assert body["variants"][0]["unit_price"] == "1200.00"  # individual variant prices ARE shown
    assert "description" in body and body["description"] == "Pure and fresh"


def test_public_routes_never_expose_price_audit(client, catalogue):
    paths = client.get("/openapi.json").json()["paths"]
    public = [p for p in paths if p.startswith("/api/catalog") or p.startswith("/api/orders")]
    assert public, "public routes should be discoverable"
    assert not any("price" in p or "audit" in p or "history" in p for p in public)


def test_unknown_public_slugs_return_404(client, catalogue):
    assert client.get("/api/catalog/products?agency_slug=nope").status_code == 404
    assert client.get("/api/catalog/products?category_slug=nope").status_code == 404
    assert client.get(f"/api/catalog/products/{uuid.uuid4()}").status_code == 404


# ---------- order submission ----------

def test_multi_agency_order_is_accepted_and_returns_no_money(client, catalogue):
    oil_variant = catalogue["oils"]["product"]["variants"][1]["id"]     # Fortune 5 L jar
    other_variant = catalogue["other"]["product"]["variants"][0]["id"]  # Saffola 1 L bottle
    body = {
        "shop_name": "Sharma General Stores", "mobile": "+91 98765 43210",
        "client_request_id": str(uuid.uuid4()),
        "items": [{"variant_id": oil_variant, "quantity": 5}, {"variant_id": other_variant, "quantity": 2}],
    }
    r = client.post("/api/orders", json=body)
    assert r.status_code == 201, r.text
    confirmation = r.json()
    assert confirmation["order_number"].startswith("ORD-")
    assert confirmation["status"] == "pending"
    assert confirmation["item_count"] == 2 and confirmation["total_units"] == 7
    agencies = {line["agency_name"] for line in confirmation["items"]}
    assert agencies == {"Fortune Oil Agency", "Saffola House"}
    _no_money_keys(confirmation)
    assert "₹" not in r.text and "Rs" not in r.text


def test_client_supplied_prices_are_rejected(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    body = _order_body(vid)
    body["items"][0]["unit_price"] = "1.00"
    assert client.post("/api/orders", json=body).status_code == 422
    body = _order_body(vid)
    body["total_amount"] = "1.00"
    assert client.post("/api/orders", json=body).status_code == 422


def test_server_prices_order_lines_and_ignores_stale_clients(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    assert client.post("/api/orders", json=_order_body(vid, 2)).status_code == 201
    client.patch(f"/api/admin/variants/{vid}", json={"unit_price": "1500.00"}, headers=catalogue["h"])
    assert client.post("/api/orders", json=_order_body(vid, 1)).status_code == 201
    db = SessionLocal()
    try:
        prices = sorted(i.unit_price_snapshot for i in db.scalars(select(OrderItem)))
        assert prices == [Decimal("1200.00"), Decimal("1500.00")]
        values = sorted(o.internal_value for o in db.scalars(select(Order)))
        assert values == [Decimal("1500.00"), Decimal("2400.00")]  # 2 x 1200 and 1 x 1500
    finally:
        db.close()


def test_repeated_submission_with_same_request_id_creates_one_order(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    body = _order_body(vid, rid="same-checkout-attempt-1")
    first = client.post("/api/orders", json=body).json()
    second = client.post("/api/orders", json=body).json()
    assert first["order_number"] == second["order_number"]
    db = SessionLocal()
    try:
        assert len(db.scalars(select(Order)).all()) == 1
    finally:
        db.close()


def test_duplicate_variant_lines_are_merged(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    body = {"shop_name": "Merge Shop", "mobile": "9876543210", "client_request_id": "merge-check-001",
            "items": [{"variant_id": vid, "quantity": 2}, {"variant_id": vid, "quantity": 3}]}
    r = client.post("/api/orders", json=body).json()
    assert r["item_count"] == 1 and r["items"][0]["quantity"] == 5


@pytest.mark.parametrize("patch", [
    {"mobile": "12345"}, {"mobile": "1234567890"}, {"shop_name": " "},
    {"items": []}, {"items": [{"variant_id": "x", "quantity": 1}]},
])
def test_invalid_order_bodies_are_rejected(client, catalogue, patch):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    body = {**_order_body(vid), **patch}
    assert client.post("/api/orders", json=body).status_code == 422


@pytest.mark.parametrize("qty", [0, -1, 1000])
def test_quantities_outside_range_are_rejected(client, catalogue, qty):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    assert client.post("/api/orders", json=_order_body(vid, qty)).status_code == 422


def test_unavailable_or_inactive_items_are_refused_with_names(client, catalogue):
    h = catalogue["h"]
    vid = catalogue["oils"]["product"]["variants"][2]["id"]
    client.patch(f"/api/admin/variants/{vid}", json={"is_available": False}, headers=h)
    r = client.post("/api/orders", json=_order_body(vid))
    assert r.status_code == 422
    assert "Fortune Sunflower Oil (15 L tin)" in r.json()["detail"]

    other_vid = catalogue["other"]["product"]["variants"][0]["id"]
    client.patch(f"/api/admin/agencies/{catalogue['other']['agency']['id']}", json={"is_active": False}, headers=h)
    assert client.post("/api/orders", json=_order_body(other_vid)).status_code == 422


def test_unknown_variant_is_refused(client, catalogue):
    assert client.post("/api/orders", json=_order_body(str(uuid.uuid4()))).status_code == 422


def test_customer_is_recorded_once_per_mobile_and_shop_name_updates(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    client.post("/api/orders", json=_order_body(vid, shop="Old Name Stores", mobile="9000000001"))
    client.post("/api/orders", json=_order_body(vid, shop="New Name Stores", mobile="90000 00001"))
    db = SessionLocal()
    try:
        from app.models import Customer
        customers = db.scalars(select(Customer)).all()
        assert len(customers) == 1
        assert customers[0].shop_name == "New Name Stores"
        assert customers[0].first_order_at is not None and customers[0].last_order_at >= customers[0].first_order_at
    finally:
        db.close()


def test_notifier_is_called_once_and_failure_never_loses_the_order(client, catalogue, monkeypatch):
    calls = []

    class Recorder:
        def order_created(self, notice):
            calls.append(notice.order_number)

    class Broken:
        def order_created(self, notice):
            raise RuntimeError("channel down")

    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    monkeypatch.setattr(order_service, "get_notifier", lambda: Recorder())
    r = client.post("/api/orders", json=_order_body(vid))
    assert r.status_code == 201 and calls == [r.json()["order_number"]]

    monkeypatch.setattr(order_service, "get_notifier", lambda: Broken())
    r2 = client.post("/api/orders", json=_order_body(vid))
    assert r2.status_code == 201


def test_order_submission_is_rate_limited_per_connection(client, catalogue, monkeypatch):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    monkeypatch.setattr(order_submit_limiter, "limit", 2)
    order_submit_limiter.clear()
    assert client.post("/api/orders", json=_order_body(vid)).status_code == 201
    assert client.post("/api/orders", json=_order_body(vid)).status_code == 201
    r = client.post("/api/orders", json=_order_body(vid))
    assert r.status_code == 429
    order_submit_limiter.clear()


# ---------- order lookup ----------

def test_order_lookup_requires_both_order_number_and_mobile(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    placed = client.post("/api/orders", json=_order_body(vid, 3, mobile="9876543210")).json()
    ok = client.get("/api/orders/lookup", params={"order_number": placed["order_number"], "mobile": "+91 98765 43210"})
    assert ok.status_code == 200
    assert ok.json()["items"][0]["quantity"] == 3
    _no_money_keys(ok.json())
    wrong_mobile = client.get("/api/orders/lookup", params={"order_number": placed["order_number"], "mobile": "9000000000"})
    assert wrong_mobile.status_code == 404
    assert client.get("/api/orders/lookup", params={"order_number": "ORD-999999", "mobile": "9876543210"}).status_code == 404


def test_order_number_is_not_guessable_without_mobile(client, catalogue):
    vid = catalogue["oils"]["product"]["variants"][0]["id"]
    placed = client.post("/api/orders", json=_order_body(vid, mobile="9123456780")).json()
    assert client.get("/api/orders/lookup", params={"order_number": placed["order_number"], "mobile": "9999999999"}).status_code == 404


def test_owner_controls_confirmation_totals(client, catalogue):
    url = "/api/admin/settings/order-total"
    headers = admin_headers(client)
    assert client.patch(url, json={"show_order_total": True}).status_code == 403
    assert client.patch(url, headers=headers, json={"show_order_total": True}).status_code == 200
    variant = catalogue["oils"]["product"]["variants"][1]
    order = client.post("/api/orders", json={
        "shop_name": "Test Store", "mobile": "9876543210", "client_request_id": str(uuid.uuid4()),
        "items": [{"variant_id": variant["id"], "quantity": 2}],
    }).json()
    from decimal import Decimal
    assert Decimal(order["order_total"]) == 2 * Decimal(str(variant["unit_price"]))
    assert client.patch(url, headers=headers, json={"show_order_total": False}).status_code == 200
    result = client.get("/api/orders/lookup", params={"order_number": order["order_number"], "mobile": "9876543210"})
    assert result.status_code == 200 and "order_total" not in result.json()
