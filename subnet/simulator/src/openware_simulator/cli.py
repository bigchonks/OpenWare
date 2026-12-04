import argparse
import sys
from pathlib import Path

from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_simulator.population import population
from openware_simulator.sim import Simulation


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="openware-simulator",
        description="Replay synthetic miners through the real scoring code",
    )
    parser.add_argument("--rounds", type=int, default=240)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--round-seconds", type=int, default=3600)
    parser.add_argument(
        "--repo", type=Path, default=None, help="Repository whose scoring.yaml to use"
    )
    args = parser.parse_args(argv)
    scoring = load_scoring(args.repo or find_root())
    outcome = Simulation(
        population(args.seed), scoring, {"a": 0.5, "b": 0.5}, args.seed, args.round_seconds
    ).run(args.rounds)
    print(f"{'agent':<16} {'emission':>9} {'wins':>5} {'mean submission':>16} {'final score':>12}")
    for name, scores in sorted(
        outcome.scores.items(), key=lambda kv: -outcome.emission.get(kv[0], 0)
    ):
        subs = outcome.submission_scores.get(name, [])
        mean = sum(subs) / len(subs) if subs else 0.0
        print(
            f"{name:<16} {outcome.emission.get(name, 0):>9.4f} {outcome.wins.get(name, 0):>5} "
            f"{mean:>16.3f} {scores[-1]:>12.3f}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
