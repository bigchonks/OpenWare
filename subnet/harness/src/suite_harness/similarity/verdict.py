"""Comparison set, similarity multiplier, copy verdict and same-round duplicates."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import timedelta

from suite_harness.similarity.fingerprint import Fingerprints, similarity
from suite_shared.context import Comparison, EvaluationContext
from suite_shared.scoring import SimilaritySettings


@dataclass(frozen=True, slots=True)
class Match:
    comparison_id: str
    score: float


@dataclass(frozen=True, slots=True)
class RoundEntry:
    id: str
    coldkey: str
    commitment_block: int
    fingerprints: Fingerprints


def should_check(score_before_similarity: float, settings: SimilaritySettings) -> bool:
    """Only submissions scoring at least `min_score` are checked for copies."""
    return score_before_similarity >= settings.min_score


def multiplier(s: float, settings: SimilaritySettings) -> float:
    """1.0 below `reduce_from`, linear down to `floor` just below `copy_at`, 0.0 for a copy."""
    if s < settings.reduce_from:
        return 1.0
    if s >= settings.copy_at:
        return 0.0
    progress = (s - settings.reduce_from) / (settings.copy_at - settings.reduce_from)
    return 1.0 - (1.0 - settings.floor) * progress


def is_copy(s: float, settings: SimilaritySettings) -> bool:
    """A blatant copy, which takes the copy penalty instead of a score."""
    return s >= settings.copy_at


def comparison_set(context: EvaluationContext, settings: SimilaritySettings) -> list[Comparison]:
    """Comparisons from other coldkeys worth checking against, in their original order."""
    window_start = context.committed_at - timedelta(hours=settings.window_hours)
    return [
        comparison
        for comparison in context.comparisons
        if comparison.coldkey != context.coldkey
        and comparison.score >= settings.min_score
        and comparison.revealed_at <= context.committed_at
        and (comparison.carry_over or comparison.revealed_at >= window_start)
    ]


def best_match(submission: Fingerprints, candidates: Iterable[Comparison]) -> Match | None:
    """The most similar candidate; ties go to the earliest reveal, then the lowest id."""
    scored = [(similarity(submission, c.fingerprints), c) for c in candidates]
    if not scored:
        return None
    score, comparison = min(scored, key=lambda item: (-item[0], item[1].revealed_at, item[1].id))
    return Match(comparison.id, score)


def same_round_losers(entries: Sequence[RoundEntry], settings: SimilaritySettings) -> set[str]:
    """Ids of same-round entries that duplicate an earlier commitment from another coldkey."""
    ordered = sorted(entries, key=lambda entry: (entry.commitment_block, entry.id))
    losers: set[str] = set()
    for index, later in enumerate(ordered):
        if any(
            earlier.coldkey != later.coldkey and _pair_score(earlier, later) >= settings.copy_at
            for earlier in ordered[:index]
        ):
            losers.add(later.id)
    return losers


def _pair_score(first: RoundEntry, second: RoundEntry) -> float:
    return max(
        similarity(first.fingerprints, second.fingerprints.hashes),
        similarity(second.fingerprints, first.fingerprints.hashes),
    )
