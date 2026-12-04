import itertools
from datetime import UTC, datetime, timedelta

import pytest
from similarity_samples import (
    GRID_ORIGINAL,
    LABEL_LOOP,
    PAGES_ORIGINAL,
    PAGES_RENAMED,
    prints,
)

from openware_harness.similarity.verdict import (
    Match,
    best_match,
    comparison_set,
    multiplier,
    should_check,
)
from openware_shared.context import Comparison, EvaluationContext
from openware_shared.scoring import SimilaritySettings

SETTINGS = SimilaritySettings(window_hours=24, min_score=0.5, reduce_from=0.5)
COMMITTED = datetime(2026, 11, 3, 12, tzinfo=UTC)


def comparison(
    cid: str,
    *,
    coldkey: str = "other",
    score: float = 0.7,
    hours_before: float = 1,
    carry_over: bool = False,
    fingerprints: frozenset[int] = frozenset(),
) -> Comparison:
    revealed = COMMITTED - timedelta(hours=hours_before)
    return Comparison(cid, coldkey, score, revealed, fingerprints, carry_over)


def context(*comparisons: Comparison) -> EvaluationContext:
    return EvaluationContext("sub", "mine", COMMITTED, comparisons=comparisons)


@pytest.mark.parametrize(
    ("s", "expected"),
    [
        (0.0, 1.0),
        (0.49, 1.0),
        (0.5, 1.0),
        (0.6, 0.8),
        (0.75, 0.5),
        (0.9, 0.2),
        (0.97, 0.06),
        (1.0, 0.0),
    ],
)
def test_multiplier_falls_in_proportion_to_similarity(s: float, expected: float) -> None:
    assert multiplier(s, SETTINGS) == pytest.approx(expected)


def test_multiplier_never_jumps() -> None:
    steps = [multiplier(i / 1000, SETTINGS) for i in range(1001)]
    assert all(0 <= a - b <= 0.0021 for a, b in itertools.pairwise(steps))


def test_should_check() -> None:
    assert not should_check(0.4999, SETTINGS)
    assert should_check(0.5, SETTINGS)


def test_comparison_window() -> None:
    ctx = context(
        comparison("inside", hours_before=23.9),
        comparison("edge", hours_before=24),
        comparison("old", hours_before=24.1),
        comparison("at-commit", hours_before=0),
        comparison("after", hours_before=-0.1),
    )
    assert [c.id for c in comparison_set(ctx, SETTINGS)] == ["inside", "edge", "at-commit"]


def test_comparison_coldkey_and_score() -> None:
    ctx = context(
        comparison("own", coldkey="mine"),
        comparison("low", score=0.49),
        comparison("min", score=0.5),
        comparison("own-carry", coldkey="mine", carry_over=True),
    )
    assert [c.id for c in comparison_set(ctx, SETTINGS)] == ["min"]


def test_carry_over_ignores_age_only() -> None:
    ctx = context(
        comparison("carried", hours_before=96, carry_over=True),
        comparison("carried-low", hours_before=96, score=0.3, carry_over=True),
        comparison("expired", hours_before=96),
    )
    assert [c.id for c in comparison_set(ctx, SETTINGS)] == ["carried"]


def test_best_match_picks_highest() -> None:
    submission = prints("a.ts", PAGES_RENAMED)
    candidates = [
        comparison("unrelated", fingerprints=prints("a.tsx", GRID_ORIGINAL).hashes),
        comparison("source", fingerprints=prints("a.ts", PAGES_ORIGINAL).hashes),
        comparison("partial", fingerprints=prints("a.ts", LABEL_LOOP).hashes),
    ]
    match = best_match(submission, candidates)
    assert match is not None
    assert match.comparison_id == "source"
    assert match.score >= 0.9
    assert best_match(submission, []) is None


def test_best_match_ties() -> None:
    hashes = prints("a.ts", PAGES_ORIGINAL).hashes
    submission = prints("a.ts", PAGES_RENAMED)
    candidates = [
        comparison("b", hours_before=2, fingerprints=hashes),
        comparison("c", hours_before=5, fingerprints=hashes),
        comparison("a", hours_before=5, fingerprints=hashes),
    ]
    assert best_match(submission, candidates) == Match("a", 1.0)
