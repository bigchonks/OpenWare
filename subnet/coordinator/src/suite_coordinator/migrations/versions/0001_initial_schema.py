"""initial schema

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "controls",
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("target", sa.String(length=160), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("kind", "target"),
    )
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
    op.create_table(
        "ledger",
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.Column("body", sa.JSON(), nullable=False),
        sa.Column("prev_hash", sa.String(length=64), nullable=False),
        sa.Column("hash", sa.String(length=64), nullable=False),
        sa.Column("signature", sa.String(length=256), nullable=False),
        sa.Column("signer", sa.String(length=64), nullable=False),
        sa.PrimaryKeyConstraint("seq"),
        sa.UniqueConstraint("hash"),
    )
    op.create_index(op.f("ix_ledger_kind"), "ledger", ["kind"], unique=False)
    op.create_index(op.f("ix_ledger_round"), "ledger", ["round"], unique=False)
    op.create_table(
        "met_criteria",
        sa.Column("criterion", sa.String(length=160), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("submission_id", sa.String(length=160), nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("criterion"),
    )
    op.create_index(op.f("ix_met_criteria_project"), "met_criteria", ["project"], unique=False)
    op.create_table(
        "reports",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.Column("submission_id", sa.String(length=160), nullable=False),
        sa.Column("validator", sa.String(length=64), nullable=False),
        sa.Column("stake", sa.Float(), nullable=False),
        sa.Column("report", sa.JSON(), nullable=False),
        sa.Column("report_sha256", sa.String(length=64), nullable=False),
        sa.Column("signature", sa.String(length=256), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("round", "submission_id", "validator"),
    )
    op.create_index(op.f("ix_reports_round"), "reports", ["round"], unique=False)
    op.create_index(op.f("ix_reports_submission_id"), "reports", ["submission_id"], unique=False)
    op.create_table(
        "rounds",
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("opens_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("close_drand_round", sa.BigInteger(), nullable=False),
        sa.Column("length_seconds", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("main_commit", sa.String(length=40), nullable=True),
        sa.Column("main_commit_after", sa.String(length=40), nullable=True),
        sa.Column("validators", sa.JSON(), nullable=False),
        sa.Column("evaluation_started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finalized_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("late", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("number"),
    )
    op.create_index(
        op.f("ix_rounds_close_drand_round"), "rounds", ["close_drand_round"], unique=False
    )
    op.create_index(op.f("ix_rounds_status"), "rounds", ["status"], unique=False)
    op.create_table(
        "submissions",
        sa.Column("id", sa.String(length=160), nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("coldkey", sa.String(length=64), nullable=False),
        sa.Column("uid", sa.Integer(), nullable=False),
        sa.Column("commit_block", sa.BigInteger(), nullable=False),
        sa.Column("committed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revealed_block", sa.BigInteger(), nullable=False),
        sa.Column("revealed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blob_sha256", sa.String(length=64), nullable=False),
        sa.Column("bundle_sha256", sa.String(length=64), nullable=False),
        sa.Column("key_hex", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=True),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("carry_left", sa.Integer(), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("fingerprints", sa.JSON(), nullable=False),
        sa.Column("merged_commit", sa.String(length=40), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_submissions_coldkey"), "submissions", ["coldkey"], unique=False)
    op.create_index(op.f("ix_submissions_hotkey"), "submissions", ["hotkey"], unique=False)
    op.create_index(op.f("ix_submissions_project"), "submissions", ["project"], unique=False)
    op.create_index(op.f("ix_submissions_round"), "submissions", ["round"], unique=False)
    op.create_index(op.f("ix_submissions_status"), "submissions", ["status"], unique=False)
    op.create_table(
        "upload_price",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("price_alpha", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "uploads",
        sa.Column("blob_sha256", sa.String(length=64), nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("coldkey", sa.String(length=64), nullable=False),
        sa.Column("project", sa.String(length=64), nullable=False),
        sa.Column("bundle_sha256", sa.String(length=64), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("price_rao", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("blob_sha256"),
    )
    op.create_index(op.f("ix_uploads_coldkey"), "uploads", ["coldkey"], unique=False)
    op.create_index(op.f("ix_uploads_hotkey"), "uploads", ["hotkey"], unique=False)
    op.create_index(op.f("ix_uploads_round"), "uploads", ["round"], unique=False)
    op.create_table(
        "evaluations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("round", sa.Integer(), nullable=False),
        sa.Column("submission_id", sa.String(length=160), nullable=False),
        sa.Column("carry_over", sa.Boolean(), nullable=False),
        sa.Column("context", sa.JSON(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.ForeignKeyConstraint(
            ["submission_id"],
            ["submissions.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("round", "submission_id"),
    )
    op.create_index(op.f("ix_evaluations_round"), "evaluations", ["round"], unique=False)
    op.create_index(
        op.f("ix_evaluations_submission_id"), "evaluations", ["submission_id"], unique=False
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
        "chain_commitments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("block", sa.BigInteger(), nullable=False),
        sa.Column("event_index", sa.Integer(), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("reveal_round", sa.BigInteger(), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("block", "event_index"),
    )
    op.create_index(
        op.f("ix_chain_commitments_block"), "chain_commitments", ["block"], unique=False
    )
    op.create_index(
        op.f("ix_chain_commitments_hotkey"), "chain_commitments", ["hotkey"], unique=False
    )
    op.create_index(
        op.f("ix_chain_commitments_reveal_round"),
        "chain_commitments",
        ["reveal_round"],
        unique=False,
    )
    op.create_table(
        "chain_cursor",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("block", sa.BigInteger(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "chain_registrations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("block", sa.BigInteger(), nullable=False),
        sa.Column("event_index", sa.Integer(), nullable=False),
        sa.Column("uid", sa.Integer(), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("coldkey", sa.String(length=64), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("block", "event_index"),
    )
    op.create_index(
        op.f("ix_chain_registrations_block"), "chain_registrations", ["block"], unique=False
    )
    op.create_index(
        op.f("ix_chain_registrations_coldkey"), "chain_registrations", ["coldkey"], unique=False
    )
    op.create_index(
        op.f("ix_chain_registrations_hotkey"), "chain_registrations", ["hotkey"], unique=False
    )
    op.create_index(
        op.f("ix_chain_registrations_uid"), "chain_registrations", ["uid"], unique=False
    )
    op.create_table(
        "chain_reveals",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("block", sa.BigInteger(), nullable=False),
        sa.Column("hotkey", sa.String(length=64), nullable=False),
        sa.Column("field_index", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("block", "hotkey", "field_index"),
    )
    op.create_index(op.f("ix_chain_reveals_block"), "chain_reveals", ["block"], unique=False)
    op.create_index(op.f("ix_chain_reveals_hotkey"), "chain_reveals", ["hotkey"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_chain_reveals_hotkey"), table_name="chain_reveals")
    op.drop_index(op.f("ix_chain_reveals_block"), table_name="chain_reveals")
    op.drop_table("chain_reveals")
    op.drop_index(op.f("ix_chain_registrations_uid"), table_name="chain_registrations")
    op.drop_index(op.f("ix_chain_registrations_hotkey"), table_name="chain_registrations")
    op.drop_index(op.f("ix_chain_registrations_coldkey"), table_name="chain_registrations")
    op.drop_index(op.f("ix_chain_registrations_block"), table_name="chain_registrations")
    op.drop_table("chain_registrations")
    op.drop_table("chain_cursor")
    op.drop_index(op.f("ix_chain_commitments_reveal_round"), table_name="chain_commitments")
    op.drop_index(op.f("ix_chain_commitments_hotkey"), table_name="chain_commitments")
    op.drop_index(op.f("ix_chain_commitments_block"), table_name="chain_commitments")
    op.drop_table("chain_commitments")
    op.drop_index(op.f("ix_chain_burns_coldkey"), table_name="chain_burns")
    op.drop_index(op.f("ix_chain_burns_block"), table_name="chain_burns")
    op.drop_table("chain_burns")
    op.drop_index(op.f("ix_evaluations_submission_id"), table_name="evaluations")
    op.drop_index(op.f("ix_evaluations_round"), table_name="evaluations")
    op.drop_table("evaluations")
    op.drop_index(op.f("ix_uploads_round"), table_name="uploads")
    op.drop_index(op.f("ix_uploads_hotkey"), table_name="uploads")
    op.drop_index(op.f("ix_uploads_coldkey"), table_name="uploads")
    op.drop_table("uploads")
    op.drop_table("upload_price")
    op.drop_index(op.f("ix_submissions_status"), table_name="submissions")
    op.drop_index(op.f("ix_submissions_round"), table_name="submissions")
    op.drop_index(op.f("ix_submissions_project"), table_name="submissions")
    op.drop_index(op.f("ix_submissions_hotkey"), table_name="submissions")
    op.drop_index(op.f("ix_submissions_coldkey"), table_name="submissions")
    op.drop_table("submissions")
    op.drop_index(op.f("ix_rounds_status"), table_name="rounds")
    op.drop_index(op.f("ix_rounds_close_drand_round"), table_name="rounds")
    op.drop_table("rounds")
    op.drop_index(op.f("ix_reports_submission_id"), table_name="reports")
    op.drop_index(op.f("ix_reports_round"), table_name="reports")
    op.drop_table("reports")
    op.drop_index(op.f("ix_met_criteria_project"), table_name="met_criteria")
    op.drop_table("met_criteria")
    op.drop_index(op.f("ix_ledger_round"), table_name="ledger")
    op.drop_index(op.f("ix_ledger_kind"), table_name="ledger")
    op.drop_table("ledger")
    op.drop_table("issues")
    op.drop_table("controls")
