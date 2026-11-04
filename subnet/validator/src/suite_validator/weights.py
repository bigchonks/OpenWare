"""Verifies the ledger, recomputes each round's consensus from signed reports, and derives weights."""

from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from typing import Any

from suite_shared.consensus import SignedReport, combine
from suite_shared.incentives import follow_coldkeys, miner_weights
from suite_shared.ledger import Record, Verifier, banned_coldkeys, digest, replay_scores


@dataclass(frozen=True, slots=True)
class Discrepancy:
    round: int
    submission_id: str
    field: str
    ledger: Any
    recomputed: Any


def verified_reports(
    published: Iterable[dict[str, Any]], validators: Mapping[str, float], verify: Verifier
) -> dict[str, list[SignedReport]]:
    """Reports from the round's validators whose digest and signature check out, by submission."""
    by_submission: dict[str, list[SignedReport]] = defaultdict(list)
    for item in published:
        validator = item["validator"]
        if validator not in validators:
            continue
        sha = digest(item["report"])
        if sha != item["report_sha256"] or not verify(
            validator, bytes.fromhex(sha), bytes.fromhex(item["signature"])
        ):
            continue
        by_submission[item["submission_id"]].append(
            SignedReport(validator, validators[validator], item["report"], sha)
        )
    return by_submission


def check_round(
    records: list[Record], round_number: int, published: list[dict[str, Any]], verify: Verifier
) -> tuple[list[Record], list[Discrepancy]]:
    """Each scored submission record of the round, corrected to the consensus of verified reports."""
    round_record = next((r for r in records if r.kind == "round" and r.round == round_number), None)
    if round_record is None:
        return records, []
    stakes = {v["hotkey"]: float(v["stake"]) for v in round_record.body["validators"]}
    reports = verified_reports(published, stakes, verify)
    found: list[Discrepancy] = []
    fixed: list[Record] = []
    for record in records:
        body = record.body
        if (
            record.round != round_number
            or record.kind != "submission"
            or "report_hashes" not in body
        ):
            fixed.append(record)
            continue
        result = combine(reports.get(body["submission_id"], [])).to_json()
        corrected = dict(body)
        for field in ("status", "submission_score", "value"):
            if body.get(field) != result[field]:
                found.append(
                    Discrepancy(
                        round_number, body["submission_id"], field, body.get(field), result[field]
                    )
                )
                corrected[field] = result[field]
        fixed.append(replace(record, body=corrected) if corrected != body else record)
    return fixed, found


def compute_weights(
    records: list[Record],
    shares: Mapping[str, float],
    neurons: Iterable[Any],
    owner_hotkey: str,
    concentration_cap: float,
    cap_min_miners: int,
) -> dict[int, float]:
    """UID weights from verified ledger records; owner hotkeys and banned coldkeys get nothing."""
    live = list(neurons)
    uid_of = {n.hotkey: n.uid for n in live}
    coldkey_of: dict[str, str] = {
        r.body["hotkey"]: r.body["coldkey"]
        for r in records
        if r.kind == "submission" and r.body.get("coldkey")
    }
    coldkey_of |= {n.hotkey: n.coldkey for n in live}
    scores = follow_coldkeys(replay_scores(records), coldkey_of, uid_of)
    banned = banned_coldkeys(records)
    eligible = {h for h in uid_of if h != owner_hotkey and coldkey_of.get(h) not in banned}
    weights = miner_weights(scores, shares, eligible, concentration_cap, cap_min_miners)
    return {uid_of[h]: w for h, w in weights.items()}


Sign = Callable[[bytes], bytes]
