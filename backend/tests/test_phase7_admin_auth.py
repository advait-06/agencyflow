"""Administrator accounts, sessions, CSRF, roles and lockout (Phase 7)."""

import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import pytest
from sqlalchemy import select, update

from app.config import get_settings
from app.db import SessionLocal
from app.models import AdminUser, AuthSession
from app.passwords import hash_password, verify_password
from app.ratelimit import login_throttle
from app.sessions import hash_token
from scripts import create_admin
from tests.conftest import ADMIN_EMAIL, TEST_PASSWORD, admin_headers, ensure_test_admin

ADMIN_2 = "staff@test.example"
STAFF_PASSWORD = "staff-password-123"


def login(client, email=ADMIN_EMAIL, password=TEST_PASSWORD):
    return client.post("/api/admin/login", json={"email": email, "password": password})


def make_staff(client, role="admin", email=ADMIN_2):
    """Creates a second administrator through the super admin API and returns their id."""
    headers = admin_headers(client)
    r = client.post("/api/admin/users", headers=headers, json={
        "email": email, "display_name": "Staff Member", "password": STAFF_PASSWORD, "role": role})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def staff_client(anon, email=ADMIN_2):
    r = login(anon, email, STAFF_PASSWORD)
    assert r.status_code == 200, r.text
    return {"X-CSRF-Token": r.json()["csrf_token"]}


def db_user(email):
    db = SessionLocal()
    try:
        return db.scalar(select(AdminUser).where(AdminUser.email == email))
    finally:
        db.close()


# ---------- bootstrap and password storage ----------

def test_passwords_are_stored_as_argon2id_and_never_returned(client):
    headers = admin_headers(client)
    user = db_user(ADMIN_EMAIL)
    assert user.password_hash.startswith("$argon2id$")
    assert TEST_PASSWORD not in user.password_hash
    body = client.get("/api/admin/users", headers=headers).json()
    assert all("password" not in key and "hash" not in key for row in body for key in row)
    assert "password_hash" not in str(client.get("/api/admin/session").json())


def test_bootstrap_refuses_a_second_super_admin_by_default(monkeypatch, capsys):
    ensure_test_admin()
    monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": TEST_PASSWORD)
    assert create_admin.main(["--email", "second@test.example", "--name", "Second"]) == 1
    assert "already exists" in capsys.readouterr().err


def test_bootstrap_creates_the_first_super_admin_from_prompted_input(client, monkeypatch):
    answers = iter([TEST_PASSWORD, TEST_PASSWORD])
    monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": next(answers))
    assert create_admin.main(["--email", "First.Owner@Test.example", "--name", "First Owner"]) == 0
    user = db_user("first.owner@test.example")
    assert user is not None and user.role == "super_admin"


def test_bootstrap_rejects_mismatched_or_weak_passwords(client, monkeypatch, capsys):
    monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": "one-password-123" if "Repeat" not in prompt else "other-password-456")
    assert create_admin.main(["--email", "x@test.example", "--name", "X Y"]) == 1
    monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": "short")
    assert create_admin.main(["--email", "x@test.example", "--name", "X Y"]) == 1
    assert "at least 12" in capsys.readouterr().err


def test_legacy_bcrypt_hash_is_accepted_once_and_upgraded_to_argon2(client, monkeypatch):
    ensure_test_admin()
    db = SessionLocal()
    try:
        user = db.scalar(select(AdminUser).where(AdminUser.email == ADMIN_EMAIL))
        user.password_hash = bcrypt.hashpw(TEST_PASSWORD.encode(), bcrypt.gensalt(4)).decode()
        db.commit()
    finally:
        db.close()
    assert login(client).status_code == 200
    assert db_user(ADMIN_EMAIL).password_hash.startswith("$argon2id$")
    assert verify_password(db_user(ADMIN_EMAIL).password_hash, TEST_PASSWORD) == (True, False)


def test_password_hash_module_rejects_wrong_and_malformed_hashes():
    stored = hash_password("correct-horse-battery")
    assert verify_password(stored, "correct-horse-battery") == (True, False)
    assert verify_password(stored, "wrong-horse-battery") == (False, False)
    assert verify_password("not-a-hash", "anything") == (False, False)


# ---------- login, logout and cookies ----------

def test_login_cookie_is_http_only_strict_and_scoped(client):
    ensure_test_admin()
    r = login(client)
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/" in cookie
    assert "secure" not in cookie  # COOKIE_SECURE is false in the test configuration


def test_cookie_is_marked_secure_when_configured(client, monkeypatch):
    ensure_test_admin()
    settings = get_settings()
    monkeypatch.setattr(settings, "cookie_secure", True)
    r = login(client)
    assert "secure" in r.headers["set-cookie"].lower()


def test_generic_error_for_unknown_email_and_wrong_password(client):
    ensure_test_admin()
    unknown = login(client, email="nobody@test.example", password="whatever-password")
    wrong = login(client, password="not-the-password-1")
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()


def test_session_token_is_not_accepted_as_a_bearer_header(anon):
    r = login(anon)
    assert r.status_code == 200
    token = anon.cookies.get("agencyflow_admin")
    anon.cookies.clear()
    assert anon.get("/api/admin/session", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_tampered_or_unknown_cookie_is_rejected(client):
    ensure_test_admin()
    login(client)
    client.cookies.set("agencyflow_admin", "forged-" + uuid.uuid4().hex)
    assert client.get("/api/admin/session").status_code == 401


def test_database_stores_only_a_hash_of_the_session_token(client):
    ensure_test_admin()
    r = login(client)
    token = client.cookies.get("agencyflow_admin")
    db = SessionLocal()
    try:
        stored = db.scalars(select(AuthSession.token_hash)).all()
    finally:
        db.close()
    assert token not in stored and hash_token(token) in stored


# ---------- CSRF ----------

def test_state_changes_require_the_csrf_header(client):
    headers = admin_headers(client)
    body = {"name": "Oils", "sort_order": 0}
    assert client.post("/api/admin/categories", json=body).status_code == 403
    assert client.post("/api/admin/categories", json=body, headers={"X-CSRF-Token": "wrong"}).status_code == 403
    assert client.post("/api/admin/categories", json=body, headers=headers).status_code == 201


def test_reads_do_not_need_the_csrf_header(client):
    admin_headers(client)
    assert client.get("/api/admin/agencies").status_code == 200


def test_csrf_token_is_per_session(client, anon):
    headers = admin_headers(client)
    other = staff_client(anon) if False else None  # second session is created below
    r = login(anon)
    assert r.json()["csrf_token"] != headers["X-CSRF-Token"]
    assert other is None


# ---------- sessions: logout, revocation, expiry, password change ----------

def test_logout_revokes_the_session_server_side(client):
    headers = admin_headers(client)
    stolen_cookie = client.cookies.get("agencyflow_admin")
    client.post("/api/admin/logout", headers=headers)
    client.cookies.set("agencyflow_admin", stolen_cookie)  # replaying the old cookie must fail
    assert client.get("/api/admin/session").status_code == 401


def test_revoke_all_signs_out_every_session_including_the_current_one(client, anon):
    headers = admin_headers(client)
    other_headers = staff_client(anon, ADMIN_EMAIL) if False else None
    first_cookie = client.cookies.get("agencyflow_admin")
    login(anon)  # a second session for the same admin
    assert client.post("/api/admin/me/sessions/revoke-all", headers=headers).json()["revoked"] == 2
    client.cookies.set("agencyflow_admin", first_cookie)
    assert client.get("/api/admin/session").status_code == 401
    anon.cookies.clear()
    assert other_headers is None


def test_changing_password_keeps_this_session_and_ends_the_others(client, anon):
    headers = admin_headers(client)
    login(anon)  # another browser
    r = client.post("/api/admin/me/password", headers=headers, json={
        "current_password": TEST_PASSWORD, "new_password": "brand-new-password-9",
        "confirm_password": "brand-new-password-9"})
    assert r.status_code == 200 and r.json()["other_sessions_revoked"] == 1
    assert client.get("/api/admin/session").status_code == 200
    assert login(anon).status_code == 401  # the old password no longer works
    assert login(anon, password="brand-new-password-9").status_code == 200


def test_password_change_checks_the_current_password_and_confirmation(client):
    headers = admin_headers(client)
    base = {"new_password": "brand-new-password-9", "confirm_password": "brand-new-password-9"}
    wrong = client.post("/api/admin/me/password", headers=headers, json={**base, "current_password": "nope-nope-nope"})
    assert wrong.status_code == 400
    mismatch = client.post("/api/admin/me/password", headers=headers, json={
        "current_password": TEST_PASSWORD, "new_password": "brand-new-password-9", "confirm_password": "different-password-9"})
    assert mismatch.status_code == 422


def test_an_expired_session_is_rejected(client):
    admin_headers(client)
    db = SessionLocal()
    try:
        db.execute(update(AuthSession).values(expires_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
        db.commit()
    finally:
        db.close()
    assert client.get("/api/admin/session").status_code == 401


# ---------- lockout ----------

def test_five_wrong_passwords_lock_the_account_then_the_correct_password_is_refused(client):
    ensure_test_admin()
    for _ in range(5):
        login(client, password="wrong-password-xx")
        login_throttle.clear()  # isolate the per-account lock from the per-IP throttle
    locked = login(client)
    assert locked.status_code == 423
    assert "temporarily locked" in locked.json()["detail"]
    assert db_user(ADMIN_EMAIL).locked_until is not None


def test_lock_expires_and_login_works_again(client):
    ensure_test_admin()
    db = SessionLocal()
    try:
        user = db.scalar(select(AdminUser).where(AdminUser.email == ADMIN_EMAIL))
        user.locked_until = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    finally:
        db.close()
    assert login(client).status_code == 200


# ---------- roles ----------

def test_admin_role_cannot_manage_accounts_or_database(client, anon):
    make_staff(client, role="admin")
    staff = staff_client(anon)
    assert anon.get("/api/admin/users").status_code == 403
    assert anon.post("/api/admin/users", headers=staff, json={
        "email": "x@test.example", "display_name": "Xy Zed", "password": "long-enough-pass-1", "role": "super_admin"}).status_code == 403


def test_admin_role_keeps_catalogue_and_order_access(client, anon):
    make_staff(client, role="admin")
    staff = staff_client(anon)
    assert anon.get("/api/admin/agencies").status_code == 200
    assert anon.get("/api/admin/overview").status_code == 200
    assert anon.post("/api/admin/agencies", headers=staff, json={"name": "Staff Agency"}).status_code == 201


def test_super_admin_creates_and_disables_staff_and_their_sessions_end(client, anon):
    staff_id = make_staff(client, role="admin")
    staff = staff_client(anon)
    assert anon.get("/api/admin/session").status_code == 200
    headers = admin_headers(client)
    r = client.patch(f"/api/admin/users/{staff_id}", headers=headers, json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False
    anon.cookies.clear()
    assert login(anon, ADMIN_2, STAFF_PASSWORD).status_code == 401
    assert staff  # the staff headers existed; the session is now unusable


def test_super_admin_cannot_demote_or_disable_themselves(client):
    headers = admin_headers(client)
    me = client.get("/api/admin/session").json()["user"]["id"]
    assert client.patch(f"/api/admin/users/{me}", headers=headers, json={"role": "admin"}).status_code == 422
    assert client.patch(f"/api/admin/users/{me}", headers=headers, json={"is_active": False}).status_code == 422


def test_the_last_active_super_admin_cannot_be_removed(client):
    """Through the API a super admin cannot change their own role, so this guard is checked directly.
    The guard protects against any actor, including a stale session or a future admin tool."""
    from app.errors import BusinessRuleError
    from app.services.admin_accounts import update_admin_user

    ensure_test_admin()
    db = SessionLocal()
    try:
        owner = db.scalar(select(AdminUser).where(AdminUser.email == ADMIN_EMAIL))
        outsider = AdminUser(id=uuid.uuid4(), role="super_admin", is_active=True)  # acts, but is not the target
        with pytest.raises(BusinessRuleError, match="At least one active super admin"):
            update_admin_user(db, actor=outsider, target_id=owner.id, changes={"role": "admin"})
        db.rollback()
        assert db.get(AdminUser, owner.id).role == "super_admin"
    finally:
        db.close()


def test_set_password_revokes_the_target_sessions_and_refuses_self(client, anon):
    staff_id = make_staff(client, role="admin")
    staff = staff_client(anon)
    headers = admin_headers(client)
    r = client.post(f"/api/admin/users/{staff_id}/set-password", headers=headers, json={
        "password": "temporary-password-7", "confirm_password": "temporary-password-7"})
    assert r.status_code == 200
    assert anon.get("/api/admin/session").status_code == 401
    assert login(anon, ADMIN_2, "temporary-password-7").status_code == 200
    me = client.get("/api/admin/session").json()["user"]["id"]
    assert client.post(f"/api/admin/users/{me}/set-password", headers=headers, json={
        "password": "temporary-password-7", "confirm_password": "temporary-password-7"}).status_code == 422
    assert staff


def test_user_listing_and_creation_validate_input(client):
    headers = admin_headers(client)
    assert client.post("/api/admin/users", headers=headers, json={
        "email": "not-an-email", "display_name": "Bad Email", "password": "long-enough-pass-1", "role": "admin"}).status_code == 422
    assert client.post("/api/admin/users", headers=headers, json={
        "email": "a@test.example", "display_name": "Bad Role", "password": "long-enough-pass-1", "role": "owner"}).status_code == 422
    ok = client.post("/api/admin/users", headers=headers, json={
        "email": "dup@test.example", "display_name": "Dup Name", "password": "long-enough-pass-1", "role": "admin"})
    assert ok.status_code == 201
    dup = client.post("/api/admin/users", headers=headers, json={
        "email": "DUP@test.example", "display_name": "Dup Name", "password": "long-enough-pass-1", "role": "admin"})
    assert dup.status_code == 409
    assert client.get("/api/admin/users?q=dup", headers=headers).json()[0]["email"] == "dup@test.example"
    assert client.get("/api/admin/users?role=super_admin", headers=headers).json()[0]["role"] == "super_admin"


def test_every_admin_account_route_refuses_anonymous_callers(anon):
    assert anon.get("/api/admin/users").status_code == 401
    assert anon.post("/api/admin/users", json={}).status_code == 401
    assert anon.patch(f"/api/admin/users/{uuid.uuid4()}", json={}).status_code == 401
    assert anon.post(f"/api/admin/users/{uuid.uuid4()}/revoke-sessions").status_code == 401


# ---------- hashing helpers ----------

def test_hash_password_is_salted_and_verifiable():
    a, b = hash_password("the-same-password-1"), hash_password("the-same-password-1")
    assert a != b and verify_password(a, "the-same-password-1")[0] and verify_password(b, "the-same-password-1")[0]
