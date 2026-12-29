"""Administrator reports and demo data (Phase 6)."""

import uuid
from datetime import datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.db import SessionLocal
from app.models import Order, OrderStatus
from scripts.seed_demo import seed, seed_demo_orders
from tests.conftest import admin_headers
from tests.test_phase5_backend import order_id_of, place, set_status, shop  # noqa: F401  (shared fixtures and helpers)

REPORT_PATHS = [
    "/api/admin/reports/summary",
    "/api/admin/reports/sales-by-day",
    "/api/admin/reports/top-items",
    "/api/admin/reports/agencies",
    "/api/admin/reports/customers",
]


def dated(order_number: str, when: datetime) -> None:
    """Moves an order to a chosen moment, so reports can be checked across days."""
    db = SessionLocal()
    try:
        db.execute(update(Order).where(Order.order_number == order_number).values(created_at=when))
        db.commit()
    finally:
        db.close()


def utc(year, month, day, hour=12, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


# ---------- access ----------

@pytest.mark.parametrize("path", REPORT_PATHS)
def test_reports_require_admin_login(client, path):
    assert client.get(path).status_code == 401


def test_reports_are_not_on_any_public_route(client):
    paths = client.get("/openapi.json").json()["paths"]
    assert not [p for p in paths if "report" in p and not p.startswith("/api/admin/")]


# ---------- summary ----------

def test_summary_counts_value_units_and_repeat_customers(client, shop):
    h = shop["h"]
    a = place(client, [(shop["oil"]["v1"], 5)], mobile="9876543210")       # 6000.00
    b = place(client, [(shop["oil"]["v2"], 2), (shop["other"]["v1"], 1)], mobile="9876543210")  # 4200 + 1350
    c = place(client, [(shop["other"]["v1"], 4)], mobile="9123456789")     # 5400.00, single order
    gone = place(client, [(shop["oil"]["v1"], 9)], mobile="9123456789")    # cancelled, excluded
    set_status(client, h, order_id_of(client, h, gone["order_number"]), "cancelled")
    set_status(client, h, order_id_of(client, h, a["order_number"]), "confirmed")
    set_status(client, h, order_id_of(client, h, a["order_number"]), "dispatched")
    set_status(client, h, order_id_of(client, h, a["order_number"]), "completed")

    r = client.get("/api/admin/reports/summary", headers=h)
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["internal_order_value"] == "16950.00"          # 6000 + 5550 + 5400
    assert s["active_orders"] == 3
    assert s["wholesale_units"] == 5 + 3 + 4
    assert s["average_order_value"] == "5650.00"
    assert s["completed"] == 1 and s["pending"] == 2 and s["cancelled"] == 1
    assert s["ordering_customers"] == 2
    assert s["repeat_customers"] == 1
    assert s["repeat_rate_percent"] == 50.0
    assert a["order_number"] and b["order_number"] and c["order_number"]


def test_range_filters_orders_by_business_date(client, shop):
    h = shop["h"]
    old = place(client, [(shop["oil"]["v1"], 2)])
    recent = place(client, [(shop["oil"]["v1"], 3)], mobile="9123456789")
    dated(old["order_number"], utc(2026, 3, 10))
    dated(recent["order_number"], utc(2026, 6, 1))

    spring = client.get("/api/admin/reports/summary?date_from=2026-03-01&date_to=2026-03-31", headers=h).json()
    assert spring["active_orders"] == 1 and spring["wholesale_units"] == 2
    june = client.get("/api/admin/reports/summary?date_from=2026-06-01&date_to=2026-06-01", headers=h).json()
    assert june["active_orders"] == 1 and june["wholesale_units"] == 3
    empty = client.get("/api/admin/reports/summary?date_from=2025-01-01&date_to=2025-01-31", headers=h).json()
    assert empty["active_orders"] == 0 and empty["internal_order_value"] == "0.00"
    assert empty["average_order_value"] == "0.00" and empty["repeat_rate_percent"] == 0.0


@pytest.mark.parametrize("query", [
    "date_from=2026-06-10&date_to=2026-06-01",
    "date_from=2000-01-01&date_to=2026-06-01",
])
def test_invalid_ranges_are_refused(client, shop, query):
    assert client.get(f"/api/admin/reports/summary?{query}", headers=shop["h"]).status_code == 422


def test_default_range_covers_the_last_thirty_days(client, shop):
    h = shop["h"]
    recent = place(client, [(shop["oil"]["v1"], 1)])
    dated(recent["order_number"], datetime.now(timezone.utc))
    old = place(client, [(shop["oil"]["v1"], 4)], mobile="9123456789")
    dated(old["order_number"], utc(2020, 1, 15))
    s = client.get("/api/admin/reports/summary", headers=h).json()
    assert s["active_orders"] == 1 and s["wholesale_units"] == 1


# ---------- sales by day ----------

def test_sales_by_day_fills_gaps_and_groups_by_business_date(client, shop):
    h = shop["h"]
    late_utc = place(client, [(shop["oil"]["v1"], 1)])
    # 18:30 UTC on 3 June is 00:00 on 4 June in India, so it belongs to the 4th.
    dated(late_utc["order_number"], utc(2026, 6, 3, hour=18, minute=30))
    series = client.get("/api/admin/reports/sales-by-day?date_from=2026-06-02&date_to=2026-06-05", headers=h).json()["days"]
    assert [d["date"] for d in series] == ["2026-06-02", "2026-06-03", "2026-06-04", "2026-06-05"]
    by_date = {d["date"]: d for d in series}
    assert by_date["2026-06-03"]["order_count"] == 0
    assert by_date["2026-06-04"] == {"date": "2026-06-04", "order_count": 1, "units": 1, "value": "1200.00"}
    assert by_date["2026-06-05"]["value"] == "0.00"


def test_sales_by_day_reconciles_with_the_summary(client, shop):
    h = shop["h"]
    for day, mobile in [(utc(2026, 6, 1), "9876543210"), (utc(2026, 6, 2), "9123456789"), (utc(2026, 6, 2, 9), "9876543210")]:
        placed = place(client, [(shop["oil"]["v1"], 2), (shop["other"]["v1"], 1)], mobile=mobile)
        dated(placed["order_number"], day)
    days = client.get("/api/admin/reports/sales-by-day?date_from=2026-06-01&date_to=2026-06-02", headers=h).json()["days"]
    summary = client.get("/api/admin/reports/summary?date_from=2026-06-01&date_to=2026-06-02", headers=h).json()
    assert sum(Decimal(d["value"]) for d in days) == Decimal(summary["internal_order_value"])
    assert sum(d["order_count"] for d in days) == summary["active_orders"] == 3


# ---------- products and variants ----------

def test_top_products_keep_same_named_products_from_different_agencies_apart(client, shop):
    h = shop["h"]
    place(client, [(shop["oil"]["v1"], 5), (shop["oil"]["v2"], 1)])
    place(client, [(shop["other"]["v1"], 9)], mobile="9123456789")
    rows = client.get("/api/admin/reports/top-items?by=product", headers=h).json()["items"]
    assert len(rows) == 2
    assert [r["units"] for r in rows] == [9, 6]  # sorted by units, not by name
    assert {r["agency_name"] for r in rows} == {"Kisan Oils", "Saffola House"}
    assert rows[1]["value"] == "8100.00"  # Kisan: 5 x 1200 + 1 x 2100


def test_top_variants_show_size_and_pack(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v2"], 3)])
    rows = client.get("/api/admin/reports/top-items?by=variant", headers=h).json()["items"]
    assert rows[0]["variant_name"] == "5 L jar"
    assert rows[0]["sell_as"] == "Box"
    assert rows[0]["pack_contents"] == "4 × 5 L jars"
    assert rows[0]["order_count"] == 1 and rows[0]["units"] == 3
    assert placed["order_number"]


def test_top_items_limit_is_enforced(client, shop):
    assert client.get("/api/admin/reports/top-items?limit=0", headers=shop["h"]).status_code == 422


# ---------- agencies ----------

def test_agency_totals_reconcile_and_shared_orders_count_for_each_agency(client, shop):
    h = shop["h"]
    # One order that spans both agencies.
    place(client, [(shop["oil"]["v1"], 2), (shop["other"]["v1"], 1)])
    place(client, [(shop["other"]["v1"], 3)], mobile="9123456789")
    data = client.get("/api/admin/reports/agencies", headers=h).json()
    summary = client.get("/api/admin/reports/summary", headers=h).json()

    # Order 1: 2 x 1200 (Kisan) + 1 x 1350 (Saffola). Order 2: 3 x 1350 (Saffola).
    assert data["total_value"] == summary["internal_order_value"] == "7800.00"
    by_name = {a["agency_name"]: a for a in data["agencies"]}
    assert by_name["Kisan Oils"]["order_count"] == 1
    assert by_name["Kisan Oils"]["value"] == "2400.00"
    assert by_name["Saffola House"]["order_count"] == 2   # the shared order counts for both agencies
    assert by_name["Saffola House"]["value"] == "5400.00"
    assert sum(Decimal(a["value"]) for a in data["agencies"]) == Decimal(data["total_value"])
    assert round(sum(a["share_percent"] for a in data["agencies"]), 0) == 100


# ---------- customers ----------

def test_customer_frequency_is_sorted_and_measures_the_gap_between_orders(client, shop):
    h = shop["h"]
    first = place(client, [(shop["oil"]["v1"], 1)], mobile="9876543210")
    second = place(client, [(shop["oil"]["v1"], 1)], mobile="9876543210")
    third = place(client, [(shop["oil"]["v1"], 1)], mobile="9876543210")
    lone = place(client, [(shop["oil"]["v1"], 1)], mobile="9123456789")
    dated(first["order_number"], utc(2026, 6, 1))
    dated(second["order_number"], utc(2026, 6, 11))
    dated(third["order_number"], utc(2026, 6, 21))
    dated(lone["order_number"], utc(2026, 6, 5))
    rows = client.get("/api/admin/reports/customers?date_from=2026-06-01&date_to=2026-06-30", headers=h).json()["customers"]
    assert [r["order_count"] for r in rows] == [3, 1]
    assert rows[0]["average_days_between_orders"] == 10.0
    assert rows[1]["average_days_between_orders"] is None
    assert rows[0]["mobile"] == "9876543210"


# ---------- cancelled orders are excluded everywhere ----------

def test_cancelled_orders_do_not_appear_in_any_report(client, shop):
    h = shop["h"]
    placed = place(client, [(shop["oil"]["v1"], 7)])
    set_status(client, h, order_id_of(client, h, placed["order_number"]), "cancelled")
    q = "date_from=2025-01-01&date_to=2026-12-31"
    assert client.get(f"/api/admin/reports/summary?{q}", headers=h).json()["active_orders"] == 0
    assert client.get(f"/api/admin/reports/top-items?{q}", headers=h).json()["items"] == []
    assert client.get(f"/api/admin/reports/agencies?{q}", headers=h).json()["agencies"] == []
    assert client.get(f"/api/admin/reports/customers?{q}", headers=h).json()["customers"] == []
    days = client.get(f"/api/admin/reports/sales-by-day?{q}", headers=h).json()["days"]
    assert all(d["order_count"] == 0 for d in days)


# ---------- demo data ----------

def test_demo_seed_creates_fortune_oil_and_sample_orders_once(client):
    db = SessionLocal()
    try:
        seed(db)
        first = seed_demo_orders(db)
        second = seed_demo_orders(db)
    finally:
        db.close()
    assert first == 4 and second == 0
    h = admin_headers(client)
    summary = client.get("/api/admin/reports/summary", headers=h).json()
    assert summary["active_orders"] == 4
    assert summary["ordering_customers"] == 3
    assert summary["repeat_customers"] == 1  # Sharma General Stores ordered twice
    items = client.get("/api/admin/reports/top-items?by=variant", headers=h).json()["items"]
    assert {i["agency_name"] for i in items} == {"Fortune Oil Agency"}


def test_fortune_oil_is_only_demo_data(client):
    """The application creates no demo agency on its own: an empty database stays empty."""
    h = admin_headers(client)
    assert client.get("/api/catalog/agencies").json() == []
    assert client.get("/api/admin/agencies", headers=h).json() == []
