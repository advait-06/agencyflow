import uuid

from app.ratelimit import login_throttle
from tests.conftest import admin_headers


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# ---------- authentication (accounts and sessions; see test_phase7_admin_auth.py for depth) ----------

def test_health_is_public(client):
    assert client.get("/api/health").status_code == 200


def test_wrong_password_is_rejected(client):
    from tests.conftest import ensure_test_admin, ADMIN_EMAIL
    ensure_test_admin()
    r = client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": "wrong-password-here"})
    assert r.status_code == 401


def test_correct_password_sets_a_session_cookie_and_returns_a_csrf_token(client):
    from tests.conftest import ensure_test_admin, ADMIN_EMAIL, TEST_PASSWORD
    ensure_test_admin()
    r = client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": TEST_PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["csrf_token"] and body["user"]["role"] == "super_admin"
    assert "token" not in body
    assert "agencyflow_admin" in r.headers["set-cookie"]


def test_admin_routes_require_a_session(anon):
    assert anon.get("/api/admin/session").status_code == 401
    assert anon.get("/api/admin/agencies").status_code == 401
    assert anon.post("/api/admin/categories", json={"name": "Oils"}).status_code == 401


def test_valid_session_is_accepted(client):
    headers = admin_headers(client)
    r = client.get("/api/admin/session", headers=headers)
    assert r.status_code == 200
    assert r.json()["authenticated"] is True
    assert r.json()["role"] == "super_admin"


def test_session_is_revoked_on_logout(client):
    headers = admin_headers(client)
    assert client.get("/api/admin/session").status_code == 200
    assert client.post("/api/admin/logout", headers=headers).status_code == 200
    assert client.get("/api/admin/session").status_code == 401


def test_login_is_throttled_after_repeated_failures(client):
    from tests.conftest import ensure_test_admin, ADMIN_EMAIL, TEST_PASSWORD
    ensure_test_admin()
    for _ in range(5):
        client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": "wrong-password-here"})
    r = client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": TEST_PASSWORD})
    assert r.status_code == 429
    login_throttle.clear()


# ---------- agencies ----------

def test_create_agency_generates_unique_slugs(client):
    h = admin_headers(client)
    first = client.post("/api/admin/agencies", json={"name": "Fortune Oil Agency"}, headers=h)
    second = client.post("/api/admin/agencies", json={"name": "Fortune Oil Agency"}, headers=h)
    assert first.status_code == 201
    assert first.json()["slug"] == "fortune-oil-agency"
    assert second.json()["slug"] == "fortune-oil-agency-2"


def test_agency_rejects_unsafe_logo_url_and_blank_name(client):
    h = admin_headers(client)
    bad_url = client.post(
        "/api/admin/agencies",
        json={"name": "Agency X", "logo_url": "javascript:alert(1)"},
        headers=h,
    )
    blank = client.post("/api/admin/agencies", json={"name": "   "}, headers=h)
    assert bad_url.status_code == 422
    assert blank.status_code == 422


def test_agency_update_and_deactivate(client):
    h = admin_headers(client)
    agency = client.post("/api/admin/agencies", json={"name": "Agency Two"}, headers=h).json()
    r = client.patch(
        f"/api/admin/agencies/{agency['id']}",
        json={"is_active": False, "description": "  Edible oils  "},
        headers=h,
    )
    assert r.status_code == 200
    assert r.json()["is_active"] is False
    assert r.json()["description"] == "Edible oils"
    assert r.json()["slug"] == "agency-two"  # slug is fixed after creation


def test_agency_cannot_be_set_to_null(client):
    h = admin_headers(client)
    agency = client.post("/api/admin/agencies", json={"name": "Agency Three"}, headers=h).json()
    r = client.patch(f"/api/admin/agencies/{agency['id']}", json={"name": None}, headers=h)
    assert r.status_code == 422


def test_unknown_agency_returns_404(client):
    h = admin_headers(client)
    r = client.get(f"/api/admin/agencies/{uuid.uuid4()}", headers=h)
    assert r.status_code == 404


# ---------- categories ----------

def test_category_tree_is_limited_to_two_levels(client):
    h = admin_headers(client)
    oils = client.post("/api/admin/categories", json={"name": "Edible Oils"}, headers=h).json()
    fortune = client.post(
        "/api/admin/categories",
        json={"name": "Fortune", "parent_id": oils["id"]},
        headers=h,
    )
    assert fortune.status_code == 201

    too_deep = client.post(
        "/api/admin/categories",
        json={"name": "Sunflower", "parent_id": fortune.json()["id"]},
        headers=h,
    )
    assert too_deep.status_code == 422


def test_category_cannot_become_its_own_parent_or_cycle(client):
    h = admin_headers(client)
    oils = client.post("/api/admin/categories", json={"name": "Edible Oils"}, headers=h).json()
    fortune = client.post(
        "/api/admin/categories",
        json={"name": "Fortune", "parent_id": oils["id"]},
        headers=h,
    ).json()

    self_parent = client.patch(
        f"/api/admin/categories/{oils['id']}", json={"parent_id": oils["id"]}, headers=h
    )
    cycle = client.patch(
        f"/api/admin/categories/{oils['id']}", json={"parent_id": fortune["id"]}, headers=h
    )
    assert self_parent.status_code == 422
    assert cycle.status_code == 422


def test_category_with_children_cannot_move_under_another(client):
    h = admin_headers(client)
    oils = client.post("/api/admin/categories", json={"name": "Edible Oils"}, headers=h).json()
    rice = client.post("/api/admin/categories", json={"name": "Rice & Grains"}, headers=h).json()
    client.post("/api/admin/categories", json={"name": "Fortune", "parent_id": oils["id"]}, headers=h)

    r = client.patch(f"/api/admin/categories/{oils['id']}", json={"parent_id": rice["id"]}, headers=h)
    assert r.status_code == 422


def test_subcategory_can_be_promoted_to_top_level(client):
    h = admin_headers(client)
    oils = client.post("/api/admin/categories", json={"name": "Edible Oils"}, headers=h).json()
    fortune = client.post(
        "/api/admin/categories", json={"name": "Fortune", "parent_id": oils["id"]}, headers=h
    ).json()
    r = client.patch(f"/api/admin/categories/{fortune['id']}", json={"parent_id": None}, headers=h)
    assert r.status_code == 200
    assert r.json()["parent_id"] is None


def test_category_parent_must_exist(client):
    h = admin_headers(client)
    r = client.post(
        "/api/admin/categories",
        json={"name": "Orphan", "parent_id": str(uuid.uuid4())},
        headers=h,
    )
    assert r.status_code == 404


def test_category_list_returns_created_items(client):
    h = admin_headers(client)
    client.post("/api/admin/categories", json={"name": "FMCG", "sort_order": 2}, headers=h)
    client.post("/api/admin/categories", json={"name": "Biscuits", "sort_order": 1}, headers=h)
    names = [c["name"] for c in client.get("/api/admin/categories", headers=h).json()]
    assert names == ["Biscuits", "FMCG"]
