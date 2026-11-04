import math

from suite_shared.scoring import Scoring


def criterion_value(spec_value: float, met: bool) -> float:
    return 0.0 if met else spec_value


def perf_value(speedup: float, usage_weight: float, scoring: Scoring) -> float:
    return scoring.value.perf_rate * math.log2(speedup) * usage_weight if speedup > 1 else 0.0


def maintenance_value(lines_removed: float, baseline_cleared: float, scoring: Scoring) -> float:
    rates = scoring.value
    raw = (
        max(0.0, lines_removed) * rates.maintenance_per_line
        + max(0.0, baseline_cleared) * rates.maintenance_per_baseline_fix
    )
    return min(rates.maintenance_cap, raw)


def submission_value(verified: float, quality: float, multiplier: float) -> float:
    """value = similarity_multiplier x quality x the sum of verified claim values."""
    return multiplier * quality * verified


def submission_score(value: float, scoring: Scoring) -> float:
    """Maps unbounded value onto 0 to 1: value / (value + half_value)."""
    return value / (value + scoring.score.half_value) if value > 0 else 0.0


def inflated(verified: float, claimed: float, scoring: Scoring) -> bool:
    return claimed > 0 and verified < scoring.claims.min_verified_ratio * claimed
