"""free uploads: no price, no burned credit

Revision ID: 0006
Revises: 0005
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table("upload_price")
    op.drop_table("chain_burns")
    with op.batch_alter_table("uploads") as batch:
        batch.drop_column("price_rao")


def downgrade() -> None:
    with op.batch_alter_table("uploads") as batch:
        batch.add_column(
            sa.Column("price_rao", sa.BigInteger(), nullable=False, server_default="0")
        )
    op.create_table(
        "chain_burns",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("block", sa.BigInteger(), nullable=False),
        sa.Column("event_index", sa.Integer(), nullable=False),
        sa.Column("coldkey", sa.String(length=64), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("amount_rao", sa.BigInteger(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("block", "event_index"),
    )
    op.create_index(op.f("ix_chain_burns_block"), "chain_burns", ["block"], unique=False)
    op.create_index(op.f("ix_chain_burns_coldkey"), "chain_burns", ["coldkey"], unique=False)
    op.create_table(
        "upload_price",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("price_alpha", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
