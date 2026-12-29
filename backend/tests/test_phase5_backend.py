"""Admin order management, customer directory and alerts (Phase 5)."""

import uuid
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Order, OrderStatus
from app.notifications.base import CompositeNotifier, OrderNotice
from app.services.orders import submit_order
from tests.conftest import admin_headers

ADMIN_ROUTES = [
    ("get", "/api/admin/orders"),
    ("get", f"/api/admin/orders/{uuid.uuid4()}"),
    ("patch", f"/api/admin/orders/{uuid.uuid4()}/status"),
    ("get", "/api/admin/overview"),
    ("get", "/api/admin/customers"),
    ("get", f"/api/admin/customers/{uuid.uuid4()}"),
    ("get", "/api/admin/notifications"),
    ("post", f"/api/admin/notifications/{uuid.uuid4()}/read"),
    ("post", "/api/admin/notifications/read-all"),
]


# ---------- helpers ----------

@pytest.fixture
def shop(client):
    """Two agencies, one same-named product each, and admin headers."""
    h = admin_headers(client)
    made = {}
    for key, name, price in [("oil", "Kisan Oils", "1200.00"), ("other", "Saffola House", "1350.00")]:
        agency = client.post("/api/admin/agencies", json={"name": name}, headers=h).json()
        category = client.post("/api/admin/categories", json={"name": f"{name} category"}, headers=h).json()
        product = client.post("/api/admin/products", headers=h, json={
            "agency_id": agency["id"], "category_id": category["id"], "name": "Sunflower Oil"}).json()
        v1 = client.post(f"/api/admin/products/{product['id']}/variants", headers=h, json={
            "name": "1 L pouch", "sell_as": "Box", "pack_contents": "12 × 1 L pouches", "unit_price": price}).json()
        v2 = client.post(f"/api/admin/products/{product['id']}/variants", headers=h, json={
            "name": "5 L jar", "sell_as": "Box", "pack_contents": "4 × 5 L jars", "unit_price": "2100.00"}).json()
        made[key] = {"agency": agency, "product": product, "v1": v1["id"], "v2": v2["id"]}
    return {"h": h, **made}


def place(client, lines, shop_name="Sharma General Stores", mobile="9876543210"):
    body = {"shop_name": shop_name, "mobile": mobile, "client_request_id": str(uuid.uuid4()),
            "items": [{"variant_id": vid, "quantity": qty} for vid, qty in lines]}
    r = client.post("/api/orders", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def order_id_of(client, h, number):
    rows = client.get(f"/api/admin/orders?q={number}", headers=h).json()["items"]
    assert rows, number
    return rows[0]["id"]


def set_status(client, h, order_id, status, note=None):
    return client.patch(f"/api/admin/orders/{order_id}/status", json={"status": status, "note": note}, headers=h)


def db_order(order_number):
    db = SessionLocal()
    try:
        return db.scalar(select(Order).where(Order.order_number == order_number))
    finally:
        db.close()


# ---------- authorisation ----------

@pytest.mark.parametrize("method,path", ADMIN_ROUTES)
def test_every_admin_order_route_requires_login(client, method, path):
    kwargs = {"json": {"status": "confirmed"}} if method == "patch" else {}
    assert getattr(client, method)(path, **kwargs).status_code == 401


# ---------- order history and alerts ----------

def test_placing_an_order_starts_history_and_raises_an_alert(client, shop):
    placed = place(client, [(shop["oil"]["v1"], 5)])
    h = shop["h"]
    detail = client.get(f"/api/admin/orders/{order_id_of(client, h, placed['order_number'])}", headers=h).json()
    assert [e["to_status"] for e in detail["events"]] == ["pending"]
    assert detail["events"][0]["changed_by"] == "customer"
    assert detail["events"][0]["note"] == "Order placed"

    alerts = client.get("/api/admin/notifications", headers=h).json()
    assert alerts["unread_count"] == 1
    assert alerts["items"][0]["title"] == f"New order {placed['order_number']}"
    assert alerts["items"][0]["order_id"] == detail["id"]


def test_admin_list_shows_internal_values_and_supports_filters(client, shop):
    h = shop["h"]
    first = place(client, [(shop["oil"]["v1"], 2)], shop_name="Sharma General Stores", mobile="9876543210")
    second = place(client, [(shop["other"]["v1"], 3)], shop_name="Gupta Traders", mobile="9123456789")

    all_rows = client.get("/api/admin/orders", headers=h).json()
    assert all_rows["total"] == 2
    assert {row["internal_value"] for row in all_rows["items"]} == {"2400.00", "4050.00"}

    assert client.get("/api/admin/orders?q=" + first["order_number"], headers=h).json()["total"] == 1
    assert client.get("/api/admin/orders?q=gupta", headers=h).json()["total"] == 1
    assert client.get("/api/admin/orders?q=9123456789", headers=h).json()["total"] == 1
    assert client.get("/api/admin/orders?q=%25", headers=h).json()["total"] == 0  # escaped, not a wildcard

    by_agency = client.get(f"/api/admin/orders?agency_id={shop['other']['agency']['id']}", headers=h).json()
    assert [row["order_number"] for row in by_agency["items"]] == [second["order_number"]]

    confirmed = order_id_of(client, h, first["order_number"])
    set_status(client, h, confirmed, "confirmed")
    assert client.get("/api/admin/orders?status=confirmed", headers=h).json()["total"] == 1
    assert client.get("/api/admin/orders?status=pending", headers=h).json()["total"] == 1

    page = client.get("/api/admin/orders?limit=1&offset=1", headers=h).json()
    assert page["total"] == 2 and len(page["items"]) == 1


def test_today_filter_uses_the_business_timezone(client, shop):
    h = shop["h"]
    place(client, [(shop["oil"]["v1"], 1)])
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    assert client.get(f"/api/admin/orders?date_from={today}&date_to={today}", headers=h).json()["total"] == 1
    assert client.get("/api/admin/orders?date_to=2000-01-01", headers=h).json()["total"] == 0
    assert client.get("/api/admin/orders?date_from=2030-01-02&date_to=2030-01-01", headers=h).status_code == 422


def test_order_detail_has_line_values_and_allowed_next_steps(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 5), (shop["oil"]["v2"], 1)])
    detail = client.get(f"/api/admin/orders/{order_id_of(client, h, placed['order_number'])}", headers=h).json()
    by_variant = {line["variant_name"]: line for line in detail["items"]}
    assert by_variant["1 L pouch"]["unit_price"] == "1200.00"
    assert by_variant["1 L pouch"]["line_amount"] == "6000.00"
    assert by_variant["5 L jar"]["line_amount"] == "2100.00"
    assert detail["internal_value"] == "8100.00"
    assert detail["next_statuses"] == ["cancelled", "confirmed"]


def test_status_moves_follow_the_rules_and_each_change_is_recorded(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 2)])
    oid = order_id_of(client, h, placed["order_number"])

    assert set_status(client, h, oid, "confirmed", note="Phoned the shop").status_code == 200
    assert set_status(client, h, oid, "dispatched").status_code == 200
    assert set_status(client, h, oid, "completed").status_code == 200

    final = client.get(f"/api/admin/orders/{oid}", headers=h).json()
    assert final["status"] == "completed"
    assert final["next_statuses"] == []
    transitions = [(e["from_status"], e["to_status"]) for e in final["events"]]
    assert transitions == [(None, "pending"), ("pending", "confirmed"), ("confirmed", "dispatched"), ("dispatched", "completed")]
    assert final["events"][1]["note"] == "Phoned the shop"
    assert final["events"][1]["changed_by"] == "admin"


@pytest.mark.parametrize("setup,target,message", [
    (["confirmed"], "pending", "cannot move from confirmed to pending"),   # back to pending is never allowed
    ([], "pending", "already pending"),                                      # same status is refused
    ([], "dispatched", "cannot move from pending to dispatched"),            # skipping confirmation
    (["cancelled"], "confirmed", "cannot move from cancelled to confirmed"), # cancelled is final
])
def test_invalid_status_moves_are_refused(client, shop, setup, target, message):
    """setup lists the valid moves made after placing the order; target is the refused move."""
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 1)])
    oid = order_id_of(client, h, placed["order_number"])
    for step in setup:
        assert set_status(client, h, oid, step).status_code == 200, step
    r = set_status(client, h, oid, target)
    assert r.status_code == 422
    assert message in r.json()["detail"]


def test_cancelled_order_is_final(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 1)])
    oid = order_id_of(client, h, placed["order_number"])
    assert set_status(client, h, oid, "cancelled", note="Shop closed").status_code == 200
    assert set_status(client, h, oid, "confirmed").status_code == 422
    assert client.get(f"/api/admin/orders/{oid}", headers=h).json()["next_statuses"] == []


def test_customers_see_status_changes_on_the_public_lookup(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 1)], mobile="9876543210")
    set_status(client, h, order_id_of(client, h, placed["order_number"]), "confirmed")
    looked_up = client.get("/api/orders/lookup", params={"order_number": placed["order_number"], "mobile": "9876543210"}).json()
    assert looked_up["status"] == "confirmed"


def test_unknown_status_value_and_unknown_order_are_rejected(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 1)])
    oid = order_id_of(client, h, placed["order_number"])
    assert set_status(client, h, oid, "shipped").status_code == 422
    assert set_status(client, h, str(uuid.uuid4()), "confirmed").status_code == 404
    assert client.get(f"/api/admin/orders/{uuid.uuid4()}", headers=h).status_code == 404


# ---------- notifications ----------

def test_alerts_can_be_listed_filtered_and_marked_read(client, shop):
    h = shop["h"]
    place(client, [(shop["oil"]["v1"], 1)])
    place(client, [(shop["other"]["v1"], 1)], shop_name="Gupta Traders", mobile="9123456789")
    feed = client.get("/api/admin/notifications", headers=h).json()
    assert feed["unread_count"] == 2 and len(feed["items"]) == 2

    first_id = feed["items"][0]["id"]
    read = client.post(f"/api/admin/notifications/{first_id}/read", headers=h)
    assert read.status_code == 200 and read.json()["read_at"] is not None
    assert client.get("/api/admin/notifications?unread_only=true", headers=h).json()["items"][0]["id"] != first_id
    assert client.get("/api/admin/notifications", headers=h).json()["unread_count"] == 1

    assert client.post("/api/admin/notifications/read-all", headers=h).json() == {"marked": 1}
    assert client.get("/api/admin/notifications", headers=h).json()["unread_count"] == 0
    assert client.post(f"/api/admin/notifications/{uuid.uuid4()}/read", headers=h).status_code == 404


def test_a_failing_notification_channel_never_loses_the_order(client, shop, monkeypatch):
    calls = []

    class Broken:
        def order_created(self, notice):
            raise RuntimeError("channel is down")

    class Recorder:
        def order_created(self, notice):
            calls.append(notice.order_number)

    composite = CompositeNotifier([Broken(), Recorder()])
    composite.order_created(OrderNotice(order_id=uuid.uuid4(), order_number="ORD-000777", shop_name="X Stores",
                                        mobile="9876543210", item_count=1, total_units=1))
    assert calls == ["ORD-000777"]

    from app.services import orders as order_service
    monkeypatch.setattr(order_service, "get_notifier", lambda: CompositeNotifier([Broken()]))
    placed = place(client, [(shop["oil"]["v1"], 1)])
    assert db_order(placed["order_number"]) is not None


# ---------- overview ----------

def test_overview_counts_and_excludes_cancelled_from_sales_value(client, shop):
    h = shop["h"]
    a = place(client, [(shop["oil"]["v1"], 2)])            # 2400.00
    b = place(client, [(shop["other"]["v1"], 1)], mobile="9123456789")  # 1350.00
    set_status(client, h, order_id_of(client, h, a["order_number"]), "cancelled")

    o = client.get("/api/admin/overview", headers=h).json()
    assert o["total_orders"] == 2
    assert o["cancelled"] == 1 and o["pending"] == 1
    assert o["orders_today"] == 2
    assert o["active_sales_value"] == "1350.00"
    assert o["timezone"] == "Asia/Kolkata"


# ---------- customers ----------

def test_one_customer_per_mobile_with_active_and_cancelled_counts(client, shop):
    h = shop["h"]
    first = place(client, [(shop["oil"]["v1"], 5)], shop_name="Sharma General Stores", mobile="9876543210")
    place(client, [(shop["oil"]["v1"], 25)], shop_name="Sharma Stores", mobile="+91 98765 43210")
    cancelled = place(client, [(shop["other"]["v1"], 4)], shop_name="Sharma Stores", mobile="9876543210")
    set_status(client, h, order_id_of(client, h, cancelled["order_number"]), "cancelled")

    page = client.get("/api/admin/customers", headers=h).json()
    assert page["total"] == 1
    customer = page["items"][0]
    assert customer["mobile"] == "9876543210"
    assert customer["active_order_count"] == 2
    assert customer["cancelled_count"] == 1
    assert customer["active_units"] == 30
    assert customer["active_value"] == "36000.00"  # 5 x 1200 + 25 x 1200

    assert client.get("/api/admin/customers?q=sharma", headers=h).json()["total"] == 1
    assert client.get("/api/admin/customers?q=9876543210", headers=h).json()["total"] == 1
    assert client.get("/api/admin/customers?q=nobody", headers=h).json()["total"] == 0
    assert first["order_number"]


def test_different_mobiles_stay_separate_even_with_the_same_shop_name(client, shop):
    place(client, [(shop["oil"]["v1"], 1)], shop_name="Gupta Traders", mobile="9876543210")
    place(client, [(shop["oil"]["v1"], 1)], shop_name="Gupta Traders", mobile="9123456789")
    assert client.get("/api/admin/customers?q=gupta", headers=shop["h"]).json()["total"] == 2


def test_cumulative_purchases_add_up_across_orders_and_exclude_cancelled(client, shop):
    h = shop["h"]
    place(client, [(shop["oil"]["v1"], 5)], mobile="9876543210")
    place(client, [(shop["oil"]["v1"], 25), (shop["oil"]["v2"], 2)], mobile="9876543210")
    gone = place(client, [(shop["oil"]["v1"], 10)], mobile="9876543210")
    set_status(client, h, order_id_of(client, h, gone["order_number"]), "cancelled")

    customer_id = client.get("/api/admin/customers", headers=h).json()["items"][0]["id"]
    detail = client.get(f"/api/admin/customers/{customer_id}", headers=h).json()

    assert len(detail["orders"]) == 3  # every order is kept, cancelled included
    purchases = {p["variant_name"]: p for p in detail["purchases"]}
    assert purchases["1 L pouch"]["total_quantity"] == 30       # 5 + 25, not the cancelled 10
    assert purchases["1 L pouch"]["order_count"] == 2
    assert purchases["5 L jar"]["total_quantity"] == 2
    assert purchases["5 L jar"]["order_count"] == 1
    assert purchases["1 L pouch"]["agency_name"] == "Kisan Oils"


def test_customer_totals_match_the_stored_orders(client, shop):
    h = shop["h"]
    place(client, [(shop["oil"]["v1"], 3), (shop["oil"]["v2"], 1)], mobile="9876543210")
    place(client, [(shop["other"]["v1"], 2)], mobile="9876543210")
    customer = client.get("/api/admin/customers", headers=h).json()["items"][0]
    db = SessionLocal()
    try:
        expected = sum(o.internal_value for o in db.scalars(select(Order)).all() if o.status != OrderStatus.CANCELLED)
    finally:
        db.close()
    assert Decimal(customer["active_value"]) == expected


def test_unknown_customer_returns_404(client, shop):
    assert client.get(f"/api/admin/customers/{uuid.uuid4()}", headers=shop["h"]).status_code == 404


def test_money_fields_never_appear_on_public_responses(client, shop):
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    for name in ("OrderConfirmationOut", "OrderLineOut", "PublicProductSummary", "PublicVariant", "StoreConfigOut"):
        props = set(schemas[name]["properties"])
        assert not props & {"internal_value", "line_amount", "unit_price_snapshot", "active_value", "total_amount"}, name
    placed = place(client, [(shop["oil"]["v1"], 1)])
    body = client.get("/api/orders/lookup", params={"order_number": placed["order_number"], "mobile": "9876543210"}).json()
    assert "internal_value" not in str(body) and "line_amount" not in str(body)
