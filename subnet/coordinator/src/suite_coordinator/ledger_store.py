import threading
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from suite_chain.keys import Keys
from suite_coordinator.models import LedgerRow
from suite_shared.ledger import GENESIS, Record, make_record

_append_lock = threading.Lock()


def to_record(row: LedgerRow) -> Record:
    return Record(
        row.seq, row.kind, row.round, row.body, row.prev_hash, row.hash, row.signature, row.signer
    )


def latest(session: Session) -> LedgerRow | None:
    return session.scalars(select(LedgerRow).order_by(LedgerRow.seq.desc()).limit(1)).first()


def append(
    session: Session, keys: Keys, kind: str, round_number: int, body: dict[str, Any]
) -> Record:
    """Appends one signed record. The caller commits; one coordinator process writes the ledger."""
    with _append_lock:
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
