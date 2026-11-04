from datetime import UTC, datetime, timedelta

import pytest
from similarity_samples import (
    GRID_ORIGINAL,
    LABEL_LOOP,
    LABEL_REDUCE,
    PAGES_EDITED,
    PAGES_ORIGINAL,
    PAGES_RENAMED,
    prints,
)

from suite_harness.similarity.verdict import (
    Match,
    RoundEntry,
    best_match,
    comparison_set,
    is_copy,
    multiplier,
    same_round_losers,
    should_check,
)
from suite_shared.context import Comparison, EvaluationContext
from suite_shared.scoring import SimilaritySettings

SETTINGS = SimilaritySettings(
    window_hours=24, min_score=0.5, reduce_from=0.5, copy_at=0.9, floor=0.2
)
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
    [(0.0, 1.0), (0.49, 1.0), (0.5, 1.0), (0.7, 0.6), (0.8999, 0.2002), (0.9, 0.0), (1.0, 0.0)],
)
def test_multiplier(s: float, expected: float) -> None:
    assert multiplier(s, SETTINGS) == pytest.approx(expected)


def test_copy_verdict() -> None:
    assert not is_copy(0.8999, SETTINGS)
    assert is_copy(0.9, SETTINGS)
    assert is_copy(1.0, SETTINGS)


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


def entry(eid: str, coldkey: str, block: int, text: str) -> RoundEntry:
    return RoundEntry(eid, coldkey, block, prints("src/pages.ts", text))


def test_same_round_earliest_keeps_score() -> None:
    entries = [
        entry("late", "bob", 120, PAGES_RENAMED),
        entry("early", "alice", 100, PAGES_ORIGINAL),
        entry("independent", "carol", 90, LABEL_REDUCE),
    ]
    assert same_round_losers(entries, SETTINGS) == {"late"}


def test_same_round_needs_different_coldkeys() -> None:
    entries = [entry("a", "alice", 100, PAGES_ORIGINAL), entry("b", "alice", 101, PAGES_RENAMED)]
    assert same_round_losers(entries, SETTINGS) == set()


def test_same_round_block_tie_goes_to_lower_id() -> None:
    entries = [entry("y", "bob", 100, PAGES_RENAMED), entry("x", "alice", 100, PAGES_ORIGINAL)]
    assert same_round_losers(entries, SETTINGS) == {"y"}


def test_same_round_similar_work_below_copy_at_is_kept() -> None:
    entries = [entry("a", "alice", 1, LABEL_LOOP), entry("b", "bob", 2, LABEL_REDUCE)]
    assert same_round_losers(entries, SETTINGS) == set()


def test_same_round_transitive() -> None:
    first = PAGES_ORIGINAL
    middle = PAGES_ORIGINAL + LABEL_LOOP
    last = LABEL_LOOP
    a, c = prints("src/pages.ts", first), prints("src/pages.ts", last)
    assert a.hashes.isdisjoint(c.hashes)

    entries = [
        entry("c", "carol", 30, last),
        entry("a", "alice", 10, first),
        entry("b", "bob", 20, middle),
    ]
    assert same_round_losers(entries, SETTINGS) == {"b", "c"}
    assert same_round_losers(list(reversed(entries)), SETTINGS) == {"b", "c"}


def test_same_round_three_way_copies() -> None:
    entries = [
        entry("a", "alice", 10, PAGES_ORIGINAL),
        entry("b", "bob", 11, PAGES_RENAMED),
        entry("c", "carol", 12, PAGES_EDITED),
    ]
    assert same_round_losers(entries, SETTINGS) == {"b", "c"}
