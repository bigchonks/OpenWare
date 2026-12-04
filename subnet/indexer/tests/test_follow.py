from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from openware_chain.chain import ChainEvent, Neuron, as_bytes
from openware_indexer.follow import (
    BIGINT_MAX,
    catch_up,
    holder,
    last_block,
    recorded_until,
    registered,
)
from openware_indexer.models import BurnRow, ChainBase, CommitmentRow, RegistrationRow, RevealRow


@dataclass
class FakeChain:
    netuid: int = 7
    head: int = 3
    blocks: dict[int, list[ChainEvent]] = field(default_factory=dict)
    holders: dict[int, list[Neuron]] = field(default_factory=dict)

    def finalized_block(self) -> int:
        return self.head

    def events(self, block: int) -> list[ChainEvent]:
        return self.blocks.get(block, [])

    def timestamp(self, block: int) -> datetime:
        return datetime(2026, 11, 4, 12, 0, block, tzinfo=UTC)

    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]:
        return [(b"old", 1), (b"field-0", 3), (b"field-1", 3)]

    def coldkey_of(self, hotkey: str, block: int | None = None) -> str:
        return f"cold-{hotkey}"

    def neurons(self, block: int | None = None) -> list[Neuron]:
        assert block is not None
        return self.holders.get(block, [])


def memory_sessions(tmp_path: Path) -> sessionmaker[Session]:
    engine = create_engine(f"sqlite:///{tmp_path / 'chain.db'}")
    ChainBase.metadata.create_all(engine)
    return sessionmaker(engine)


def test_records_subnet_events_once_and_resumes(tmp_path: Path) -> None:
    sessions = memory_sessions(tmp_path)
    chain = FakeChain()
    chain.blocks = {
        1: [
            ChainEvent(1, 0, "SubtensorModule", "NeuronRegistered", (7, 3, "hot-a")),
            ChainEvent(1, 1, "SubtensorModule", "NeuronRegistered", (8, 1, "elsewhere")),
        ],
        2: [
            ChainEvent(
                2,
                0,
                "Commitments",
                "TimelockCommitment",
                {"netuid": 7, "who": "hot-a", "reveal_round": 99},
            ),
            ChainEvent(2, 1, "SubtensorModule", "AlphaBurned", ("cold-a", "hot-a", 500, 7)),
        ],
        3: [
            ChainEvent(3, 0, "Commitments", "CommitmentRevealed", {"netuid": 7, "who": "hot-a"}),
            ChainEvent(3, 1, "Commitments", "CommitmentRevealed", {"netuid": 7, "who": "hot-a"}),
            ChainEvent(3, 2, "SubtensorModule", "NeuronRegistered", (7, 3, "hot-b")),
        ],
    }
    assert catch_up(sessions, chain, start=1) == 3
    assert catch_up(sessions, chain, start=1) == 3
    with sessions() as session:
        assert [r.reveal_round for r in session.scalars(select(CommitmentRow))] == [99]
        assert [(r.field_index, r.data) for r in session.scalars(select(RevealRow))] == [
            (0, b"field-0"),
            (1, b"field-1"),
        ]
        assert [r.amount_rao for r in session.scalars(select(BurnRow))] == [500]
        assert len(session.scalars(select(RegistrationRow)).all()) == 2
        assert registered(session) == {"hot-b": (3, "cold-hot-b")}


def test_an_empty_database_starts_with_the_neurons_registered_before_it(tmp_path: Path) -> None:
    sessions = memory_sessions(tmp_path)
    chain = FakeChain(head=6)
    chain.holders = {
        4: [Neuron(0, "hot-v", "cold-v", 1000.0, True), Neuron(1, "hot-m", "cold-m", 0.0, False)],
    }
    chain.blocks = {5: [ChainEvent(5, 0, "SubtensorModule", "NeuronRegistered", (7, 1, "hot-n"))]}
    assert catch_up(sessions, chain, start=5) == 6
    chain.holders = {}
    assert catch_up(sessions, chain, start=5) == 6
    with sessions() as session:
        assert registered(session) == {"hot-v": (0, "cold-v"), "hot-n": (1, "cold-hot-n")}
        assert holder(session, "hot-n") == (1, "cold-hot-n")
        assert holder(session, "hot-m") is None, "hot-n registered on its UID later"
        assert holder(session, "hot-v") == (0, "cold-v") and holder(session, "hot-x") is None


def test_a_commitment_sealed_to_a_round_past_the_column_range_is_recorded(tmp_path: Path) -> None:
    sessions = memory_sessions(tmp_path)
    chain = FakeChain(head=2)

    def commitment(block: int, hotkey: str, reveal_round: int) -> ChainEvent:
        attributes = {"netuid": 7, "who": hotkey, "reveal_round": reveal_round}
        return ChainEvent(block, 0, "Commitments", "TimelockCommitment", attributes)

    chain.blocks = {1: [commitment(1, "hot-a", 2**64 - 1)], 2: [commitment(2, "hot-b", 99)]}
    assert catch_up(sessions, chain, start=1) == 2
    with sessions() as session:
        assert last_block(session) == 2
        rows = session.scalars(select(CommitmentRow).order_by(CommitmentRow.block))
        assert [(r.hotkey, r.reveal_round) for r in rows] == [("hot-a", BIGINT_MAX), ("hot-b", 99)]


def test_the_cursor_holds_the_time_of_the_last_recorded_block(tmp_path: Path) -> None:
    sessions = memory_sessions(tmp_path)
    chain = FakeChain(head=0)
    catch_up(sessions, chain, start=1)
    with sessions() as session:
        assert recorded_until(session) is None
    chain.head = 2
    catch_up(sessions, chain, start=1)
    with sessions() as session:
        assert recorded_until(session) == chain.timestamp(2)


def test_revealed_data_decodes_every_form() -> None:
    assert as_bytes("0x0102") == b"\x01\x02"
    assert as_bytes("hello") == b"hello"
    assert as_bytes(b"\x00") == b"\x00"
    assert as_bytes([1, 2]) == b"\x01\x02"
