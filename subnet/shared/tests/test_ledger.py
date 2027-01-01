import hashlib
import hmac
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from openware_shared.incentives import Change
from openware_shared.ledger import (
    GENESIS,
    Record,
    banned_coldkeys,
    chain_problems,
    make_record,
    replay_worth,
    round_changes,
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


def scored(hotkey: str, project: str, value: float, sid: str) -> dict[str, object]:
    return {
        "submission_id": sid,
        "hotkey": hotkey,
        "coldkey": f"c-{hotkey}",
        "project": project,
        "status": "scored",
        "value": value,
    }


def round_body(hour: int = 1) -> dict[str, object]:
    closes = datetime(2027, 1, 1, hour, tzinfo=UTC).isoformat()
    return {"closes_at": closes, "half_life_hours": 1, "validators": []}


def test_chain_verifies_and_detects_tampering() -> None:
    records = build([("submission", 1, scored("a", "p", 0.5, "s1")), ("round", 1, round_body())])
    assert chain_problems(records, "coord", verify) == []
    edited = [
        records[0],
        replace(records[1], body={**records[1].body, "closes_at": "2030-01-01T00:00:00+00:00"}),
    ]
    assert any("hash does not match" in p for p in chain_problems(edited, "coord", verify))
    assert any("not signed" in p for p in chain_problems(records, "someone", verify))
    assert any(
        "expected sequence" in p for p in chain_problems(records[1:] + records[:1], "coord", verify)
    )


def test_unknown_kind_is_refused() -> None:
    with pytest.raises(ValueError, match="Unknown"):
        make_record(0, "gossip", 1, {}, GENESIS, sign, "coord")


def test_only_merged_work_changes_a_miners_worth() -> None:
    records = build(
        [
            ("submission", 1, scored("a", "p", 50.0, "s1")),
            ("submission", 1, scored("a", "q", 33.0, "s2")),
            ("submission", 1, scored("b", "p", 40.0, "s3")),
            ("submission", 1, scored("c", "p", 0.0, "s4") | {"status": "untested"}),
            ("submission", 1, scored("d", "p", 0.0, "s5") | {"status": "failed"}),
            ("merge", 1, {"submission_id": "s1", "project": "p"}),
            ("merge", 1, {"submission_id": "s2", "project": "q"}),
        ]
    )
    assert round_changes(records, 1) == [Change("a", 50.0), Change("a", 33.0)]
    assert round_changes(records, 2) == []


def refused(sid: str, penalty: float | None = None) -> dict[str, object]:
    cost = {"severity": "medium", "penalty": penalty} if penalty is not None else {}
    return {"submission_id": sid, "project": "p", "reason": "refused"} | cost


def test_a_failed_winner_check_takes_off_a_share_of_what_the_work_was_worth() -> None:
    refusals = [refused("s1", 1.0), refused("s2", 0.5), refused("s3", 0.1), refused("s4")]
    records = build(
        [
            ("submission", 1, scored("a", "p", 100.0, "s1")),
            ("submission", 1, scored("b", "q", 50.0, "s2")),
            ("submission", 1, scored("c", "r", 50.0, "s3")),
            ("submission", 1, scored("d", "p", 20.0, "s4")),
            ("round", 1, round_body() | {"refused_merges": refusals}),
        ]
    )
    assert round_changes(records, 1) == [Change("a", -100.0), Change("b", -25.0), Change("c", -5.0)]


def test_replay_fades_by_the_time_between_rounds_and_takes_penalties_off() -> None:
    records = build(
        [
            ("submission", 1, scored("a", "p", 80.0, "s1")),
            ("merge", 1, {"submission_id": "s1", "project": "p"}),
            ("round", 1, round_body(1)),
            ("submission", 2, scored("b", "q", 40.0, "s2")),
            ("merge", 2, {"submission_id": "s2", "project": "q"}),
            # Testing took long, so this round closed two half-lives after the last.
            ("round", 2, round_body(3)),
            ("submission", 3, scored("b", "p", 20.0, "s3")),
            ("round", 3, round_body(3) | {"refused_merges": [refused("s3", 0.5)]}),
            ("control", 3, {"action": "ban", "target": "c-a", "reason": "test"}),
        ]
    )
    assert replay_worth(records) == pytest.approx({"a": 20.0, "b": 30.0})
    assert banned_coldkeys(records) == {"c-a"}
    unbanned = build(
        [
            ("control", 3, {"action": "ban", "target": "x", "reason": ""}),
            ("control", 3, {"action": "unban", "target": "x", "reason": ""}),
        ]
    )
    assert banned_coldkeys(unbanned) == set()


def test_an_owner_merge_is_a_control_that_scores_and_bans_pass_over() -> None:
    owner_merge = {
        "action": "owner_merge",
        "target": "p",
        "reason": "foundation",
        "owner_merge": 1,
        "commit": "c" * 40,
        "main_before": "b" * 40,
        "criteria": ["p.a.one"],
        "bugs": [],
        "reopened_criteria": [],
        "reopened_bugs": [],
    }
    bodies: list[tuple[str, int, dict[str, object]]] = [
        ("submission", 1, scored("a", "p", 80.0, "s1")),
        ("merge", 1, {"submission_id": "s1", "project": "p"}),
        ("round", 1, round_body()),
    ]
    plain = build(bodies)
    for at in range(len(bodies) + 1):
        records = build([*bodies[:at], ("control", 1, owner_merge), *bodies[at:]])
        assert chain_problems(records, "coord", verify) == []
        assert replay_worth(records) == replay_worth(plain)
        assert round_changes(records, 1) == round_changes(plain, 1)
        assert banned_coldkeys(records) == set()
