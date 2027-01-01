import math
from typing import Any, cast

import pytest

from openware_shared.consensus import SignedReport, combine, usable
from openware_shared.incentives import (
    Change,
    Contender,
    follow_coldkeys,
    kept_after,
    miner_weights,
    ranked,
    stake_weighted_median,
    update_worth,
)


def test_stake_weighted_median() -> None:
    assert stake_weighted_median([(1, 1), (2, 1), (3, 1)]) == 2
    assert stake_weighted_median([(1, 10), (2, 1), (3, 1)]) == 1
    assert stake_weighted_median([(5, 0), (7, 0)]) == 5
    with pytest.raises(ValueError, match="No values"):
        stake_weighted_median([])


def test_ranking_breaks_ties_by_commitment_block() -> None:
    order = ranked(
        [
            Contender("b", 0.8, 20),
            Contender("a", 0.8, 10),
            Contender("c", 0.9, 30),
            Contender("z", 0, 1),
        ]
    )
    assert [c.submission_id for c in order] == ["c", "a", "b"]


def test_worth_fades_by_half_every_half_life() -> None:
    assert kept_after(72 * 3600, 72) == pytest.approx(0.5)
    assert kept_after(4 * 24 * 3600, 72) == pytest.approx(0.397, abs=0.001)
    assert kept_after(0, 72) == kept_after(-5, 72) == 1.0


def test_merged_work_adds_its_plain_worth_to_what_is_left() -> None:
    worth = update_worth({"a": 100.0, "b": 10.0}, [Change("a", 40.0), Change("a", 33.0)], 0.5)
    assert worth == pytest.approx({"a": 123.0, "b": 5.0})
    assert update_worth({"a": 0.015}, [], 0.5) == {}


def test_a_failed_winner_check_lowers_worth_but_never_below_zero() -> None:
    assert update_worth({"a": 100.0}, [Change("a", -50.0)], 1.0) == {"a": 50.0}
    assert update_worth({"a": 20.0}, [Change("a", -50.0), Change("new", -5.0)], 1.0) == {}


def test_worth_follows_the_coldkey_without_adding_up() -> None:
    worth = {"old": 60.0, "new": 40.0, "gone": 90.0}
    moved = follow_coldkeys(worth, {"old": "c1", "new": "c1", "gone": "c2"}, ["new"])
    assert moved == {"new": 60.0}


def test_weights_are_shares_of_all_work_in_one_pool() -> None:
    """A top feature, a command made twice as fast in a finished app and a small feature."""
    weights = miner_weights({"ana": 100.0, "ben": 40.0, "cleo": 33.0}, {"ana", "ben", "cleo"})
    assert weights == pytest.approx({"ana": 100 / 173, "ben": 40 / 173, "cleo": 33 / 173})
    assert math.fsum(weights.values()) == pytest.approx(1.0)


def test_no_limit_holds_a_strong_miner_back() -> None:
    worth = {"big": 400.0} | {f"m{i}": 10.0 for i in range(20)}
    assert miner_weights(worth, worth)["big"] == pytest.approx(400 / 600)


def test_ineligible_hotkeys_get_nothing() -> None:
    assert miner_weights({"a": 1.0, "owner": 9.0}, {"a"}) == {"a": 1.0}
    assert miner_weights({"a": 1.0}, set()) == miner_weights({}, {"a"}) == {}


def report(
    status: str, value: float, verified: list[str], code: str | None = None
) -> dict[str, object]:
    return {
        "status": status,
        "value": value,
        "submission_score": value / (value + 20) if value else 0.0,
        "similarity": {"score": 0.1},
        "error": {"code": code, "message": ""} if code else None,
        "criteria": verified,
        "bugs": [],
        "fingerprints": [1, 2, 3],
    }


def test_consensus_takes_the_stake_weighted_median() -> None:
    result = combine(
        [
            SignedReport("v1", 100, report("scored", 30, ["a", "b"]), "h1"),
            SignedReport("v2", 50, report("scored", 10, ["a"]), "h2"),
            SignedReport("v3", 10, report("error", 0, []), "h3"),
        ]
    )
    assert result.status == "scored"
    assert result.value == 30
    assert result.criteria == ["a", "b"]
    assert len(result.report_hashes) == 3


def test_consensus_fails_when_most_stake_says_so() -> None:
    result = combine(
        [
            SignedReport("v1", 100, report("failed", 0, [], "MINER_SCOPE"), "h1"),
            SignedReport("v2", 50, report("scored", 40, ["a"]), "h2"),
        ]
    )
    assert (result.status, result.code, result.value) == ("failed", "MINER_SCOPE", 0.0)
    assert combine([SignedReport("v1", 1, report("error", 0, []), "h")]).status == "error"


@pytest.mark.parametrize(
    "broken",
    [
        {"value": "x"},
        {"value": None},
        {"value": True},
        {"value": float("nan")},
        {"value": float("inf")},
        {"value": 10**400},
        {"submission_score": "0.5"},
        {"similarity": "x"},
        {"similarity": {"score": "high"}},
        {"criteria": None},
        {"criteria": "abc"},
        {"criteria": [["a"]]},
        {"criteria": [{"id": "a"}]},
        {"bugs": None},
        {"bugs": ["b1"]},
        {"bugs": [{"severity": "high"}]},
        {"bugs": [{"id": 7}]},
        {"fingerprints": None},
        {"fingerprints": [[1]]},
        {"fingerprints": [1.5]},
        {"status": "failed", "error": "x"},
        {"status": "failed", "error": {"message": "no code"}},
    ],
)
def test_a_malformed_report_is_left_out_of_consensus(broken: dict[str, object]) -> None:
    good = report("scored", 30, ["a"])
    malformed = good | broken
    assert usable(good) and not usable(malformed)
    result = combine([SignedReport("v1", 10, good, "h1"), SignedReport("v2", 100, malformed, "h2")])
    assert (result.status, result.value, result.criteria) == ("scored", 30, ["a"])
    assert len(result.report_hashes) == 2, "the report is still listed"
    assert combine([SignedReport("v2", 100, malformed, "h2")]).status == "error"
    assert combine([SignedReport("v2", 100, cast(Any, ["x"]), "h2")]).status == "error"


def test_consensus_takes_the_bugs_most_stake_saw_fixed() -> None:
    def fixed(*bugs: str) -> dict[str, object]:
        rows = [{"id": b, "feature": "f", "severity": "high", "value": 15} for b in bugs]
        return report("scored", 30, []) | {"bugs": rows}

    result = combine(
        [
            SignedReport("v1", 100, fixed("b1", "b2"), "h1"),
            SignedReport("v2", 60, fixed("b1"), "h2"),
            SignedReport("v3", 50, fixed("b1"), "h3"),
        ]
    )
    assert (result.status, result.bugs) == ("scored", ["b1"])


def test_a_report_without_the_lists_meets_and_fixes_nothing() -> None:
    bare = {k: v for k, v in report("scored", 30, []).items() if k not in ("criteria", "bugs")}
    result = combine([SignedReport("v1", 1, bare, "h")])
    assert (result.status, result.criteria, result.bugs) == ("scored", [], [])
