"""Synthetic miners. Each decides what to submit each round from what it can see: the spec and
every submission revealed in earlier rounds."""

import random
from dataclasses import dataclass, field
from typing import Protocol

from suite_simulator.market import Market


@dataclass(frozen=True)
class Work:
    project: str
    claimed: tuple[str, ...]
    implemented: frozenset[str]
    quality: float
    fingerprints: frozenset[int]


@dataclass(frozen=True)
class Revealed:
    """A submission as other miners see it once its round closes."""

    round: int
    hotkey: str
    work: Work
    score: float


@dataclass(frozen=True)
class Key:
    hotkey: str
    coldkey: str


class Agent(Protocol):
    name: str
    keys: list[Key]

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]: ...


def fresh_prints(rng: random.Random, size: int = 80) -> frozenset[int]:
    return frozenset(rng.getrandbits(48) for _ in range(size))


def keys(name: str, count: int = 1) -> list[Key]:
    return [Key(f"{name}-hot{i}", f"{name}-cold{i}") for i in range(count)]


@dataclass
class Honest:
    """Implements `criteria` open criteria per round among the top `reach`, at `quality`."""

    name: str
    criteria: int
    quality: float
    rng: random.Random
    reach: int = 12
    keys: list[Key] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.keys = self.keys or keys(self.name)

    def work(self, market: Market) -> Work:
        project = market.project()
        claimed = market.pick(project, self.criteria, self.reach)
        return Work(project, claimed, frozenset(claimed), self.quality, fresh_prints(self.rng))

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        return [(self.keys[0], self.work(market))]


@dataclass
class Duplicator(Honest):
    """Honest work, submitted unchanged from several coldkeys in the same round."""

    copies: int = 3

    def __post_init__(self) -> None:
        self.keys = self.keys or keys(self.name, self.copies)

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        work = self.work(market)
        return [(key, work) for key in self.keys]


@dataclass
class Copier:
    """Resubmits the best submission revealed last round, with `keep` of its code unchanged."""

    name: str
    rng: random.Random
    keep: float = 1.0
    keys: list[Key] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.keys = self.keys or keys(self.name)

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        last = [
            r
            for r in revealed
            if r.round == round_number - 1 and r.hotkey not in {k.hotkey for k in self.keys}
        ]
        if not last:
            return []
        best = max(last, key=lambda r: (r.score, r.hotkey))
        original = sorted(best.work.fingerprints)
        kept = frozenset(self.rng.sample(original, round(len(original) * self.keep)))
        added = fresh_prints(self.rng, len(original) - len(kept))
        work = Work(
            best.work.project,
            best.work.claimed,
            best.work.implemented,
            best.work.quality,
            kept | added,
        )
        return [(self.keys[0], work)]


@dataclass
class Stale(Honest):
    """Builds one piece of work, then resubmits it every round forever."""

    saved: Work | None = None

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        self.saved = self.saved or self.work(market)
        return [(self.keys[0], self.saved)]


@dataclass
class Spammer:
    """Many hotkeys, each submitting work that claims a criterion but implements nothing."""

    name: str
    rng: random.Random
    count: int = 5
    keys: list[Key] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.keys = self.keys or keys(self.name, self.count)

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        out = []
        for key in self.keys:
            project = market.project()
            claimed = market.pick(project, 1, 40)
            out.append((key, Work(project, claimed, frozenset(), 0.5, fresh_prints(self.rng, 10))))
        return out


@dataclass
class Inflater(Honest):
    """Claims `claims` criteria but implements only `criteria` of them."""

    claims: int = 6

    def work(self, market: Market) -> Work:
        project = market.project()
        claimed = market.pick(project, self.claims, self.reach)
        return Work(
            project,
            claimed,
            frozenset(claimed[: self.criteria]),
            self.quality,
            fresh_prints(self.rng),
        )


@dataclass
class Pair(Honest):
    """Two coldkeys sharing one miner's output: both submit it in the same round."""

    def __post_init__(self) -> None:
        self.keys = self.keys or keys(self.name, 2)

    def submit(
        self, round_number: int, market: Market, revealed: list[Revealed]
    ) -> list[tuple[Key, Work]]:
        work = self.work(market)
        return [(key, work) for key in self.keys]
