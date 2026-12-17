from datetime import datetime
from typing import Any, ClassVar

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from openware_indexer.models import UtcDateTime


class Base(DeclarativeBase):
    type_annotation_map: ClassVar[dict[Any, Any]] = {dict[str, Any]: JSON, list[Any]: JSON}


class Round(Base):
    """Status: open -> closed -> evaluating -> finalized.

    `main_commit` is set when the closed round's intake commits, before evaluation starts: a
    closed round that has it resumes from that intake instead of taking submissions in again.
    """

    __tablename__ = "rounds"
    number: Mapped[int] = mapped_column(Integer, primary_key=True)
    opens_at: Mapped[datetime] = mapped_column(UtcDateTime)
    closes_at: Mapped[datetime] = mapped_column(UtcDateTime)
    close_drand_round: Mapped[int] = mapped_column(BigInteger, index=True)
    length_seconds: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), index=True, default="open")
    main_commit: Mapped[str | None] = mapped_column(String(40))
    main_commit_after: Mapped[str | None] = mapped_column(String(40))
    validators: Mapped[list[Any]] = mapped_column(default=list)
    evaluation_started_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    finalized_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    late: Mapped[bool] = mapped_column(Boolean, default=False)


class Upload(Base):
    __tablename__ = "uploads"
    blob_sha256: Mapped[str] = mapped_column(String(64), primary_key=True)
    round: Mapped[int] = mapped_column(Integer, index=True)
    hotkey: Mapped[str] = mapped_column(String(64), index=True)
    coldkey: Mapped[str] = mapped_column(String(64), index=True)
    project: Mapped[str] = mapped_column(String(64))
    bundle_sha256: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(Integer)
    price_rao: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)


class UploadPrice(Base):
    __tablename__ = "upload_price"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    price_alpha: Mapped[float] = mapped_column(Float)
    updated_at: Mapped[datetime] = mapped_column(UtcDateTime)


class Submission(Base):
    """A revealed submission. Status: pending, screened_out, scored, failed, merged, expired, invalid.

    `carry_left` counts the further rounds a valid submission that did not win may compete in.
    """

    __tablename__ = "submissions"
    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    round: Mapped[int] = mapped_column(Integer, index=True)
    project: Mapped[str] = mapped_column(String(64), index=True)
    hotkey: Mapped[str] = mapped_column(String(64), index=True)
    coldkey: Mapped[str] = mapped_column(String(64), index=True)
    uid: Mapped[int] = mapped_column(Integer)
    commit_block: Mapped[int] = mapped_column(BigInteger)
    committed_at: Mapped[datetime] = mapped_column(UtcDateTime)
    revealed_block: Mapped[int] = mapped_column(BigInteger)
    revealed_at: Mapped[datetime] = mapped_column(UtcDateTime)
    blob_sha256: Mapped[str] = mapped_column(String(64))
    bundle_sha256: Mapped[str] = mapped_column(String(64))
    key_hex: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16), index=True, default="pending")
    code: Mapped[str | None] = mapped_column(String(64))
    message: Mapped[str | None] = mapped_column(Text)
    carry_left: Mapped[int] = mapped_column(Integer, default=0)
    score: Mapped[float] = mapped_column(Float, default=0.0)
    fingerprints: Mapped[list[Any]] = mapped_column(default=list)
    merged_commit: Mapped[str | None] = mapped_column(String(40))


class Evaluation(Base):
    """One submission competing in one round: new submissions and carry-overs alike."""

    __tablename__ = "evaluations"
    __table_args__ = (UniqueConstraint("round", "submission_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    round: Mapped[int] = mapped_column(Integer, index=True)
    submission_id: Mapped[str] = mapped_column(ForeignKey("submissions.id"), index=True)
    carry_over: Mapped[bool] = mapped_column(Boolean, default=False)
    context: Mapped[dict[str, Any]] = mapped_column(default=dict)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (UniqueConstraint("round", "submission_id", "validator"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    round: Mapped[int] = mapped_column(Integer, index=True)
    submission_id: Mapped[str] = mapped_column(String(160), index=True)
    validator: Mapped[str] = mapped_column(String(64))
    stake: Mapped[float] = mapped_column(Float)
    report: Mapped[dict[str, Any]] = mapped_column()
    report_sha256: Mapped[str] = mapped_column(String(64))
    signature: Mapped[str] = mapped_column(String(256))
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)


class LedgerRow(Base):
    __tablename__ = "ledger"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)
    round: Mapped[int] = mapped_column(Integer, index=True)
    body: Mapped[dict[str, Any]] = mapped_column()
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64), unique=True)
    signature: Mapped[str] = mapped_column(String(256))
    signer: Mapped[str] = mapped_column(String(64))


class MetCriterion(Base):
    """A spec criterion main meets. `submission_id` is the merged submission that met it, or
    None when an owner merge did."""

    __tablename__ = "met_criteria"
    criterion: Mapped[str] = mapped_column(String(160), primary_key=True)
    project: Mapped[str] = mapped_column(String(64), index=True)
    submission_id: Mapped[str | None] = mapped_column(String(160))
    round: Mapped[int] = mapped_column(Integer)


class FixedBug(Base):
    """A spec bug fixed by a merged submission, or by an owner merge when `submission_id` is
    None. A revert deletes the row, reopening the bug."""

    __tablename__ = "fixed_bugs"
    bug: Mapped[str] = mapped_column(String(160), primary_key=True)
    project: Mapped[str] = mapped_column(String(64), index=True)
    submission_id: Mapped[str | None] = mapped_column(String(160))
    round: Mapped[int] = mapped_column(Integer)


class OwnerMerge(Base):
    """A change the owner sends straight to main, without a round. Status: queued -> running ->
    merged or refused.

    `main_before` is main when the merge was taken up, and the merge commit's parent once it is
    merged. `recorded` is set when the ledger holds the merge and the project's met criteria and
    fixed bugs follow it; `changes` then lists what it met and reopened.
    """

    __tablename__ = "owner_merges"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project: Mapped[str] = mapped_column(String(64), index=True)
    base_commit: Mapped[str] = mapped_column(String(40))
    patch: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), index=True, default="queued")
    message: Mapped[str] = mapped_column(Text, default="")
    main_before: Mapped[str | None] = mapped_column(String(40))
    commit: Mapped[str | None] = mapped_column(String(40))
    recorded: Mapped[bool] = mapped_column(Boolean, default=False)
    changes: Mapped[dict[str, Any]] = mapped_column(default=dict)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)
    finished_at: Mapped[datetime | None] = mapped_column(UtcDateTime)


class Audit(Base):
    """The AI security review of one round winner, from its winner check before it merges. Rows
    from before the review joined the winner check are audits made after the merge."""

    __tablename__ = "audits"
    submission_id: Mapped[str] = mapped_column(String(160), primary_key=True)
    project: Mapped[str] = mapped_column(String(64), index=True)
    commit: Mapped[str] = mapped_column(String(64))
    round: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="done")
    severity: Mapped[str] = mapped_column(String(16), default="none")
    findings: Mapped[list[dict[str, str]]] = mapped_column(JSON, default=list)
    runs: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)


class ImageRelease(Base):
    """Owner-signed image releases, newest last. Validators' updaters run the newest one."""

    __tablename__ = "image_releases"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    image: Mapped[str] = mapped_column(String(300))
    weights_version: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[str] = mapped_column(String(64))
    signer: Mapped[str] = mapped_column(String(64))
    signature: Mapped[str] = mapped_column(String(256))
    published_at: Mapped[datetime] = mapped_column(UtcDateTime)


class Control(Base):
    """Emergency control state: kind is project_paused or coldkey_banned."""

    __tablename__ = "controls"
    kind: Mapped[str] = mapped_column(String(32), primary_key=True)
    target: Mapped[str] = mapped_column(String(160), primary_key=True)
    reason: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)
