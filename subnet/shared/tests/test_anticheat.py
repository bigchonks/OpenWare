"""The anti-cheat finds both kinds of liars from the ledger and leaves honest miners alone."""

import random
from typing import Any

from openware_shared.anticheat import evidence, is_cheating, tallies
from openware_shared.ledger import Record
from openware_shared.scoring import ClaimSettings

SETTINGS = ClaimSettings()


def one(claim: float, measured: float | None, coldkey: str = "cold") -> tuple[str, Any]:
    ids = {"submission_id": f"{claim}-{measured}", "project": "press", "hotkey": "hot"}
    return "submission", ids | {"coldkey": coldkey, "claim": claim, "measured": measured}


def history(*entries: tuple[str, Any]) -> list[Record]:
    return [Record(n, kind, n, body, "", "", "", "") for n, (kind, body) in enumerate(entries)]


def caught_after(claims: list[tuple[float, float]]) -> int | None:
    for n in range(1, len(claims) + 1):
        tally = tallies(history(*(one(*c) for c in claims[:n])), SETTINGS)["cold"]
        if is_cheating(tally, SETTINGS):
            return n
    return None


def test_large_lies_are_caught_after_three() -> None:
    assert caught_after([(0.99, 0.5)] * 5) == 3
    assert caught_after([(0.9, 0.0)] * 5) == 3, "work that fails scored nothing"


def test_small_lies_add_up() -> None:
    assert caught_after([(0.9, 0.81)] * 20) == 8, "a tenth too high every time"
    assert caught_after([(0.9, 0.864)] * 30) == 20, "even within what counts as true a round"
    mixed = [(0.9, 0.9) if n % 3 == 2 else (0.9, 0.81) for n in range(40)]
    assert caught_after(mixed) is not None, "one honest claim in three hides nothing"


def test_honest_miners_are_never_caught() -> None:
    draw = random.Random(1)
    steady = [(0.9, 0.9 * draw.uniform(0.992, 1.2)) for _ in range(500)]
    assert caught_after(steady[-60:]) is None
    assert tallies(history(*(one(*c) for c in steady)), SETTINGS)["cold"].points == 0
    unlucky = [(0.9, 0.0) if n % 10 == 0 else (0.9, 0.9) for n in range(60)]
    assert caught_after(unlucky) is None, "a real mistake now and then is forgiven"
    assert caught_after([(0.5, 0.9)] * 30) is None, "too low is no lie"


def test_what_was_not_held_to_a_score_counts_for_nothing() -> None:
    assert tallies(history(*[one(0.9, None)] * 9), SETTINGS) == {}


def test_a_lifted_ban_starts_at_nothing_and_a_coldkey_answers_for_all_its_miners() -> None:
    lies = [one(0.99, 0.5)] * 3
    lifted = ("control", {"action": "unban", "target": "cold", "reason": "r"})
    assert is_cheating(tallies(history(*lies), SETTINGS)["cold"], SETTINGS)
    assert "cold" not in tallies(history(*lies, lifted), SETTINGS)
    found = tallies(history(*lies[:2], one(0.9, 0.9), one(0.99, 0.1, "other")), SETTINGS)
    assert len(evidence(found["cold"])) == 2, "a true claim is no evidence"
    assert set(found) == {"cold", "other"}
