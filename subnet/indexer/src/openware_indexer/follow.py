"""Follows finalized blocks and records the events the subnet needs."""

import logging
import time
from datetime import datetime
from typing import Any, Protocol

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, sessionmaker

from openware_chain.chain import ChainEvent, Neuron
from openware_indexer.models import BurnRow, CommitmentRow, Cursor, RegistrationRow, RevealRow

log = logging.getLogger("openware.indexer")

BIGINT_MAX = 2**63 - 1
"""The largest value the database's integer columns hold. The chain's are unsigned."""


class ChainReader(Protocol):
    netuid: int

    def finalized_block(self) -> int: ...
    def events(self, block: int) -> list[ChainEvent]: ...
    def timestamp(self, block: int) -> datetime: ...
    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]: ...
    def coldkey_of(self, hotkey: str, block: int | None = None) -> str: ...
    def neurons(self, block: int | None = None) -> list[Neuron]: ...


def _attr(attributes: Any, name: str, position: int) -> Any:
    if isinstance(attributes, dict):
        return attributes[name]
    return attributes[position]


def _ours(chain: ChainReader, event: ChainEvent, name: str, position: int) -> bool:
    return int(_attr(event.attributes, name, position)) == chain.netuid


def _reveal_round(event: ChainEvent, hotkey: str) -> int:
    """The drand round a commitment is sealed to. The chain accepts any 64-bit value, so one no
    round can close at is stored as the largest the column holds: the commitment still replaced
    the hotkey's earlier one, and intake has to see that."""
    reveal_round = int(_attr(event.attributes, "reveal_round", 2))
    if reveal_round > BIGINT_MAX:
        log.warning(
            "block %s: %s sealed a commitment to drand round %s, which no round closes at",
            event.block,
            hotkey,
            reveal_round,
        )
        return BIGINT_MAX
    return reveal_round


def record_block(session: Session, chain: ChainReader, block: int, moment: datetime) -> int:
    """Records the subnet events of one block, produced at `moment`. Returns how many rows were
    added."""
    added: list[object] = []
    revealed: set[str] = set()
    for event in chain.events(block):
        key = (event.module, event.name)
        if key == ("Commitments", "TimelockCommitment") and _ours(chain, event, "netuid", 0):
            hotkey = str(_attr(event.attributes, "who", 1))
            added.append(
                CommitmentRow(
                    block=block,
                    event_index=event.index,
                    hotkey=hotkey,
                    reveal_round=_reveal_round(event, hotkey),
                    timestamp=moment,
                )
            )
        elif key == ("Commitments", "CommitmentRevealed") and _ours(chain, event, "netuid", 0):
            revealed.add(str(_attr(event.attributes, "who", 1)))
        elif key == ("SubtensorModule", "NeuronRegistered") and _ours(chain, event, "netuid", 0):
            hotkey = str(_attr(event.attributes, "hotkey", 2))
            added.append(
                RegistrationRow(
                    block=block,
                    event_index=event.index,
                    uid=int(_attr(event.attributes, "uid", 1)),
                    hotkey=hotkey,
                    coldkey=chain.coldkey_of(hotkey, block),
                )
            )
        elif key == ("SubtensorModule", "AlphaBurned") and _ours(chain, event, "netuid", 3):
            added.append(
                BurnRow(
                    block=block,
                    event_index=event.index,
                    coldkey=str(_attr(event.attributes, "coldkey", 0)),
                    hotkey=str(_attr(event.attributes, "hotkey", 1)),
                    amount_rao=int(_attr(event.attributes, "amount", 2)),
                )
            )
    for hotkey in sorted(revealed):
        fields = [data for data, at in chain.revealed(hotkey, block) if at == block]
        added += [
            RevealRow(block=block, hotkey=hotkey, field_index=i, data=data, timestamp=moment)
            for i, data in enumerate(fields)
        ]
    session.add_all(added)
    return len(added)


def last_block(session: Session) -> int | None:
    cursor = session.get(Cursor, 1)
    return cursor.block if cursor else None


def recorded_until(session: Session) -> datetime | None:
    """The time of the last recorded block: every subnet event up to then is in the database.
    None until the first block is recorded."""
    cursor = session.get(Cursor, 1)
    return cursor.timestamp if cursor else None


def seed_registrations(session: Session, chain: ChainReader, block: int) -> int:
    """Records the UID holders at `block`, so neurons registered before the first recorded block
    are known without replaying the chain from the subnet's start."""
    rows = [
        RegistrationRow(
            block=block, event_index=n.uid, uid=n.uid, hotkey=n.hotkey, coldkey=n.coldkey
        )
        for n in chain.neurons(block)
    ]
    session.add_all(rows)
    return len(rows)


def catch_up(sessions: sessionmaker[Session], chain: ChainReader, start: int) -> int:
    """Records every finalized block after the cursor, one transaction per block. An empty database
    starts with the UID holders just before `start`."""
    with sessions() as session:
        done = last_block(session)
    if done is None:
        done = start - 1
        with sessions.begin() as session:
            seeded = seed_registrations(session, chain, done) if done >= 0 else 0
            session.add(Cursor(id=1, block=done))
        log.info("block %s: %s registered neurons", done, seeded)
    head = chain.finalized_block()
    block = done + 1
    while block <= head:
        moment = chain.timestamp(block)
        with sessions.begin() as session:
            count = record_block(session, chain, block, moment)
            cursor = session.get(Cursor, 1)
            if cursor is None:
                session.add(Cursor(id=1, block=block, timestamp=moment))
            else:
                cursor.block, cursor.timestamp = block, moment
        if count:
            log.info("block %s: %s rows", block, count)
        block += 1
    return head


def follow(
    sessions: sessionmaker[Session], chain: ChainReader, start: int, poll_seconds: float = 0.5
) -> None:
    while True:
        try:
            catch_up(sessions, chain, start)
        except Exception:
            log.exception("indexer step failed; retrying")
            time.sleep(2)
        time.sleep(poll_seconds)


def registered(session: Session) -> dict[str, tuple[int, str]]:
    """Hotkeys that currently hold a UID: hotkey -> (uid, coldkey)."""
    rows = session.scalars(
        select(RegistrationRow).order_by(RegistrationRow.block, RegistrationRow.event_index)
    )
    holders: dict[int, RegistrationRow] = {}
    for row in rows:
        holders[row.uid] = row
    return {row.hotkey: (row.uid, row.coldkey) for row in holders.values()}


def holder(session: Session, hotkey: str) -> tuple[int, str] | None:
    """The hotkey's (uid, coldkey) when it currently holds a UID: its entry in `registered`,
    found without reading every registration."""
    own = select(RegistrationRow).where(RegistrationRow.hotkey == hotkey)
    newest_first = own.order_by(RegistrationRow.block.desc(), RegistrationRow.event_index.desc())
    for row in session.scalars(newest_first).all():
        later = or_(
            RegistrationRow.block > row.block,
            and_(RegistrationRow.block == row.block, RegistrationRow.event_index > row.event_index),
        )
        taken_over = select(RegistrationRow.id).where(RegistrationRow.uid == row.uid, later)
        if session.scalars(taken_over.limit(1)).first() is None:
            return row.uid, row.coldkey
    return None
