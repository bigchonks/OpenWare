"""Comparison set and similarity multiplier."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import timedelta

from openware_harness.similarity.fingerprint import Fingerprints, similarity
from openware_shared.context import Comparison, EvaluationContext
from openware_shared.scoring import SimilaritySettings


@dataclass(frozen=True, slots=True)
class Match:
    comparison_id: str
    score: float


def should_check(score_before_similarity: float, settings: SimilaritySettings) -> bool:
    """Only submissions scoring at least `min_score` are checked for copies."""
    return score_before_similarity >= settings.min_score


def multiplier(s: float, settings: SimilaritySettings) -> float:
    """1.0 below `reduce_from`, then falling in proportion to similarity, to 0.0 for an exact match."""
    if s < settings.reduce_from:
        return 1.0
    return max(0.0, (1.0 - s) / (1.0 - settings.reduce_from))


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
