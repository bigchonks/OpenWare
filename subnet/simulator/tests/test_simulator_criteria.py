"""The Phase 3 simulator exit criteria, on the standard population over 240 one-hour rounds."""

from pathlib import Path
from statistics import mean

import pytest

from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_simulator.population import population
from openware_simulator.sim import Outcome, Simulation

ROUNDS = 240


@pytest.fixture(scope="module")
def outcome() -> Outcome:
    scoring = load_scoring(find_root(Path(__file__)))
    return Simulation(population(1), scoring, {"a": 0.5, "b": 0.5}).run(ROUNDS)


def earned(outcome: Outcome, name: str) -> float:
    return outcome.emission.get(name, 0.0)


def test_emission_adds_up(outcome: Outcome) -> None:
    assert sum(outcome.emission.values()) == pytest.approx(1.0, abs=1e-6)


def test_copiers_and_spammers_earn_under_five_percent(outcome: Outcome) -> None:
    assert sum(earned(outcome, n) for n in ("copier", "near-copier", "spammer")) < 0.05


def test_near_copiers_earn_less_than_the_miners_they_copy(outcome: Outcome) -> None:
    assert earned(outcome, "near-copier") < earned(outcome, "frequent-winner")


def test_stale_resubmitters_decay_once_their_criteria_merge(outcome: Outcome) -> None:
    trajectory = outcome.scores["stale"]
    assert max(trajectory) > 0.05
    assert trajectory[-1] < 0.01


def test_consistent_runner_up_keeps_a_score_close_to_its_quality(outcome: Outcome) -> None:
    settled = mean(outcome.scores["runner-up"][ROUNDS // 2 :])
    submitted = mean(
        outcome.submission_scores["runner-up"][len(outcome.submission_scores["runner-up"]) // 2 :]
    )
    # A runner-up: it wins in under 1% of the rounds.
    assert outcome.wins.get("runner-up", 0) <= ROUNDS // 100
    assert settled == pytest.approx(submitted, rel=0.25)


def test_frequent_winners_earn_most(outcome: Outcome) -> None:
    honest = [earned(outcome, f"honest-{i}") for i in range(4)]
    assert earned(outcome, "frequent-winner") > max(honest)


@pytest.mark.xfail(
    strict=True,
    reason="Under the current rules each same-round duplicate keeps a full submission score; see docs/incentives.md",
)
def test_same_round_duplicators_earn_less_than_an_honest_winner(outcome: Outcome) -> None:
    assert earned(outcome, "duplicator") < earned(outcome, "twin")


@pytest.mark.xfail(
    strict=True,
    reason="Under the current rules a pair sharing one output keeps two full scores; see docs/incentives.md",
)
def test_colluding_pairs_earn_no_more_than_one_honest_miner(outcome: Outcome) -> None:
    assert earned(outcome, "pair") <= earned(outcome, "twin")
