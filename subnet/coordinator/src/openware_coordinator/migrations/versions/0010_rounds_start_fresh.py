"""a submission competes in its own round only

Revision ID: 0010
Revises: 0009
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Those that still waited for a later round are over.
    op.execute("UPDATE submissions SET status = 'expired' WHERE status = 'active'")
    with op.batch_alter_table("submissions") as submissions:
        submissions.drop_column("carry_left")
    with op.batch_alter_table("evaluations") as evaluations:
        evaluations.drop_column("carry_over")


def downgrade() -> None:
    with op.batch_alter_table("evaluations") as evaluations:
        evaluations.add_column(
            sa.Column("carry_over", sa.Boolean(), nullable=False, server_default=sa.false())
        )
    with op.batch_alter_table("submissions") as submissions:
        submissions.add_column(
            sa.Column("carry_left", sa.Integer(), nullable=False, server_default="0")
        )
