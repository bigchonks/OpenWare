from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from suite_chain.keys import Keys, dev_keys
from suite_miner.submit import SubmitError, submit
from suite_shared.sealing import Bundle, decode_commitment, open_sealed, sha256


@dataclass
class FakeCoordinator:
    closes_in: float = 300
    credit: int = 0
    uploads: dict[str, bytes] = field(default_factory=dict)
    paths: list[str] = field(default_factory=list)

    def get(self, path: str, **params: Any) -> Any:
        if path == "/v1/rounds/current":
            closes = datetime.now(UTC) + timedelta(seconds=self.closes_in)
            return {"number": 9, "closes_at": closes.isoformat(), "close_drand_round": 1000}
        return {"upload_price_rao": 100, "credit_rao": self.credit}

    def post_signed(self, path: str, body: bytes, content_type: str = "") -> Any:
        self.paths.append(path)
        digest = sha256(body).hex()
        self.uploads[digest] = body
        return {"blob_sha256": digest, "price_rao": 100}


@dataclass
class FakeChain:
    coordinator: FakeCoordinator
    pending: int | None = None
    committed: list[tuple[list[bytes], int]] = field(default_factory=list)
    burned: list[int] = field(default_factory=list)

    def pending_reveal_round(self, hotkey: str) -> int | None:
        return self.pending

    def commit(self, keys: Keys, plaintexts: list[bytes], reveal_round: int) -> str:
        self.committed.append((plaintexts, reveal_round))
        return "1-1"

    def burn_alpha(self, keys: Keys, amount_rao: int) -> str:
        self.burned.append(amount_rao)
        self.coordinator.credit += amount_rao
        return "1-2"


KEYS = dev_keys("//Miner")
BUNDLES = [
    Bundle("pdf-toolkit", {"project": "pdf-toolkit"}, "diff a"),
    Bundle("example", {"project": "example"}, "diff b"),
]


def test_one_commitment_covers_every_project() -> None:
    coordinator = FakeCoordinator()
    chain = FakeChain(coordinator)
    result = submit(coordinator, chain, KEYS, BUNDLES, wait=lambda _: None)  # type: ignore[arg-type]
    assert result["round"] == 9 and chain.burned == [(100 + 115) * 12 // 10]
    plaintexts, reveal_round = chain.committed[0]
    assert reveal_round == 1000
    number, entries = decode_commitment(plaintexts)
    assert number == 9 and [e.project for e in entries] == ["pdf-toolkit", "example"]
    for entry in entries:
        assert (
            Bundle.decode(
                open_sealed(coordinator.uploads[entry.blob_sha256.hex()], entry.key)
            ).project
            == entry.project
        )
    assert all("round=9" in p for p in coordinator.paths)


def test_a_second_commitment_in_one_round_needs_replace() -> None:
    coordinator = FakeCoordinator(credit=10**9)
    chain = FakeChain(coordinator, pending=1000)
    with pytest.raises(SubmitError, match="--replace"):
        submit(coordinator, chain, KEYS, BUNDLES[:1], wait=lambda _: None)  # type: ignore[arg-type]
    submit(coordinator, chain, KEYS, BUNDLES[:1], replace=True, wait=lambda _: None)  # type: ignore[arg-type]
    assert chain.burned == []


def test_duplicate_projects_are_refused() -> None:
    coordinator = FakeCoordinator()
    with pytest.raises(SubmitError, match="one bundle per project"):
        submit(
            coordinator, FakeChain(coordinator), KEYS, [BUNDLES[0], BUNDLES[0]], wait=lambda _: None
        )  # type: ignore[arg-type]
