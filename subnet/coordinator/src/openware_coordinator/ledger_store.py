import threading
from typing import Any

from sqlalchemy import event, func, select
from sqlalchemy.orm import Session, SessionTransaction

from openware_chain.keys import Keys
from openware_coordinator.models import LedgerRow
from openware_shared.ledger import GENESIS, Record, make_record
from openware_shared.text import clean_json

_append_lock = threading.RLock()
_HOLDS_APPEND_LOCK = "ledger_append_lock"
APPEND_KEY = 0x4F70656E77617265
"""Names the same lock in Postgres, for the two processes that append: the round worker's, and the
API's for the owner's controls. Postgres lets go of it when the transaction ends."""


def _hold_append_lock(session: Session) -> None:
    """Takes the append lock for the rest of the session's transaction.

    A record's sequence number and previous hash come from the newest record, and a writer's
    records are invisible to other sessions until it commits. A second writer that read the
    ledger in between would take the same sequence number, so it waits for the commit instead.
    """
    if session.info.get(_HOLDS_APPEND_LOCK):
        return
    if not session.in_transaction():
        session.begin()
    _append_lock.acquire()
    session.info[_HOLDS_APPEND_LOCK] = True
    if session.get_bind().dialect.name == "postgresql":
        session.execute(select(func.pg_advisory_xact_lock(APPEND_KEY)))


@event.listens_for(Session, "after_transaction_end")
def _release_append_lock(session: Session, transaction: SessionTransaction) -> None:
    """Runs on commit, rollback and close alike. A savepoint ending keeps the lock."""
    if transaction.parent is None and session.info.pop(_HOLDS_APPEND_LOCK, False):
        _append_lock.release()


def to_record(row: LedgerRow) -> Record:
    return Record(
        row.seq, row.kind, row.round, row.body, row.prev_hash, row.hash, row.signature, row.signer
    )


def latest(session: Session) -> LedgerRow | None:
    return session.scalars(select(LedgerRow).order_by(LedgerRow.seq.desc()).limit(1)).first()


def append(
    session: Session, keys: Keys, kind: str, round_number: int, body: dict[str, Any]
) -> Record:
    """Appends one signed record. The caller commits, and until its transaction ends no other
    session appends, in this process or another."""
    _hold_append_lock(session)
    body = clean_json(body)
    last = latest(session)
    seq, prev = (last.seq + 1, last.hash) if last else (0, GENESIS)
    record = make_record(seq, kind, round_number, body, prev, keys.sign, keys.hotkey_ss58)
    session.add(
        LedgerRow(
            seq=record.seq,
            kind=record.kind,
            round=record.round,
            body=record.body,
            prev_hash=record.prev_hash,
            hash=record.hash,
            signature=record.signature,
            signer=record.signer,
        )
    )
    session.flush()
    return record


def records(
    session: Session, after: int = -1, limit: int = 1000, round_number: int | None = None
) -> list[Record]:
    query = select(LedgerRow).where(LedgerRow.seq > after)
    if round_number is not None:
        query = query.where(LedgerRow.round == round_number)
    rows = session.scalars(query.order_by(LedgerRow.seq).limit(limit))
    return [to_record(row) for row in rows]
