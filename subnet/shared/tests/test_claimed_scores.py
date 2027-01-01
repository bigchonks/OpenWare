import pytest

from openware_shared.claims import (
    UNTESTED,
    claim_of,
    claimed,
    is_false,
    is_settled,
    untested_report,
)
from openware_shared.claims import (
    testing_order as in_testing_order,
)
from openware_shared.consensus import SignedReport, combine
from openware_shared.incentives import Contender


@pytest.mark.parametrize("score", [None, "0.9", True, -0.1, 1.5, float("nan")])
def test_a_claim_that_is_no_score_claims_nothing(score: object) -> None:
    assert claimed({"score": score}) == 0.0


def test_the_highest_claim_is_tested_first_and_the_earliest_of_equal_ones() -> None:
    claims = [("clone", 0.8, 9), ("none", 0.0, 1), ("low", 0.4, 1), ("first", 0.8, 5)]
    order = in_testing_order(Contender(*claim) for claim in claims)
    assert [c.submission_id for c in order] == ["first", "clone", "low"]


def test_a_round_is_settled_once_the_best_score_reaches_the_next_claim() -> None:
    assert is_settled(0.8, 0.8) and is_settled(0.7996, 0.8), "reports round their scores"
    assert not is_settled(0.75, 0.8) and not is_settled(0.0, 0.0)


def test_a_claim_is_false_beyond_what_machines_differ() -> None:
    assert not is_false(0.8, 0.77, 0.05) and is_false(0.8, 0.75, 0.05)
    assert not is_false(0.4, 0.9, 0.05), "a miner may claim less"


def test_a_miner_claims_part_of_what_a_speedup_is_worth() -> None:
    report = {"status": "scored", "value": 60.0, "quality": {"factor": 1.0}}
    assert claim_of(report, 20) == 0.75
    faster = report | {"perf": [{"value": 40.0}]}
    assert claim_of(faster, 20) == pytest.approx(50 / 70, abs=1e-4)
    assert claim_of({"status": "failed"}, 20) == 0.0


def signed(validator: str, stake: float, status: str) -> SignedReport:
    report = (
        untested_report("s", "m")
        if status == UNTESTED
        else {"status": status, "value": 20.0, "submission_score": 0.5}
    )
    return SignedReport(validator, stake, report, validator)


def test_what_most_stake_did_not_test_is_untested() -> None:
    assert combine([signed("a", 10, UNTESTED), signed("b", 5, "scored")]).status == UNTESTED
    tested = combine([signed("a", 5, UNTESTED), signed("b", 10, "scored")])
    assert (tested.status, tested.submission_score) == ("scored", 0.5)
    assert combine([signed("a", 0, UNTESTED)]).status == UNTESTED
    assert combine([signed("a", 10, "error")]).status == "error"
