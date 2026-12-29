"""Bind orders to the signing account. Legacy orders have no proven account."""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"


def upgrade():
    op.add_column("orders", sa.Column("account_id", sa.Uuid(), nullable=True))
    op.create_foreign_key("fk_order_account", "orders", "customer_accounts", ["account_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_orders_account_id", "orders", ["account_id"])


def downgrade():
    op.drop_index("ix_orders_account_id", table_name="orders")
    op.drop_constraint("fk_order_account", "orders", type_="foreignkey")
    op.drop_column("orders", "account_id")
