"""bugs move into the spec: fixed_bugs replaces issues

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table("issues")
    op.create_table(
        "fixed_bugs",
        sa.Column("bug", sa.String(length=160), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("submission_id", sa.String(length=160), nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("bug"),
    )
    op.create_index(op.f("ix_fixed_bugs_project"), "fixed_bugs", ["project"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_fixed_bugs_project"), table_name="fixed_bugs")
    op.drop_table("fixed_bugs")
    op.create_table(
        "issues",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("feature", sa.String(length=160), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("closed_by", sa.String(length=160), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
