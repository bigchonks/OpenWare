"""Seals every project's submission into one commitment: upload the blobs, then commit on chain."""

import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol
from urllib.parse import urlencode

from suite_chain.coordinator_client import CoordinatorClient, CoordinatorError
from suite_chain.keys import Keys
from suite_shared.sealing import Bundle, CommitmentEntry, encode_commitment, new_key, seal, sha256


class SubmitError(RuntimeError):
    pass


class MinerChain(Protocol):
    def pending_reveal_round(self, hotkey: str) -> int | None: ...
    def commit(self, keys: Keys, plaintexts: list[bytes], reveal_round: int) -> str: ...
    def burn_alpha(self, keys: Keys, amount_rao: int) -> str: ...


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
    for _ in range(1000):
        current: dict[str, Any] = client.get("/v1/rounds/current")
        left = _seconds_left(current)
        if left > margin_seconds:
            return current
        wait(max(1.0, left + 1))
    raise SubmitError("No round with enough time left")


def ensure_credit(
    client: CoordinatorClient,
    chain: MinerChain,
    keys: Keys,
    uploads: int,
    wait: Callable[[float], None],
    timeout: float = 120.0,
) -> None:
    """Burns enough alpha for this many uploads, then waits until the coordinator has seen the burn."""
    status = client.get(f"/v1/credit/{keys.coldkey_ss58}")
    price, credit = int(status["upload_price_rao"]), int(status["credit_rao"])
    needed = sum(round(price * 1.15**i) for i in range(uploads)) * 12 // 10
    if credit >= needed:
        return
    chain.burn_alpha(keys, needed - credit)
    deadline = time.monotonic() + timeout
    while int(client.get(f"/v1/credit/{keys.coldkey_ss58}")["credit_rao"]) < needed:
        if time.monotonic() > deadline:
            raise SubmitError("The coordinator has not seen the burn yet; try again shortly")
        wait(1.0)


def submit(
    client: CoordinatorClient,
    chain: MinerChain,
    keys: Keys,
    bundles: list[Bundle],
    replace: bool = False,
    margin_seconds: float = 20.0,
    wait: Callable[[float], None] = time.sleep,
) -> dict[str, Any]:
    if not bundles or len({b.project for b in bundles}) != len(bundles):
        raise SubmitError("Give one bundle per project")
    current = open_round(client, margin_seconds, wait)
    pending = chain.pending_reveal_round(keys.hotkey_ss58)
    if pending == current["close_drand_round"] and not replace:
        raise SubmitError(
            "This hotkey already committed in this round. A new commitment replaces it, so pass "
            "--replace and include every project you want to submit"
        )
    while pending is not None and pending < current["close_drand_round"]:
        wait(2.0)
        pending = chain.pending_reveal_round(keys.hotkey_ss58)
    sealed = [seal_bundle(b) for b in bundles]
    ensure_credit(client, chain, keys, len(sealed), wait)
    receipts = []
    for item in sealed:
        query = urlencode(
            {
                "project": item.bundle.project,
                "bundle_sha256": item.entry.bundle_sha256.hex(),
                "round": current["number"],
            }
        )
        path = f"/v1/uploads?{query}"
        try:
            receipts.append(client.post_signed(path, item.blob, "application/octet-stream"))
        except CoordinatorError as error:
            if error.status != 402:
                raise
            ensure_credit(client, chain, keys, len(sealed), wait)
            receipts.append(client.post_signed(path, item.blob, "application/octet-stream"))
    plaintexts = encode_commitment(current["number"], [s.entry for s in sealed])
    extrinsic = chain.commit(keys, plaintexts, current["close_drand_round"])
    return {
        "round": current["number"],
        "closes_at": current["closes_at"],
        "extrinsic": extrinsic,
        "submissions": [
            {
                "project": s.bundle.project,
                "blob_sha256": r["blob_sha256"],
                "price_rao": r["price_rao"],
            }
            for s, r in zip(sealed, receipts, strict=True)
        ],
    }
