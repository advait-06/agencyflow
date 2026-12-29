import os
import sys
from pathlib import Path

import bcrypt
from sqlalchemy.engine import make_url

# Configuration must be set before the app modules are imported.
TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://agencyflow:agencyflow@localhost:5432/agencyflow_test",
)
# The session fixture drops the public schema. Refuse ordinary database names.
if not (make_url(TEST_DB_URL).database or "").endswith("_test"):
    raise RuntimeError("Use a disposable PostgreSQL database ending in _test")
TEST_PASSWORD = "correct-horse-battery"
ADMIN_EMAIL = "owner@test.example"

os.environ["DATABASE_URL"] = TEST_DB_URL
os.environ["ADMIN_PASSWORD_HASH"] = bcrypt.hashpw(
    TEST_PASSWORD.encode(), bcrypt.gensalt(rounds=4)
).decode()
os.environ["SESSION_SECRET"] = "test-secret-" + "x" * 40
os.environ["SESSION_TTL_HOURS"] = "12"
os.environ["COOKIE_SECURE"] = "false"

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import inspect, select, text  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdminUser  # noqa: E402
from app.ratelimit import login_throttle  # noqa: E402
from app.services.admin_accounts import create_admin_user  # noqa: E402


def _alembic_config() -> Config:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    return cfg


@pytest.fixture(scope="session")
def migrated_db():
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    command.upgrade(_alembic_config(), "head")
    yield
    command.downgrade(_alembic_config(), "base")
    remaining = [t for t in inspect(engine).get_table_names() if t != "alembic_version"]
    assert remaining == [], f"downgrade left tables behind: {remaining}"


@pytest.fixture
def client(migrated_db):
    """A fresh, empty database and a client with no cookies."""
    login_throttle.clear()
    from app.ratelimit import order_submit_limiter
    from app.routers.customer_auth import registration_limiter

    order_submit_limiter.clear()
    registration_limiter.clear()
    with engine.begin() as conn:
        tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    with TestClient(app) as c:
        yield c


@pytest.fixture
def anon(migrated_db):
    """A client that never signs in. Use it to prove that protected routes refuse anonymous callers."""
    return TestClient(app)


def ensure_test_admin(role: str = "super_admin", email: str = ADMIN_EMAIL) -> None:
    db = SessionLocal()
    try:
        if db.scalar(select(AdminUser.id).where(AdminUser.email == email)) is None:
            create_admin_user(db, email=email, display_name="Test Owner", password=TEST_PASSWORD, role=role)
    finally:
        db.close()


def admin_headers(client: TestClient) -> dict[str, str]:
    """Signs the client in as the test super admin and returns the CSRF header for mutations."""
    ensure_test_admin()
    response = client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": TEST_PASSWORD})
    assert response.status_code == 200, response.text
    return {"X-CSRF-Token": response.json()["csrf_token"]}
