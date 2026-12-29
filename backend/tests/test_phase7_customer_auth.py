"""Customer accounts, sessions, ownership and cross-role isolation (Phase 7)."""

import uuid

import pytest
from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import Customer, CustomerAccount
from tests.conftest import admin_headers
from tests.test_phase5_backend import shop  # noqa: F401  (shared catalogue fixture)

PASSWORD = "customer-pass-2026"


def register(c, mobile="9876543210", shop_name="Sharma General Stores", owner="Ramesh Sharma",
             email=None, password=PASSWORD, confirm=None):
    body = {"shop_name": shop_name, "owner_name": owner, "mobile": mobile,
            "email": email, "password": password, "confirm_password": confirm or password}
    return c.post("/api/customer/register", json=body)


def csrf(response):
    return {"X-CSRF-Token": response.json()["csrf_token"]}


def place_order(c, variant_id, mobile="9876543210", headers=None):
    body = {"shop_name": "Sharma General Stores", "mobile": mobile,
            "client_request_id": str(uuid.uuid4()), "items": [{"variant_id": variant_id, "quantity": 2}]}
    return c.post("/api/orders", json=body, headers=headers or {})


def variant_id(client, shop):
    return shop["oil"]["v1"]


def admin_disable(client, customer_id, active):
    headers = admin_headers(client)
    return client.patch(f"/api/admin/customers/{customer_id}/account", headers=headers, json={"is_active": active})


def db_account(mobile):
    db = SessionLocal()
    try:
        return db.scalar(select(CustomerAccount).join(Customer).where(Customer.mobile_normalized == mobile))
    finally:
        db.close()


# ---------- registration ----------

def test_registration_creates_an_account_and_signs_the_customer_in(client):
    r = register(client, email="Owner@Sharma.example")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["profile"]["mobile"] == "9876543210"
    assert body["profile"]["email"] == "owner@sharma.example"
    assert body["csrf_token"]
    cookie = r.headers["set-cookie"].lower()
    assert "agencyflow_customer=" in cookie and "httponly" in cookie and "samesite=lax" in cookie


def test_passwords_are_hashed_and_never_returned(client):
    r = register(client)
    text = r.text
    assert PASSWORD not in text and "$argon2" not in text and "password_hash" not in text
    assert db_account("9876543210").password_hash.startswith("$argon2id$")
    session = client.get("/api/customer/session").text
    assert "password" not in session.lower() and "$argon2" not in session


@pytest.mark.parametrize("mobile", ["+91 98765 43210", "09876543210", "9876543210", "919876543210"])
def test_mobile_numbers_are_normalised_so_duplicates_are_caught(client, anon, mobile):
    assert register(client, mobile="9876543210").status_code == 201
    dup = register(anon, mobile=mobile, email=None)
    assert dup.status_code == 409


def test_invalid_input_is_rejected(client):
    assert register(client, mobile="12345").status_code == 422
    assert register(client, mobile="5876543210").status_code == 422
    assert register(client, password="short-pass", confirm="short-pass").status_code == 422
    assert register(client, password=PASSWORD, confirm="different-password-1").status_code == 422
    assert register(client, email="not-an-email").status_code == 422
    assert register(client, shop_name=" ").status_code == 422


def test_duplicate_email_is_rejected_case_insensitively(client, anon):
    assert register(client, email="owner@sharma.example").status_code == 201
    dup = register(anon, mobile="9123456789", owner="Other Person", email="OWNER@sharma.example")
    assert dup.status_code == 409


def test_existing_guest_customer_is_linked_not_duplicated(client, shop, anon):
    """A matching phone number alone must never grant access to guest history."""
    placed = place_order(anon, variant_id(client, shop), mobile="9876543210")
    assert placed.status_code == 201
    db = SessionLocal()
    try:
        before = db.scalar(select(func.count(Customer.id)))
    finally:
        db.close()

    r = register(client, mobile="+91 98765 43210")
    assert r.status_code == 201
    db = SessionLocal()
    try:
        assert db.scalar(select(func.count(Customer.id))) == before == 1
        account = db.scalar(select(CustomerAccount))
        assert account.customer.mobile_normalized == "9876543210"
    finally:
        db.close()
    orders = client.get("/api/customer/orders").json()
    assert orders["items"] == []


# ---------- sign-in ----------

def test_sign_in_with_any_format_of_the_mobile_number(client, anon):
    register(client)
    for mobile in ("9876543210", "+91 98765-43210", "098765 43210"):
        r = anon.post("/api/customer/login", json={"mobile": mobile, "password": PASSWORD})
        assert r.status_code == 200, mobile
        anon.cookies.clear()


def test_wrong_password_and_unknown_mobile_give_the_same_message(client, anon):
    register(client)
    wrong = anon.post("/api/customer/login", json={"mobile": "9876543210", "password": "nope-nope-nope-1"})
    unknown = anon.post("/api/customer/login", json={"mobile": "9123456789", "password": "nope-nope-nope-1"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_five_wrong_passwords_lock_the_customer_account(client, anon):
    from app.ratelimit import login_throttle

    register(client)
    for _ in range(5):
        anon.post("/api/customer/login", json={"mobile": "9876543210", "password": "wrong-password-1"})
        login_throttle.clear()
    locked = anon.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD})
    assert locked.status_code == 423


def test_logout_ends_the_customer_session(client):
    register(client)
    assert client.get("/api/customer/profile").status_code == 200
    assert client.post("/api/customer/logout", headers=csrf(client.get("/api/customer/session"))).status_code == 200
    assert client.get("/api/customer/profile").status_code == 401


# ---------- disabled accounts ----------

def test_disabled_account_cannot_sign_in_and_existing_sessions_end(client, anon):
    r = register(client)
    customer_id = r.json()["profile"]["customer_id"]
    assert client.get("/api/customer/profile").status_code == 200
    assert admin_disable(client, customer_id, False).status_code == 200

    assert client.get("/api/customer/profile").status_code == 401
    right = anon.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD})
    assert right.status_code == 403 and "disabled" in right.json()["detail"]
    wrong = anon.post("/api/customer/login", json={"mobile": "9876543210", "password": "nope-nope-nope-1"})
    assert wrong.status_code == 401  # a wrong password is never told that the account is disabled


def test_reactivated_account_can_sign_in_again(client, anon):
    customer_id = register(client).json()["profile"]["customer_id"]
    admin_disable(client, customer_id, False)
    admin_disable(client, customer_id, True)
    assert anon.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD}).status_code == 200


# ---------- profile and password ----------

def test_profile_can_be_read_and_edited_but_not_the_mobile_number(client):
    register(client, email="owner@sharma.example")
    profile = client.get("/api/customer/profile").json()
    assert profile["mobile"] == "9876543210" and profile["owner_name"] == "Ramesh Sharma"
    csrf_headers = {"X-CSRF-Token": client.get("/api/customer/session").json()["csrf_token"]}
    r = client.patch("/api/customer/profile", headers=csrf_headers, json={"owner_name": "Ramesh K. Sharma", "shop_name": "Sharma Stores"})
    assert r.status_code == 200 and r.json()["owner_name"] == "Ramesh K. Sharma" and r.json()["shop_name"] == "Sharma Stores"
    assert client.patch("/api/customer/profile", headers=csrf_headers, json={"mobile": "9000000000"}).status_code == 422
    cleared = client.patch("/api/customer/profile", headers=csrf_headers, json={"email": ""})
    assert cleared.status_code == 200 and cleared.json()["email"] is None


def test_profile_email_must_stay_unique(client, anon):
    register(client, email="first@sharma.example")
    register(anon, mobile="9123456789", owner="Other Person", email="second@sharma.example")
    anon.cookies.clear()
    other_headers = {"X-CSRF-Token": anon.post("/api/customer/login", json={"mobile": "9123456789", "password": PASSWORD}).json()["csrf_token"]}
    r = anon.patch("/api/customer/profile", headers=other_headers, json={"email": "first@sharma.example"})
    assert r.status_code == 409


def test_password_change_requires_the_current_password_and_ends_other_sessions(client, anon):
    register(client)
    other = anon.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD})
    assert other.status_code == 200
    headers = csrf(client.get("/api/customer/session"))
    assert client.post("/api/customer/password", headers=headers, json={
        "current_password": "wrong-current-1", "new_password": "brand-new-pass-2026", "confirm_password": "brand-new-pass-2026"}).status_code == 400
    r = client.post("/api/customer/password", headers=headers, json={
        "current_password": PASSWORD, "new_password": "brand-new-pass-2026", "confirm_password": "brand-new-pass-2026"})
    assert r.status_code == 200 and r.json()["other_sessions_revoked"] == 1
    assert client.get("/api/customer/profile").status_code == 200
    anon.cookies.clear()
    assert anon.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD}).status_code == 401
    assert anon.post("/api/customer/login", json={"mobile": "9876543210", "password": "brand-new-pass-2026"}).status_code == 200


# ---------- ownership: a customer sees only their own orders ----------

def test_customer_a_cannot_read_customer_b_order_by_changing_the_id(client, anon, shop):
    """Customer A and customer B each order once. A changes the path to B's order id and is refused."""
    register(client, mobile="9876543210", shop_name="Shop A")
    a_headers = csrf(client.get("/api/customer/session"))
    order_a = place_order(client, variant_id(client, shop), mobile="9876543210", headers=a_headers).json()

    register(anon, mobile="9123456789", owner="Shop B Owner", shop_name="Shop B")
    b_headers = csrf(anon.get("/api/customer/session"))
    order_b = place_order(anon, variant_id(client, shop), mobile="9123456789", headers=b_headers).json()

    # Customers never see other customers' order ids, so look B's id up through the admin list.
    admin = admin_headers(client)
    b_id = client.get(f"/api/admin/orders?q={order_b['order_number']}", headers=admin).json()["items"][0]["id"]

    # Signing in as the admin in the same client replaced the customer cookie, so sign A in again.
    client.cookies.delete("agencyflow_admin")
    client.post("/api/customer/login", json={"mobile": "9876543210", "password": PASSWORD})
    mine = client.get("/api/customer/orders").json()["items"]
    assert [o["order_number"] for o in mine] == [order_a["order_number"]]
    assert client.get(f"/api/customer/orders/{b_id}").status_code == 404
    assert client.get(f"/api/customer/orders/{uuid.uuid4()}").status_code == 404
    own_id = mine[0]["id"]
    assert client.get(f"/api/customer/orders/{own_id}").status_code == 200


def test_customer_order_detail_has_no_money_fields(client, shop):
    a = register(client)
    place_order(client, variant_id(client, shop), headers=csrf(a))
    order_id = client.get("/api/customer/orders").json()["items"][0]["id"]
    body = client.get(f"/api/customer/orders/{order_id}").json()
    text = str(body).lower()
    for word in ("price", "amount", "value", "gst", "payable", "subtotal", "total_value", "internal"):
        assert word not in text, word
    assert "unit_price" not in text


def test_signed_in_customer_must_order_with_their_own_mobile(client, shop):
    a = register(client)
    headers = csrf(a)
    variant = variant_id(client, shop)
    assert place_order(client, variant, mobile="9123456789", headers=headers).status_code == 403
    assert place_order(client, variant, mobile="9876543210", headers=headers).status_code == 201


def test_signed_in_order_needs_the_csrf_header(client, shop):
    register(client)
    assert place_order(client, variant_id(client, shop), mobile="9876543210").status_code == 403


def test_guest_checkout_still_works_alongside_accounts(anon, shop):
    assert place_order(anon, variant_id(anon, shop), mobile="9000000777").status_code == 201


# ---------- cross-role isolation ----------

def test_customers_cannot_reach_admin_routes_and_admins_cannot_reach_customer_routes(client, anon):
    register(client)
    assert client.get("/api/admin/session").status_code == 401
    assert client.get("/api/admin/agencies").status_code == 401
    assert client.get("/api/admin/customers").status_code == 401

    admin_headers(anon)
    anon.cookies.delete("agencyflow_customer") if "agencyflow_customer" in anon.cookies else None
    assert anon.get("/api/customer/profile").status_code == 401
    assert anon.get("/api/customer/orders").status_code == 401


def test_admin_session_cookie_is_not_a_customer_session(client):
    admin_headers(client)
    assert client.get("/api/customer/profile").status_code == 401


def test_customer_cookie_is_not_an_admin_session(client):
    register(client)
    assert client.get("/api/admin/session").status_code == 401
    assert client.get("/api/admin/overview").status_code == 401


def test_password_reset_is_honestly_reported_as_unavailable(client):
    assert client.get("/api/catalog/config").json()["password_reset_available"] is False


def test_guest_cannot_rename_or_add_orders_to_registered_account(client, anon, shop):
    register(client, mobile="9876543210", shop_name="Original Shop")
    assert place_order(anon, variant_id(client, shop), mobile="9876543210").status_code == 201
    assert client.get("/api/customer/session").json()["profile"]["shop_name"] == "Original Shop"
    assert client.get("/api/customer/orders").json()["items"] == []
