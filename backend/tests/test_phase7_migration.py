"""Migration 0004 keeps existing customers, orders and history, and can be reversed safely."""

import uuid

from alembic import command
from sqlalchemy import inspect, text

from app.db import engine
from tests.conftest import _alembic_config


def _count(table: str) -> int:
    with engine.connect() as conn:
        return conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()


def test_existing_customers_and_orders_survive_upgrade_and_downgrade(client):
    # Start from the schema as it was before phase 7 (revision 0003) and add real-looking data.
    command.downgrade(_alembic_config(), "0003")
    customer_id = uuid.uuid4()
    order_id = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO customers (id, mobile_normalized, shop_name, created_at, updated_at) "
                          "VALUES (:id, '9876543210', 'Legacy Shop', now(), now())"), {"id": customer_id})
        conn.execute(text("INSERT INTO orders (id, order_number, customer_id, shop_name_snapshot, mobile_snapshot, status, "
                          "item_count, total_units, internal_value, created_at, updated_at) "
                          "VALUES (:id, 'ORD-900001', :cid, 'Legacy Shop', '9876543210', 'pending', 1, 4, 4800.00, now(), now())"),
                     {"id": order_id, "cid": customer_id})
    before = (_count("customers"), _count("orders"))

    command.upgrade(_alembic_config(), "head")
    assert (_count("customers"), _count("orders")) == before
    with engine.connect() as conn:
        row = conn.execute(text("SELECT shop_name, mobile_normalized FROM customers WHERE id = :id"), {"id": customer_id}).one()
        assert row == ("Legacy Shop", "9876543210")
        assert conn.execute(text("SELECT internal_value FROM orders WHERE id = :id"), {"id": order_id}).scalar_one() == 4800
    names = set(inspect(engine).get_table_names())
    assert {"admin_users", "auth_sessions", "customer_accounts"} <= names

    command.downgrade(_alembic_config(), "0003")
    assert (_count("customers"), _count("orders")) == before
    assert "customer_accounts" not in set(inspect(engine).get_table_names())

    command.upgrade(_alembic_config(), "head")
    assert (_count("customers"), _count("orders")) == before
