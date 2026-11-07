"""The simulated product spec: projects with ranked features that close when a merge completes them.

A feature counts only when all its criteria are met, so miners deliver whole features."""

import math
import random
from dataclasses import dataclass, field


@dataclass
class Market:
    """Keeps every project's spec ahead of the miners, as the owner does (PLAN.md section 9)."""

    shares: dict[str, float]
    rng: random.Random
    feature_base: float = 100.0
    min_open: int = 30
    values: dict[str, dict[str, float]] = field(default_factory=dict)
    met: set[str] = field(default_factory=set)
    next_rank: dict[str, int] = field(default_factory=dict)

    def __post_init__(self) -> None:
        for project in self.shares:
            self.values[project] = {}
            self.next_rank[project] = 1
            self.replenish(project)

    def replenish(self, project: str) -> None:
        while len(self.open(project)) < self.min_open:
            rank = self.next_rank[project]
            self.next_rank[project] += 1
            self.values[project][f"{project}.f{rank}"] = self.feature_base / math.sqrt(rank)

    def open(self, project: str) -> list[str]:
        return [c for c in self.values[project] if c not in self.met]

    def value(self, project: str, feature: str) -> float:
        return 0.0 if feature in self.met else self.values[project].get(feature, 0.0)

    def pick(self, project: str, count: int, top: int) -> tuple[str, ...]:
        """`count` open features from the `top` highest-ranked open ones."""
        pool = self.open(project)[:top]
        return tuple(self.rng.sample(pool, min(count, len(pool))))

    def project(self) -> str:
        names = sorted(self.shares)
        return self.rng.choices(names, weights=[self.shares[n] for n in names])[0]

    def close(self, project: str, features: set[str]) -> None:
        self.met |= features
        self.replenish(project)
