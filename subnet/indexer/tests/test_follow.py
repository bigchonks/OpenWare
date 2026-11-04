from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from suite_chain.chain import ChainEvent, as_bytes
from suite_indexer.follow import catch_up, registered
from suite_indexer.models import BurnRow, ChainBase, CommitmentRow, RegistrationRow, RevealRow


@dataclass
class FakeChain:
    netuid: int = 7
    head: int = 3
    blocks: dict[int, list[ChainEvent]] = field(default_factory=dict)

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


def test_records_subnet_events_once_and_resumes(tmp_path: Path) -> None:
    engine = create_engine(f"sqlite:///{tmp_path / 'chain.db'}")
    ChainBase.metadata.create_all(engine)
    sessions = sessionmaker(engine)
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


def test_revealed_data_decodes_every_form() -> None:
    assert as_bytes("0x0102") == b"\x01\x02"
    assert as_bytes("hello") == b"hello"
    assert as_bytes(b"\x00") == b"\x00"
    assert as_bytes([1, 2]) == b"\x01\x02"
