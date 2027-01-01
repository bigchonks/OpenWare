"""Seals every project's submission into one commitment: upload the blobs, then commit on chain."""

import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol
from urllib.parse import urlencode

import httpx

from openware_chain.coordinator_client import CoordinatorClient, CoordinatorError
from openware_chain.keys import Keys
from openware_shared.sealing import (
    Bundle,
    CommitmentEntry,
    encode_commitment,
    new_key,
    seal,
    sha256,
)

ROUND_READS = 3
"""How often the open round is asked for before a submission is given up."""


CLOSED_WAIT_SECONDS = 15.0
"""How often a miner asks for the next round while none is open."""


class SubmitError(RuntimeError):
    pass


class MinerChain(Protocol):
    def pending_reveal_round(self, hotkey: str) -> int | None: ...
    def commit(self, keys: Keys, plaintexts: list[bytes], reveal_round: int) -> str: ...


@dataclass(frozen=True, slots=True)
class Sealed:
    bundle: Bundle
    key: bytes
    blob: bytes

    @property
    def entry(self) -> CommitmentEntry:
        return CommitmentEntry(
            self.bundle.project, sha256(self.blob), sha256(self.bundle.encode()), self.key
        )


def seal_bundle(bundle: Bundle) -> Sealed:
    key = new_key()
    return Sealed(bundle, key, seal(bundle.encode(), key))


def _seconds_left(round_info: dict[str, Any]) -> float:
    return (datetime.fromisoformat(round_info["closes_at"]) - datetime.now(UTC)).total_seconds()


def open_round(
    client: CoordinatorClient, margin_seconds: float, wait: Callable[[float], None]
) -> dict[str, Any]:
    """The open round, waiting for the next one when this one closes within the margin."""
    for _ in range(5000):
        current: dict[str, Any] = client.get("/v1/rounds/current")
        left = _seconds_left(current)
        if left > margin_seconds:
            return current
        # Once a round has closed, the next opens when the work on it is nearly done.
        wait(max(1.0, left + 1) if left > 0 else CLOSED_WAIT_SECONDS)
    raise SubmitError("No round with enough time left")


def _round_now(
    client: CoordinatorClient, wait: Callable[[float], None], so_far: str
) -> dict[str, Any]:
    """The open round, or nothing when none is open. A read that fails is tried again, since a
    coordinator that stumbles once is no reason to give up a submission that is already uploaded."""
    for attempt in range(ROUND_READS):
        try:
            now: dict[str, Any] = client.get("/v1/rounds/current")
        except CoordinatorError as error:
            if error.status == 503:
                return {}
            failure: Exception = error
        except httpx.HTTPError as error:
            failure = error
        else:
            return now
        if attempt < ROUND_READS - 1:
            wait(1.0)
    raise SubmitError(
        f"The coordinator did not say whether the round is still open: {failure}. {so_far} "
        "Run submit again"
    ) from failure


def require_open(
    client: CoordinatorClient,
    current: dict[str, Any],
    margin_seconds: float,
    so_far: str,
    wait: Callable[[float], None],
) -> None:
    """Reads the open round once more. It must still be `current` with more than the margin left:
    a commitment that lands after the close is sealed to a round that has passed, so it opens at
    once and is recorded as late. `so_far` tells the miner what has and has not happened."""
    now = _round_now(client, wait, so_far)
    same = all(now.get(name) == current[name] for name in ("number", "close_drand_round"))
    if not same or _seconds_left(now) <= margin_seconds:
        raise SubmitError(
            f"Round {current['number']} has closed or closes within {margin_seconds:.0f} s, too "
            f"soon for the commitment to land in it. {so_far} Run submit again for the next round"
        )


def submit(
    client: CoordinatorClient,
    chain: MinerChain,
    keys: Keys,
    bundles: list[Bundle],
    margin_seconds: float = 20.0,
    wait: Callable[[float], None] = time.sleep,
) -> dict[str, Any]:
    if not bundles or len({b.project for b in bundles}) != len(bundles):
        raise SubmitError("Give one bundle per project")
    current = open_round(client, margin_seconds, wait)
    allowed = int(current["projects_per_miner"])
    if len(bundles) > allowed:
        raise SubmitError(f"A miner may submit to {allowed} project(s) a round, not {len(bundles)}")
    pending = chain.pending_reveal_round(keys.hotkey_ss58)
    while pending is not None and pending < current["close_drand_round"]:
        wait(2.0)
        pending = chain.pending_reveal_round(keys.hotkey_ss58)
    sealed = [seal_bundle(b) for b in bundles]
    uploaded = []
    for item in sealed:
        query = urlencode(
            {
                "project": item.bundle.project,
                "bundle_sha256": item.entry.bundle_sha256.hex(),
                "round": current["number"],
            }
        )
        receipt = client.post_signed(f"/v1/uploads?{query}", item.blob, "application/octet-stream")
        uploaded.append(receipt["blob_sha256"])
    require_open(
        client,
        current,
        margin_seconds,
        "Nothing was committed, so nothing is revealed.",
        wait,
    )
    plaintexts = encode_commitment(current["number"], [s.entry for s in sealed])
    extrinsic = chain.commit(keys, plaintexts, current["close_drand_round"])
    return {
        "round": current["number"],
        "closes_at": current["closes_at"],
        "extrinsic": extrinsic,
        "submissions": [
            {"project": item.bundle.project, "blob_sha256": digest}
            for item, digest in zip(sealed, uploaded, strict=True)
        ],
    }
