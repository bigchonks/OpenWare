"""Consensus, round winners, moving-average miner scores and weights (PLAN.md sections 7 and 9).

Validators, the coordinator and the simulator all call these functions, so the published rules
and the code that pays miners cannot drift apart.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

ScoreKey = tuple[str, str]
"""(hotkey, project)"""


def stake_weighted_median(values: Iterable[tuple[float, float]]) -> float:
    """The lowest value at which at least half of the stake agrees it is this value or less.

    `values` holds (value, stake) pairs. With no stake at all, every report counts equally.
    """
    pairs = sorted(values)
    if not pairs:
        raise ValueError("No values to take the median of")
    total = sum(stake for _, stake in pairs)
    if total <= 0:
        pairs = [(value, 1.0) for value, _ in pairs]
        total = float(len(pairs))
    running = 0.0
    for value, stake in pairs:
        running += stake
        if running * 2 >= total:
            return value
    return pairs[-1][0]


@dataclass(frozen=True, slots=True)
class Contender:
    submission_id: str
    score: float
    commit_block: int


def ranked(contenders: Iterable[Contender]) -> list[Contender]:
    """Best first: highest score, then earliest commitment block, then lowest id. Zero scores drop."""
    eligible = [c for c in contenders if c.score > 0]
    return sorted(eligible, key=lambda c: (-c.score, c.commit_block, c.submission_id))


def ema_alpha(round_seconds: float, half_life_hours: float) -> float:
    """a = 1 - 0.5 ^ (round_length / half_life), from the actual round length."""
    return float(1.0 - 0.5 ** (round_seconds / (half_life_hours * 3600.0)))


@dataclass(frozen=True, slots=True)
class RoundResult:
    """A miner's best submission score in one project for one round, less any winner check
    penalty, and whether it merged."""

    hotkey: str
    project: str
    score: float
    merged: bool = False


def update_scores(
    scores: Mapping[ScoreKey, float],
    results: Iterable[RoundResult],
    alpha: float,
    winner_boost: float,
) -> dict[ScoreKey, float]:
    """S = max(0, a * x + (1 - a) * S), where x is the round's best score, boosted if it merged.

    Miners with a score but no result this round get x = 0 and decay. A result can be below 0,
    for a winner that lost a winner check penalty, and then takes from the score.
    """
    inputs: dict[ScoreKey, float] = {}
    for result in results:
        x = result.score * (1 + winner_boost) if result.merged else result.score
        key = (result.hotkey, result.project)
        inputs[key] = max(inputs[key], x) if key in inputs else x
    updated = {}
    for key in set(scores) | set(inputs):
        value = max(0.0, alpha * inputs.get(key, 0.0) + (1 - alpha) * scores.get(key, 0.0))
        if value > 1e-12:
            updated[key] = value
    return updated


def follow_coldkeys(
    scores: Mapping[ScoreKey, float],
    coldkey_of: Mapping[str, str],
    registered: Iterable[str],
) -> dict[ScoreKey, float]:
    """Scores of a deregistered hotkey move to another registered hotkey of the same coldkey.

    The receiving hotkey keeps the higher of the two scores in each project, so cycling hotkeys
    cannot add scores together. Scores with no registered hotkey of the same coldkey are dropped.
    """
    live = set(registered)
    heirs: dict[str, str] = {}
    for hotkey in sorted(live):
        heirs.setdefault(coldkey_of.get(hotkey, ""), hotkey)
    moved: dict[ScoreKey, float] = {k: v for k, v in scores.items() if k[0] in live}
    for (hotkey, project), value in sorted(scores.items()):
        if hotkey in live:
            continue
        heir = heirs.get(coldkey_of.get(hotkey, "\0"))
        if heir is not None:
            moved[(heir, project)] = max(moved.get((heir, project), 0.0), value)
    return moved


def _cap(weights: dict[str, float], cap: float) -> dict[str, float]:
    """Caps each weight and hands the excess to the uncapped weights pro rata, until none exceeds it."""
    capped: set[str] = set()
    result = dict(weights)
    for _ in range(len(result) + 1):
        over = {k for k, v in result.items() if v > cap + 1e-12}
        if not over:
            break
        excess = sum(result[k] - cap for k in over)
        for k in over:
            result[k] = cap
        capped |= over
        free = {k: v for k, v in result.items() if k not in capped and v > 0}
        free_total = sum(free.values())
        if free_total <= 0:
            break
        for k, v in free.items():
            result[k] = v + excess * v / free_total
    return result


def miner_weights(
    scores: Mapping[ScoreKey, float],
    shares: Mapping[str, float],
    eligible: Iterable[str],
    concentration_cap: float,
    cap_min_miners: int,
) -> dict[str, float]:
    """w_i = sum over projects of share_p * S_ip / sum_j S_jp, normalised to 1.

    A project where every eligible miner scores 0 passes its share to the other projects in
    proportion to their shares. Once `cap_min_miners` miners hold weight, none holds more than
    `concentration_cap`. Returns an empty mapping when no eligible miner has a score.
    """
    allowed = set(eligible)
    totals: dict[str, float] = defaultdict(float)
    for (hotkey, project), value in scores.items():
        if hotkey in allowed and shares.get(project, 0) > 0:
            totals[project] += value
    live_share = sum(shares[p] for p, total in totals.items() if total > 0)
    if live_share <= 0:
        return {}
    weights: dict[str, float] = defaultdict(float)
    for (hotkey, project), value in scores.items():
        if hotkey in allowed and totals.get(project, 0) > 0:
            weights[hotkey] += shares[project] / live_share * value / totals[project]
    holders = {k: v for k, v in weights.items() if v > 0}
    if len(holders) >= cap_min_miners and concentration_cap * len(holders) >= 1:
        holders = _cap(holders, concentration_cap)
    total = sum(holders.values())
    return {k: v / total for k, v in sorted(holders.items())}


WEIGHTS_VERSION = 2
"""Bumped with every change to scoring code, so validators must run the current version."""
