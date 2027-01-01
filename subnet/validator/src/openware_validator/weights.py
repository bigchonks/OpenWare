"""Verifies the ledger, recomputes each round's consensus from signed reports, and derives weights."""

from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from typing import Any

from openware_shared.claims import UNTESTED
from openware_shared.consensus import SignedReport, combine
from openware_shared.incentives import follow_coldkeys, miner_weights
from openware_shared.ledger import (
    Record,
    Verifier,
    banned_coldkeys,
    coldkeys_of,
    digest,
    replay_scores,
)


@dataclass(frozen=True, slots=True)
class Discrepancy:
    round: int
    submission_id: str
    field: str
    ledger: Any
    recomputed: Any


def _filed_where_signed(item: dict[str, Any], main_commit: str | None) -> bool:
    """Whether a report with a result is published under the submission and the main commit its
    validator signed. The signature covers both, so a genuine report cannot be moved to another
    submission or reused in another round."""
    report = item["report"]
    if not isinstance(report, dict) or report.get("status") not in ("scored", "failed", UNTESTED):
        return True
    evaluated = report.get("submission")
    return (
        isinstance(evaluated, dict)
        and evaluated.get("id") == item["submission_id"]
        and evaluated.get("main_commit") == main_commit
    )


def verified_reports(
    published: Iterable[dict[str, Any]],
    validators: Mapping[str, float],
    verify: Verifier,
    main_commit: str | None,
) -> dict[str, list[SignedReport]]:
    """Reports from the round's validators whose digest and signature check out and that were
    signed for the submission they are published under, by submission. `main_commit` is the
    commit the round evaluated on."""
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
        if not _filed_where_signed(item, main_commit):
            continue
        by_submission[item["submission_id"]].append(
            SignedReport(validator, validators[validator], item["report"], sha)
        )
    return by_submission


Corrections = dict[int, dict[str, Any]]
"""Body fields to replace in ledger records, by record sequence number."""


def round_corrections(
    records: Iterable[Record],
    round_number: int,
    published: list[dict[str, Any]],
    verify: Verifier,
) -> tuple[Corrections, list[Discrepancy]]:
    """Where the round's scored submission records differ from the consensus of verified reports:
    the consensus values to use instead, and each difference found."""
    records = list(records)
    round_record = next((r for r in records if r.kind == "round" and r.round == round_number), None)
    if round_record is None:
        return {}, []
    stakes = {v["hotkey"]: float(v["stake"]) for v in round_record.body["validators"]}
    reports = verified_reports(published, stakes, verify, round_record.body.get("main_commit"))
    corrections: Corrections = {}
    found: list[Discrepancy] = []
    for record in records:
        body = record.body
        if (
            record.round != round_number
            or record.kind != "submission"
            or "report_hashes" not in body
        ):
            continue
        result = combine(reports.get(body["submission_id"], [])).to_json()
        for field in ("status", "submission_score", "value", "measured"):
            if body.get(field) != result[field]:
                found.append(
                    Discrepancy(
                        round_number, body["submission_id"], field, body.get(field), result[field]
                    )
                )
                corrections.setdefault(record.seq, {})[field] = result[field]
    return corrections, found


def apply_corrections(records: Iterable[Record], corrections: Corrections) -> list[Record]:
    return [
        replace(record, body=record.body | corrections[record.seq])
        if record.seq in corrections
        else record
        for record in records
    ]


def check_round(
    records: list[Record], round_number: int, published: list[dict[str, Any]], verify: Verifier
) -> tuple[list[Record], list[Discrepancy]]:
    """Each scored submission record of the round, corrected to the consensus of verified reports."""
    corrections, found = round_corrections(records, round_number, published, verify)
    return apply_corrections(records, corrections), found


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
    coldkey_of = coldkeys_of(records) | {n.hotkey: n.coldkey for n in live}
    scores = follow_coldkeys(replay_scores(records), coldkey_of, uid_of)
    banned = banned_coldkeys(records)
    eligible = {h for h in uid_of if h != owner_hotkey and coldkey_of.get(h) not in banned}
    weights = miner_weights(scores, shares, eligible, concentration_cap, cap_min_miners)
    return {uid_of[h]: w for h, w in weights.items()}


Sign = Callable[[bytes], bytes]
