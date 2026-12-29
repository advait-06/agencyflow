"""order status history and admin alerts

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-27

Adds an append-only status history and an in-app alert table. Existing orders
get one history entry each, so every order shows how it was placed.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The type already exists (created by 0001). These columns only reference it.
ORDER_STATUS = postgresql.ENUM("pending", "confirmed", "dispatched", "completed", "cancelled", name="order_status", create_type=False)


def upgrade() -> None:
    op.create_table(
        "order_status_events",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("from_status", ORDER_STATUS, nullable=True),
        sa.Column("to_status", ORDER_STATUS, nullable=False),
        sa.Column("note", sa.String(length=500), nullable=True),
        sa.Column("changed_by", sa.String(length=120), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_order_status_events_order_id", "order_status_events", ["order_id"])

    op.create_table(
        "admin_notifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.String(length=500), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_admin_notifications_order_id", "admin_notifications", ["order_id"])
    op.create_index("ix_admin_notifications_created_at", "admin_notifications", ["created_at"])

    # Backfill: every existing order gets its placement recorded, at the time it was placed.
    op.execute(
        """
        INSERT INTO order_status_events (order_id, from_status, to_status, note, changed_by, changed_at)
        SELECT id, NULL, status, 'Recorded when status history was introduced', 'system', created_at
        FROM orders
        """
    )


def downgrade() -> None:
    op.drop_index("ix_admin_notifications_created_at", table_name="admin_notifications")
    op.drop_index("ix_admin_notifications_order_id", table_name="admin_notifications")
    op.drop_table("admin_notifications")
    op.drop_index("ix_order_status_events_order_id", table_name="order_status_events")
    op.drop_table("order_status_events")
