import math
import statistics
from collections.abc import Sequence
from dataclasses import dataclass


def mann_whitney_p(a: Sequence[float], b: Sequence[float]) -> float:
    """Two-sided Mann-Whitney U p-value, normal approximation with tie and continuity correction."""
    n1, n2 = len(a), len(b)
    if n1 == 0 or n2 == 0:
        return 1.0
    pooled = sorted([(value, 0) for value in a] + [(value, 1) for value in b])
    ranks = [0.0] * len(pooled)
    ties = 0.0
    index = 0
    while index < len(pooled):
        end = index
        while end + 1 < len(pooled) and pooled[end + 1][0] == pooled[index][0]:
            end += 1
        rank = (index + end) / 2 + 1
        for position in range(index, end + 1):
            ranks[position] = rank
        size = end - index + 1
        ties += size**3 - size
        index = end + 1
    rank_sum = sum(rank for rank, (_, group) in zip(ranks, pooled, strict=True) if group == 0)
    u = rank_sum - n1 * (n1 + 1) / 2
    n = n1 + n2
    variance = n1 * n2 / 12 * ((n + 1) - ties / (n * (n - 1)))
    if variance <= 0:
        return 1.0
    z = (abs(u - n1 * n2 / 2) - 0.5) / math.sqrt(variance)
    return min(1.0, math.erfc(max(z, 0.0) / math.sqrt(2)))


@dataclass(frozen=True, slots=True)
class Comparison:
    base_median: float
    candidate_median: float
    ratio: float
    p_value: float

    def faster(self, min_ratio: float, max_p: float) -> bool:
        return self.ratio >= min_ratio and self.p_value <= max_p

    def worse(self, tolerance: float, max_p: float) -> bool:
        return self.ratio < 1 / (1 + tolerance) and self.p_value <= max_p


def compare(base: Sequence[float], candidate: Sequence[float]) -> Comparison:
    """ratio = median(base) / median(candidate): above 1 means the candidate is faster or smaller."""
    base_median, candidate_median = statistics.median(base), statistics.median(candidate)
    ratio = base_median / candidate_median if candidate_median > 0 else math.inf
    return Comparison(base_median, candidate_median, ratio, mann_whitney_p(base, candidate))


def exact(base: float, candidate: float) -> Comparison:
    """A count with no noise, such as fuel: one run per side, and any difference is significant."""
    ratio = base / candidate if candidate > 0 else math.inf
    return Comparison(base, candidate, ratio, 1.0 if base == candidate else 0.0)


def geometric_mean(values: Sequence[float]) -> float:
    return math.exp(sum(math.log(v) for v in values) / len(values)) if values else 1.0
