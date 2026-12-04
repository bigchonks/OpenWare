from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from openware_chain.coordinator_client import CoordinatorError
from openware_chain.keys import Keys, dev_keys
from openware_miner.submit import SubmitError, submit
from openware_shared.sealing import Bundle, decode_commitment, open_sealed, sha256


@dataclass
class FakeCoordinator:
    """`after_burn` and `after_upload` change the open round once the burn is seen or a blob is
    uploaded, as time passing during either would. Each error in `failing` is raised by one read
    of the open round."""

    closes_in: float = 300
    number: int | None = 9
    credit: int = 0
    uploads: dict[str, bytes] = field(default_factory=dict)
    paths: list[str] = field(default_factory=list)
    after_burn: dict[str, Any] = field(default_factory=dict)
    after_upload: dict[str, Any] = field(default_factory=dict)
    failing: list[Exception] = field(default_factory=list)

    def get(self, path: str, **params: Any) -> Any:
        if path == "/v1/rounds/current":
            if self.failing:
                raise self.failing.pop(0)
            if self.number is None:
                raise CoordinatorError(503, "No round is open yet")
            closes = datetime.now(UTC) + timedelta(seconds=self.closes_in)
            return {
                "number": self.number,
                "closes_at": closes.isoformat(),
                "close_drand_round": 991 + self.number,  # 1000 in round 9
            }
        return {"upload_price_rao": 100, "credit_rao": self.credit}

    def post_signed(self, path: str, body: bytes, content_type: str = "") -> Any:
        self.paths.append(path)
        vars(self).update(self.after_upload)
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
        vars(self.coordinator).update(self.coordinator.after_burn)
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


@pytest.mark.parametrize("passed", [{"closes_in": 15}, {"number": 10}, {"number": None}])
def test_nothing_is_uploaded_when_the_round_runs_out_while_the_burn_is_awaited(
    passed: dict[str, Any],
) -> None:
    coordinator = FakeCoordinator(after_burn=passed)
    chain = FakeChain(coordinator)
    with pytest.raises(SubmitError, match=r"Round 9 has closed or closes within 20 s.*Nothing was"):
        submit(coordinator, chain, KEYS, BUNDLES, wait=lambda _: None)  # type: ignore[arg-type]
    assert chain.burned and coordinator.paths == [] and chain.committed == []


@pytest.mark.parametrize("passed", [{"closes_in": 15}, {"number": 10}, {"number": None}])
def test_nothing_is_committed_when_the_round_runs_out_during_the_uploads(
    passed: dict[str, Any],
) -> None:
    coordinator = FakeCoordinator(after_upload=passed)
    chain = FakeChain(coordinator)
    with pytest.raises(SubmitError, match="uploads were charged, but nothing was committed"):
        submit(coordinator, chain, KEYS, BUNDLES, wait=lambda _: None)  # type: ignore[arg-type]
    assert len(coordinator.paths) == 2 and chain.committed == []


BLIPS = [CoordinatorError(502, "Bad Gateway"), httpx.ConnectError("connection refused")]


@pytest.mark.parametrize("blip", BLIPS)
def test_one_failed_read_of_the_round_after_the_uploads_does_not_lose_the_submission(
    blip: Exception,
) -> None:
    coordinator = FakeCoordinator(after_upload={"failing": [blip]})
    chain = FakeChain(coordinator)
    waits: list[float] = []
    submit(coordinator, chain, KEYS, BUNDLES, wait=waits.append)  # type: ignore[arg-type]
    assert len(chain.committed) == 1 and waits == [1.0]


@pytest.mark.parametrize("blip", BLIPS)
def test_a_round_that_cannot_be_read_after_the_uploads_says_they_were_charged(
    blip: Exception,
) -> None:
    coordinator = FakeCoordinator(after_upload={"failing": [blip] * 3})
    chain = FakeChain(coordinator)
    with pytest.raises(SubmitError, match=r"did not say.*uploads were charged, but nothing was"):
        submit(coordinator, chain, KEYS, BUNDLES, wait=lambda _: None)  # type: ignore[arg-type]
    assert len(coordinator.paths) == 2 and chain.committed == [] and coordinator.failing == []
