"""The score each submission says it has, and what that decides (docs/scoring.md#claims).

Miners send the score their own check gave. A round tests each project's submissions from the
highest claim down and stops once the best score found is as high as the next claim, since nothing
below can win then. So a round costs about one test per project, however many miners take part, and
a claim that is not true scores 0: it takes the place of an honest one. Miners who keep making them
are blacklisted (anticheat.py).
"""

from collections.abc import Iterable, Mapping
from typing import Any

from openware_shared.incentives import Contender, ranked

ROUNDING = 0.001
"""Scores are rounded when they are reported, so two that differ by less are the same."""
UNTESTED = "untested"
"""The status of a submission that could no longer win its round, so nobody tested it."""
SPEEDUP_MARGIN = 0.75
"""The share of a measured speedup's value a miner's own check claims. Another processor measures
another speedup, and a claim has to hold on every validator."""


def claimed(manifest: Mapping[str, Any]) -> float:
    """The score a manifest claims, 0 when it names none or something that is no score."""
    score = manifest.get("score", 0.0)
    if isinstance(score, bool) or not isinstance(score, int | float) or not 0 <= score <= 1:
        return 0.0
    return float(score)


def testing_order(claims: Iterable[Contender]) -> list[Contender]:
    """Highest claim first, then as winners are ranked. A claim of 0 cannot win and is left out."""
    return ranked(claims)


def is_settled(best: float, next_claim: float) -> bool:
    """Whether no submission from `next_claim` down can win against the best score found so far.
    On equal scores the earlier commitment wins, and it is tested first."""
    return best > 0 and best >= next_claim - ROUNDING


def is_false(claim: float, measured: float, tolerance: float) -> bool:
    """Whether a claim is further above the measured score than machines differ."""
    return measured < claim * (1 - tolerance) - ROUNDING


def claim_of(report: Mapping[str, Any], half_value: float) -> float:
    """The score to claim for a submission, from its miner's own report: the one measured, with
    speedups counted for SPEEDUP_MARGIN of their value."""
    if report["status"] != "scored":
        return 0.0
    speedups = sum(float(item["value"]) for item in report.get("perf", []))
    factor = float(report.get("quality", {}).get("factor", 1.0))
    value = max(0.0, float(report["value"]) - (1 - SPEEDUP_MARGIN) * speedups * factor)
    return round(value / (value + half_value), 4)


def untested_report(submission_id: str, main_commit: str) -> dict[str, Any]:
    """A validator's report that a submission could no longer win the round on `main_commit`."""
    return {
        "status": UNTESTED,
        "submission": {"id": submission_id, "main_commit": main_commit},
        "value": 0.0,
        "submission_score": 0.0,
    }
