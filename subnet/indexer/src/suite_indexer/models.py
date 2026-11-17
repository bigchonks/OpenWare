"""Chain facts the indexer records. Migrations live with the coordinator, which shares the database."""

from datetime import UTC, datetime

from sqlalchemy import BigInteger, DateTime, Dialect, Integer, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import TypeDecorator


class UtcDateTime(TypeDecorator[datetime]):
    """Timezone-aware UTC datetimes on every database, including SQLite, which drops the zone."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        return value.astimezone(UTC) if value is not None else None

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class ChainBase(DeclarativeBase):
    pass


class Cursor(ChainBase):
    """The last recorded block and the time it was produced."""

    __tablename__ = "chain_cursor"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    block: Mapped[int] = mapped_column(BigInteger)
    timestamp: Mapped[datetime | None] = mapped_column(UtcDateTime)


class CommitmentRow(ChainBase):
    """A `TimelockCommitment` event: a hotkey sealed a commitment to a drand round."""

    __tablename__ = "chain_commitments"
    __table_args__ = (UniqueConstraint("block", "event_index"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    block: Mapped[int] = mapped_column(BigInteger, index=True)
    event_index: Mapped[int] = mapped_column(Integer)
    hotkey: Mapped[str] = mapped_column(String(64), index=True)
    reveal_round: Mapped[int] = mapped_column(BigInteger, index=True)
    timestamp: Mapped[datetime] = mapped_column(UtcDateTime)


class RevealRow(ChainBase):
    """One revealed timelocked field, read from `RevealedCommitments` at its reveal block."""

    __tablename__ = "chain_reveals"
    __table_args__ = (UniqueConstraint("block", "hotkey", "field_index"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    block: Mapped[int] = mapped_column(BigInteger, index=True)
    hotkey: Mapped[str] = mapped_column(String(64), index=True)
    field_index: Mapped[int] = mapped_column(Integer)
    data: Mapped[bytes] = mapped_column(LargeBinary)
    timestamp: Mapped[datetime] = mapped_column(UtcDateTime)


class RegistrationRow(ChainBase):
    """A `NeuronRegistered` event. The latest row per UID is the hotkey that holds it."""

    __tablename__ = "chain_registrations"
    __table_args__ = (UniqueConstraint("block", "event_index"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    block: Mapped[int] = mapped_column(BigInteger, index=True)
    event_index: Mapped[int] = mapped_column(Integer)
    uid: Mapped[int] = mapped_column(Integer, index=True)
    hotkey: Mapped[str] = mapped_column(String(64), index=True)
    coldkey: Mapped[str] = mapped_column(String(64), index=True)


class BurnRow(ChainBase):
    """An `AlphaBurned` event on this subnet: upload fees are paid this way."""

    __tablename__ = "chain_burns"
    __table_args__ = (UniqueConstraint("block", "event_index"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    block: Mapped[int] = mapped_column(BigInteger, index=True)
    event_index: Mapped[int] = mapped_column(Integer)
    coldkey: Mapped[str] = mapped_column(String(64), index=True)
    hotkey: Mapped[str] = mapped_column(String(64))
    amount_rao: Mapped[int] = mapped_column(BigInteger)
