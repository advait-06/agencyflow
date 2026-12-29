"""Count selling units and capture tax rates at checkout."""
from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    for statement in """ALTER TABLE products ADD COLUMN gst_rate numeric(5,2) NOT NULL DEFAULT 5 CHECK(gst_rate BETWEEN 0 AND 100);
ALTER TABLE product_variants ADD COLUMN stock integer NOT NULL DEFAULT 0 CHECK(stock>=0), ADD COLUMN offer jsonb;
ALTER TABLE order_items ADD COLUMN gst_rate numeric(5,2) NOT NULL DEFAULT 5, ADD COLUMN reserved boolean NOT NULL DEFAULT false;""".split(";"):
        if statement.strip():
            op.execute(statement)


def downgrade():
    op.execute("ALTER TABLE order_items DROP COLUMN gst_rate, DROP COLUMN reserved")
    op.execute("ALTER TABLE product_variants DROP COLUMN stock, DROP COLUMN offer")
    op.execute("ALTER TABLE products DROP COLUMN gst_rate")
