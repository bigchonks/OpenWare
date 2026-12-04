import math
from typing import Any, cast

import pytest

from openware_shared.consensus import SignedReport, combine, usable
from openware_shared.incentives import (
    Contender,
    RoundResult,
    ema_alpha,
    follow_coldkeys,
    miner_weights,
    ranked,
    stake_weighted_median,
    update_scores,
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


def test_ema_alpha_follows_the_half_life() -> None:
    assert ema_alpha(24 * 3600, 24) == pytest.approx(0.5)
    assert ema_alpha(3600, 24) == pytest.approx(1 - 0.5 ** (1 / 24))


def test_scores_settle_at_submission_quality_and_decay() -> None:
    scores: dict[tuple[str, str], float] = {}
    for _ in range(200):
        scores = update_scores(scores, [RoundResult("m", "p", 0.8)], 0.1, 0.5)
    assert scores[("m", "p")] == pytest.approx(0.8, abs=1e-6)
    boosted = update_scores(scores, [RoundResult("m", "p", 0.8, merged=True)], 0.1, 0.5)
    assert boosted[("m", "p")] == pytest.approx(0.1 * 1.2 + 0.9 * 0.8)
    decayed = update_scores(scores, [], 0.5, 0.5)
    assert decayed[("m", "p")] == pytest.approx(0.4)


def test_a_result_below_zero_takes_from_the_score_but_never_below_zero() -> None:
    scores = {("m", "p"): 0.8}
    lowered = update_scores(scores, [RoundResult("m", "p", -0.2)], 0.5, 0.5)
    assert lowered[("m", "p")] == pytest.approx(0.5 * -0.2 + 0.5 * 0.8)
    assert lowered[("m", "p")] < update_scores(scores, [], 0.5, 0.5)[("m", "p")]
    assert update_scores({("m", "p"): 0.1}, [RoundResult("m", "p", -0.9)], 0.5, 0.5) == {}
    assert update_scores({}, [RoundResult("new", "p", -0.5)], 0.5, 0.5) == {}


def test_scores_follow_the_coldkey_without_adding_up() -> None:
    scores = {("old", "p"): 0.6, ("new", "p"): 0.4, ("gone", "p"): 0.9}
    moved = follow_coldkeys(scores, {"old": "c1", "new": "c1", "gone": "c2"}, ["new"])
    assert moved == {("new", "p"): 0.6}


def test_weights_split_project_budgets() -> None:
    scores = {("a", "p1"): 0.8, ("b", "p1"): 0.2, ("c", "p2"): 0.5}
    weights = miner_weights(scores, {"p1": 0.5, "p2": 0.5}, {"a", "b", "c"}, 0.25, 8)
    assert weights == pytest.approx({"a": 0.4, "b": 0.1, "c": 0.5})


def test_an_empty_project_passes_its_share_on() -> None:
    scores = {("a", "p1"): 0.8, ("b", "p1"): 0.2}
    weights = miner_weights(scores, {"p1": 0.25, "p2": 0.75}, {"a", "b"}, 0.25, 8)
    assert weights == pytest.approx({"a": 0.8, "b": 0.2})
    assert miner_weights({}, {"p1": 1.0}, set(), 0.25, 8) == {}


def test_ineligible_hotkeys_get_nothing() -> None:
    weights = miner_weights({("a", "p"): 1.0, ("owner", "p"): 1.0}, {"p": 1.0}, {"a"}, 0.25, 8)
    assert weights == {"a": 1.0}


def test_concentration_cap_applies_once_enough_miners_hold_score() -> None:
    scores = {("big", "p"): 10.0} | {(f"m{i}", "p"): 1.0 for i in range(8)}
    weights = miner_weights(scores, {"p": 1.0}, {h for h, _ in scores}, 0.25, 8)
    assert weights["big"] == pytest.approx(0.25)
    assert math.fsum(weights.values()) == pytest.approx(1.0)
    assert all(w == pytest.approx(0.75 / 8) for h, w in weights.items() if h != "big")
    few = miner_weights({("big", "p"): 10.0, ("m", "p"): 1.0}, {"p": 1.0}, {"big", "m"}, 0.25, 8)
    assert few["big"] == pytest.approx(10 / 11)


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
