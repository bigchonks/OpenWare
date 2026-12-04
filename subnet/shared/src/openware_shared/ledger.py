"""The public ledger: append-only, hash-chained records signed by the coordinator.

What each kind's body holds is listed in docs/incentives.md. The coordinator writes the bodies in
openware_coordinator.worker, openware_coordinator.controls and openware_coordinator.owner_merges.
"""

import hashlib
import json
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Any

from openware_shared.incentives import RoundResult, ema_alpha, update_scores

GENESIS = "0" * 64
KINDS = ("submission", "merge", "round", "control")
Verifier = Callable[[str, bytes, bytes], bool]
"""(signer ss58 address, message, signature) -> valid"""


def canonical(data: Any) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def digest(data: Any) -> str:
    return hashlib.sha256(canonical(data)).hexdigest()


@dataclass(frozen=True, slots=True)
class Record:
    seq: int
    kind: str
    round: int
    body: dict[str, Any]
    prev_hash: str
    hash: str
    signature: str
    signer: str

    def to_json(self) -> dict[str, Any]:
        return {
            "seq": self.seq,
            "kind": self.kind,
            "round": self.round,
            "body": self.body,
            "prev_hash": self.prev_hash,
            "hash": self.hash,
            "signature": self.signature,
            "signer": self.signer,
        }

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "Record":
        return cls(**{k: data[k] for k in cls.__slots__})


def record_hash(seq: int, kind: str, round_number: int, body: dict[str, Any], prev: str) -> str:
    return digest({"seq": seq, "kind": kind, "round": round_number, "body": body, "prev": prev})


def make_record(
    seq: int,
    kind: str,
    round_number: int,
    body: dict[str, Any],
    prev_hash: str,
    sign: Callable[[bytes], bytes],
    signer: str,
) -> Record:
    if kind not in KINDS:
        raise ValueError(f"Unknown ledger record kind {kind}")
    hash_hex = record_hash(seq, kind, round_number, body, prev_hash)
    signature = sign(bytes.fromhex(hash_hex)).hex()
    return Record(seq, kind, round_number, body, prev_hash, hash_hex, signature, signer)


def chain_problems(records: Iterable[Record], signer: str, verify: Verifier) -> list[str]:
    """Every break in sequence, hash chain or signature, as readable lines."""
    found, prev, expected = [], None, None
    for record in records:
        if expected is not None and record.seq != expected:
            found.append(f"Record {record.seq}: expected sequence number {expected}")
        if prev is not None and record.prev_hash != prev:
            found.append(f"Record {record.seq}: does not follow record {record.seq - 1}")
        computed = record_hash(record.seq, record.kind, record.round, record.body, record.prev_hash)
        if computed != record.hash:
            found.append(f"Record {record.seq}: hash does not match its contents")
        if record.signer != signer or not verify(
            signer, bytes.fromhex(record.hash), bytes.fromhex(record.signature)
        ):
            found.append(f"Record {record.seq}: not signed by the coordinator {signer}")
        prev, expected = record.hash, record.seq + 1
    return found


def round_penalties(records: Iterable[Record], round_number: int) -> dict[str, float]:
    """What each submission that failed the round's winner check loses from its score, by
    submission id, as the round's record states it."""
    penalties: dict[str, float] = {}
    for record in records:
        if record.round != round_number or record.kind != "round":
            continue
        for refused in record.body.get("refused_merges", []):
            penalty = float(refused.get("penalty") or 0.0)
            if penalty > 0:
                penalties[refused["submission_id"]] = penalty
    return penalties


def round_results(records: Iterable[Record], round_number: int) -> list[RoundResult]:
    """Each miner's best scored submission per project in one round, flagged if it merged. A
    miner whose submission failed the winner check loses that penalty from the result, which can
    fall below 0; with several such submissions in a project, the largest penalty counts."""
    records = list(records)
    penalties = round_penalties(records, round_number)
    merged: set[str] = set()
    best: dict[tuple[str, str], float] = {}
    for record in records:
        if record.round != round_number:
            continue
        if record.kind == "merge":
            merged.add(record.body["submission_id"])
    by_key: dict[tuple[str, str], bool] = {}
    lost: dict[tuple[str, str], float] = {}
    for record in records:
        if record.round != round_number or record.kind != "submission":
            continue
        body = record.body
        if body["status"] != "scored":
            continue
        key = (body["hotkey"], body["project"])
        score = float(body["submission_score"])
        is_merged = body["submission_id"] in merged
        lost[key] = max(lost.get(key, 0.0), penalties.get(body["submission_id"], 0.0))
        if score > best.get(key, -1.0) or (score == best.get(key) and is_merged):
            best[key] = score
            by_key[key] = is_merged
    return [
        RoundResult(hotkey, project, score - lost[(hotkey, project)], by_key[(hotkey, project)])
        for (hotkey, project), score in sorted(best.items())
    ]


def replay_scores(records: Iterable[Record]) -> dict[tuple[str, str], float]:
    """Miner scores after every finalized round in the ledger, from the ledger alone."""
    by_round: dict[int, list[Record]] = {}
    for record in records:
        by_round.setdefault(record.round, []).append(record)
    scores: dict[tuple[str, str], float] = {}
    for number in sorted(by_round):
        for record in by_round[number]:
            if record.kind != "round":
                continue
            body = record.body
            alpha = ema_alpha(body["length_seconds"], body["half_life_hours"])
            results = round_results(by_round[number], number)
            scores = update_scores(scores, results, alpha, body["winner_boost"])
    return scores


def coldkeys_of(records: Iterable[Record]) -> dict[str, str]:
    """Each hotkey's coldkey as its newest submission record states it. Rejections are recorded
    without a coldkey and change nothing."""
    return {
        record.body["hotkey"]: record.body["coldkey"]
        for record in records
        if record.kind == "submission" and record.body.get("coldkey")
    }


def banned_coldkeys(records: Iterable[Record]) -> set[str]:
    banned: set[str] = set()
    for record in records:
        if record.kind == "control" and record.body["action"] in ("ban", "unban"):
            if record.body["action"] == "ban":
                banned.add(record.body["target"])
            else:
                banned.discard(record.body["target"])
    return banned
