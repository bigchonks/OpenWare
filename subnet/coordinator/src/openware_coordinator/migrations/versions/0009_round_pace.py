"""rounds no longer grow when testing runs late: the next one opens once it is nearly done

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("rounds") as rounds:
        rounds.drop_column("late")


def downgrade() -> None:
    with op.batch_alter_table("rounds") as rounds:
        rounds.add_column(
            sa.Column("late", sa.Boolean(), nullable=False, server_default=sa.false())
        )
