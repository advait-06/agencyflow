"""
Database management, for super admins only.

There is no SQL console. Every query here is fixed in the code: table names come from an
allowlist, and nothing the browser sends is placed in SQL.
"""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import delete, text
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_super_admin
from app.models import AuthSession

router = APIRouter(prefix="/api/admin/database", tags=["database"], dependencies=[Depends(require_super_admin)])

COUNTED_TABLES = (
    "agencies", "brands", "categories", "products", "product_variants", "price_audit_logs",
    "customers", "customer_accounts", "orders", "order_items", "order_status_events",
    "admin_users", "auth_sessions", "admin_notifications",
)
PURGE_AFTER_DAYS = 30


@router.get("/status")
def status(db: Session = Depends(get_db)) -> dict:
    database = db.scalar(text("SELECT current_database()"))
    version = db.scalar(text("SHOW server_version"))
    revision = db.scalar(text("SELECT version_num FROM alembic_version")) if _has_table(db, "alembic_version") else None
    tables = []
    for name in COUNTED_TABLES:  # allowlisted names only
        count = db.scalar(text(f"SELECT count(*) FROM {name}"))
        tables.append({"name": name, "rows": int(count or 0)})
    return {
        "database": database,
        "server_version": version,
        "migration_revision": revision,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "tables": tables,
    }


@router.post("/purge-expired-sessions")
def purge_expired_sessions(db: Session = Depends(get_db)) -> dict[str, int]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=PURGE_AFTER_DAYS)
    result = db.execute(
        delete(AuthSession).where(AuthSession.expires_at < cutoff)
    )
    db.commit()
    return {"removed": result.rowcount or 0}


def _has_table(db: Session, name: str) -> bool:
    return bool(db.scalar(text("SELECT to_regclass(:name)"), {"name": name}))
