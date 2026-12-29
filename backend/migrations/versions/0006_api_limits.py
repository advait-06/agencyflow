"""Persist short-lived request counters across compute instances."""
from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade():
    op.execute("CREATE TABLE api_limits(id text PRIMARY KEY, hits integer NOT NULL, created_at timestamptz DEFAULT now())")


def downgrade():
    op.drop_table("api_limits")
