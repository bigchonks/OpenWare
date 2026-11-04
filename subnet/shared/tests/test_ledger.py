import hashlib
import hmac
from dataclasses import replace

import pytest

from suite_shared.ledger import (
    GENESIS,
    Record,
    banned_coldkeys,
    chain_problems,
    make_record,
    replay_scores,
    round_results,
)

SECRET = b"test"


def sign(message: bytes) -> bytes:
    return hmac.new(SECRET, message, hashlib.sha256).digest()


def verify(signer: str, message: bytes, signature: bytes) -> bool:
    return signer == "coord" and hmac.compare_digest(sign(message), signature)


def build(bodies: list[tuple[str, int, dict[str, object]]]) -> list[Record]:
    records: list[Record] = []
    for kind, round_number, body in bodies:
        prev = records[-1].hash if records else GENESIS
        records.append(
            make_record(len(records), kind, round_number, dict(body), prev, sign, "coord")
        )
    return records


def scored(hotkey: str, project: str, score: float, sid: str) -> dict[str, object]:
    return {
        "submission_id": sid,
        "hotkey": hotkey,
        "coldkey": f"c-{hotkey}",
        "project": project,
        "status": "scored",
        "submission_score": score,
    }


def round_body(length: int = 3600) -> dict[str, object]:
    return {"length_seconds": length, "half_life_hours": 1, "winner_boost": 0.5, "validators": []}


def test_chain_verifies_and_detects_tampering() -> None:
    records = build([("submission", 1, scored("a", "p", 0.5, "s1")), ("round", 1, round_body())])
    assert chain_problems(records, "coord", verify) == []
    edited = [records[0], replace(records[1], body={**records[1].body, "length_seconds": 1})]
    assert any("hash does not match" in p for p in chain_problems(edited, "coord", verify))
    assert any("not signed" in p for p in chain_problems(records, "someone", verify))
    assert any(
        "expected sequence" in p for p in chain_problems(records[1:] + records[:1], "coord", verify)
    )


def test_unknown_kind_is_refused() -> None:
    with pytest.raises(ValueError, match="Unknown"):
        make_record(0, "gossip", 1, {}, GENESIS, sign, "coord")


def test_round_results_flag_merges_and_take_the_best() -> None:
    records = build(
        [
            ("submission", 1, scored("a", "p", 0.5, "s1")),
            ("submission", 1, scored("a", "p", 0.7, "s2")),
            ("submission", 1, scored("b", "p", 0.6, "s3") | {"status": "failed"}),
            ("merge", 1, {"submission_id": "s2", "project": "p"}),
        ]
    )
    results = round_results(records, 1)
    assert [(r.hotkey, r.score, r.merged) for r in results] == [("a", 0.7, True)]


def test_replay_matches_the_moving_average() -> None:
    records = build(
        [
            ("submission", 1, scored("a", "p", 0.8, "s1")),
            ("merge", 1, {"submission_id": "s1", "project": "p"}),
            ("round", 1, round_body()),
            ("round", 2, round_body()),
            ("control", 2, {"action": "ban", "target": "c-a", "reason": "test"}),
        ]
    )
    assert replay_scores(records) == pytest.approx({("a", "p"): 0.5 * 0.8 * 1.5 * 0.5})
    assert banned_coldkeys(records) == {"c-a"}
    unbanned = build(
        [
            ("control", 3, {"action": "ban", "target": "x", "reason": ""}),
            ("control", 3, {"action": "unban", "target": "x", "reason": ""}),
        ]
    )
    assert banned_coldkeys(unbanned) == set()
