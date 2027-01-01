"""What the pay rules do to honest miners and cheaters, over 240 one-hour rounds."""

from pathlib import Path

import pytest

from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_simulator.population import population
from openware_simulator.sim import Outcome, Simulation

ROUNDS = 240


@pytest.fixture(scope="module")
def outcome() -> Outcome:
    scoring = load_scoring(find_root(Path(__file__)))
    return Simulation(population(1), scoring, ("a", "b")).run(ROUNDS)


def earned(outcome: Outcome, name: str) -> float:
    return outcome.emission.get(name, 0.0)


def test_emission_adds_up(outcome: Outcome) -> None:
    assert sum(outcome.emission.values()) == pytest.approx(1.0, abs=1e-6)


def test_copiers_and_spammers_earn_nothing(outcome: Outcome) -> None:
    assert [earned(outcome, n) for n in ("copier", "near-copier", "spammer")] == [0.0, 0.0, 0.0]


def test_work_sent_again_after_it_merged_earns_nothing_more(outcome: Outcome) -> None:
    assert outcome.wins.get("stale", 0) <= 1
    assert outcome.worth["stale"][-1] < 0.1 * max(outcome.worth["honest-0"])


def test_pay_follows_what_merged_work_is_worth(outcome: Outcome) -> None:
    honest = [earned(outcome, f"honest-{i}") for i in range(4)]
    assert earned(outcome, "frequent-winner") > max(honest)
    assert earned(outcome, "runner-up") < min(honest)


def test_the_same_work_from_several_keys_brings_no_more_than_from_one(outcome: Outcome) -> None:
    honest = [earned(outcome, f"honest-{i}") for i in range(4)]
    for name in ("duplicator", "pair"):
        assert earned(outcome, name) < max(honest)
