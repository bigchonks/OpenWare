"""owner merges: changes the owner sends straight to main

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

MET_BY = ("met_criteria", "fixed_bugs")
"""A row an owner merge adds names no submission."""


def upgrade() -> None:
    op.create_table(
        "owner_merges",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("base_commit", sa.String(length=40), nullable=False),
        sa.Column("patch", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("main_before", sa.String(length=40), nullable=True),
        sa.Column("commit", sa.String(length=40), nullable=True),
        sa.Column("recorded", sa.Boolean(), nullable=False),
        sa.Column("changes", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_owner_merges_project"), "owner_merges", ["project"], unique=False)
    op.create_index(op.f("ix_owner_merges_status"), "owner_merges", ["status"], unique=False)
    for table in MET_BY:
        with op.batch_alter_table(table) as batch:
            batch.alter_column("submission_id", existing_type=sa.String(length=160), nullable=True)


def downgrade() -> None:
    for table in MET_BY:
        op.execute(sa.text(f"DELETE FROM {table} WHERE submission_id IS NULL"))  # noqa: S608
        with op.batch_alter_table(table) as batch:
            batch.alter_column("submission_id", existing_type=sa.String(length=160), nullable=False)
    op.drop_index(op.f("ix_owner_merges_status"), table_name="owner_merges")
    op.drop_index(op.f("ix_owner_merges_project"), table_name="owner_merges")
    op.drop_table("owner_merges")
