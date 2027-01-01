"""Consensus, round winners, what miners' merged work is worth, and weights (docs/incentives.md).

Validators, the coordinator and the simulator all call these functions, so the published rules
and the code that pays miners cannot drift apart.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass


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


NEGLIGIBLE = 0.01
"""Worth below this is forgotten. The smallest change that merges is worth far more."""


def kept_after(seconds: float, half_life_hours: float) -> float:
    """The share of a miner's worth that is left after some time without new work."""
    return float(0.5 ** (max(0.0, seconds) / (half_life_hours * 3600.0)))


@dataclass(frozen=True, slots=True)
class Change:
    """What one submission does to its miner's worth: what it is worth when it merged, below 0
    when it failed the winner check."""

    hotkey: str
    worth: float


def update_worth(
    worth: Mapping[str, float], changes: Iterable[Change], kept: float
) -> dict[str, float]:
    """Each miner's worth after a round: what is left of the earlier one and the round's changes.
    It is never below 0."""
    total: dict[str, float] = defaultdict(float)
    for hotkey, value in worth.items():
        total[hotkey] = value * kept
    for change in changes:
        total[change.hotkey] += change.worth
    return {hotkey: value for hotkey, value in total.items() if value >= NEGLIGIBLE}


def follow_coldkeys(
    worth: Mapping[str, float],
    coldkey_of: Mapping[str, str],
    registered: Iterable[str],
) -> dict[str, float]:
    """The worth of a deregistered hotkey moves to another registered hotkey of the same coldkey,
    which keeps the higher of the two. Worth with no registered hotkey of its coldkey is dropped."""
    live = set(registered)
    heirs: dict[str, str] = {}
    for hotkey in sorted(live):
        heirs.setdefault(coldkey_of.get(hotkey, ""), hotkey)
    moved = {hotkey: value for hotkey, value in worth.items() if hotkey in live}
    for hotkey, value in sorted(worth.items()):
        heir = None if hotkey in live else heirs.get(coldkey_of.get(hotkey, "\0"))
        if heir is not None:
            moved[heir] = max(moved.get(heir, 0.0), value)
    return moved


def miner_weights(worth: Mapping[str, float], eligible: Iterable[str]) -> dict[str, float]:
    """Each eligible miner's share of all their worth, in every project together. Empty when none
    has any."""
    allowed = set(eligible)
    holders = {h: value for h, value in sorted(worth.items()) if h in allowed and value > 0}
    total = sum(holders.values())
    return {hotkey: value / total for hotkey, value in holders.items()}


WEIGHTS_VERSION = 4
"""Bumped with every change to scoring code, so validators must run the current version."""
