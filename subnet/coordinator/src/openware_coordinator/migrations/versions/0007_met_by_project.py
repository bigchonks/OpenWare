"""met criteria and fixed bugs belong to a project: two projects may have the same ids

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

TABLES = {"met_criteria": "criterion", "fixed_bugs": "bug"}


def _keyed(table: str, item: str, key: tuple[str, ...], rows: str) -> None:
    """Makes the table anew with another primary key, and copies `rows` of the old one."""
    before = f"{table}_before"
    op.drop_index(op.f(f"ix_{table}_project"), table_name=table)
    op.rename_table(table, before)
    op.create_table(
        table,
        sa.Column(item, sa.String(length=160), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("submission_id", sa.String(length=160), nullable=True),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint(*key),
    )
    columns = f"{item}, project, submission_id, round"
    copied = f"INSERT INTO {table} ({columns}) SELECT {columns} FROM {before} AS old{rows}"  # noqa: S608
    op.execute(sa.text(copied))
    op.drop_table(before)
    op.create_index(op.f(f"ix_{table}_project"), table, ["project"], unique=False)


def upgrade() -> None:
    for table, item in TABLES.items():
        _keyed(table, item, (item, "project"), "")


def downgrade() -> None:
    for table, item in TABLES.items():
        # An id that several projects have keeps the row of the first of them.
        first = f"SELECT MIN(project) FROM {table}_before AS one WHERE one.{item} = old.{item}"  # noqa: S608
        _keyed(table, item, (item,), f" WHERE project = ({first})")
