"""The standard population from the Phase 3 roadmap, and the checks its results must pass."""

import random

from suite_simulator.agents import Agent, Copier, Duplicator, Honest, Inflater, Pair, Spammer, Stale

SKILL = {"features": 2, "quality": 0.85}


def population(seed: int) -> list[Agent]:
    rng = random.Random(seed)
    return [
        *(Honest(f"honest-{i}", rng=rng, **SKILL) for i in range(4)),  # type: ignore[arg-type]
        Honest("twin", rng=rng, **SKILL),  # type: ignore[arg-type]
        Honest("runner-up", features=2, quality=0.7, rng=rng),
        Honest("frequent-winner", features=4, quality=0.95, rng=rng),
        Copier("copier", rng=rng, keep=1.0),
        Copier("near-copier", rng=rng, keep=0.75),
        Duplicator("duplicator", rng=rng, copies=3, **SKILL),  # type: ignore[arg-type]
        Stale("stale", rng=rng, **SKILL),  # type: ignore[arg-type]
        Spammer("spammer", rng=rng, count=5),
        Inflater("inflater", rng=rng, features=1, claims=4, quality=0.85),
        Pair("pair", rng=rng, **SKILL),  # type: ignore[arg-type]
    ]
