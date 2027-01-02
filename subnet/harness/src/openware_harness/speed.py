"""Whether a change makes a tool's commands faster or slower than main (docs/harness.md#speed).

The validation run gives the processor time of every command on main and on the candidate. One run
each only raises a suspicion: `suspects`. The tests that show it best then run several times on
both, taking turns, and `judged` says what is really faster or slower.
"""

import json
from collections import defaultdict
from collections.abc import Collection, Iterable
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from openware_harness.bench.stats import Comparison, compare
from openware_harness.gates.playwright_report import TestKey
from openware_harness.scoring import perf_value
from openware_shared.scoring import CommandSpeed, Scoring
from openware_shared.spec import Spec

Use = tuple[int, float, float]
"""How often a command ran in a test, its processor time in all and its longest run's, in ms."""
Speeds = dict[TestKey, dict[str, Use]]
OUTSIDE = ""
"""Stands for the time no command took, such as the tool's start."""
TESTS_PER_COMMAND = 1
FIRST_LOOK = 2
"""After this many runs on each side, a difference that has gone is not measured further."""
SUSPICION = 0.4
"""The share of the asked speedup that one run each has to show, as a single run is less exact."""
SETTLED = 4
"""After this many runs on each side the middle one is steady, so it has to show SETTLED_SHARE."""
SETTLED_SHARE = 0.8

OWN_TIME, OWN_SPEEDUP = 1.5, 1.1
"""How much longer a command has to take, and how much faster it has to get, for a miner's own check
to count it than for a validator to."""


def own_check(settings: CommandSpeed) -> CommandSpeed:
    """The settings of a miner's own check. Another machine measures another time, and a speedup
    that just counts here may just not count there, which would make an honest claim false."""
    return replace(
        settings,
        min_ms=settings.min_ms * OWN_TIME,
        min_speedup=settings.min_speedup * OWN_SPEEDUP,
    )


def parse_speeds(report: str, key: Any) -> Speeds:
    """The readings in a Vitest report (tests/harness/speed.ts), by test; `key` makes a test's key
    from its file and title. Only tests that passed count: one that failed did not do the work."""
    speeds: Speeds = {}
    for result in json.loads(report).get("testResults", []):
        for test in result.get("assertionResults") or []:
            found = (test.get("meta") or {}).get("speed")
            if test.get("status") == "passed" and isinstance(found, dict):
                uses = {str(c): (int(n), float(t), float(m)) for c, (n, t, m) in found.items()}
                speeds[key(str(result.get("name", "")), str(test.get("title", "")))] = uses
    return speeds


def quicker(first: Speeds, second: Speeds, commands: Collection[str] | None = None) -> Speeds:
    """Each reading of `first`, or that of `second` where it took less. A command is slow the first
    time a process runs it, which says nothing about the command, and two runs that go opposite
    ways through the tests seldom both start with it. With `commands`, only theirs change."""
    return {
        test: {
            command: min(use, second.get(test, {}).get(command, use), key=lambda each: each[1])
            if commands is None or command in commands
            else use
            for command, use in uses.items()
        }
        for test, uses in first.items()
    }


def speed_rows(speeds: Speeds) -> list[Any]:
    return [[*key, uses] for key, uses in sorted(speeds.items())]


def speeds_from_rows(rows: Iterable[Any]) -> Speeds:
    return {
        (file, title, kind): {command: (n, t, m) for command, (n, t, m) in uses.items()}
        for file, title, kind, uses in rows
    }


def totals(speeds: Speeds, tests: Iterable[TestKey]) -> dict[str, float]:
    """Each command's processor time over `tests`, in ms."""
    found: dict[str, float] = defaultdict(float)
    for test in tests:
        for command, (_, total, _) in speeds.get(test, {}).items():
            found[command] += total
    return dict(found)


def _longest(speeds: Speeds, tests: Iterable[TestKey], command: str) -> float:
    return max((speeds[t][command][2] for t in tests if command in speeds.get(t, {})), default=0.0)


def _looks(settings: CommandSpeed, runs: int = 1) -> tuple[float, float]:
    """How much faster or slower a command must look, after `runs` on each side, to be measured
    further."""
    faster = 1 + (settings.min_speedup - 1) * (SETTLED_SHARE if runs >= SETTLED else SUSPICION)
    # A slowdown decides nothing, so only one close to what is reported is worth the time.
    return faster, 1 + (settings.report_slowdown - 1) / 2


def suspects(
    base: Speeds, candidate: Speeds, settings: CommandSpeed, *, slowdowns: bool = True
) -> list[str]:
    """The commands that may be faster, or with `slowdowns` slower, than main by as much as the
    settings ask. Only tests that passed on both count, and only commands with a run long enough to
    notice."""
    both = sorted(set(base) & set(candidate))
    before, after = totals(base, both), totals(candidate, both)
    faster, slower = _looks(settings)
    found = []
    for command in sorted((set(before) & set(after)) - {OUTSIDE}):
        first, second = max(before[command], 1.0), max(after[command], 1.0)
        gained = first / second >= faster and _longest(base, both, command) >= settings.min_ms
        lost = (
            slowdowns
            and second / first >= slower
            and _longest(candidate, both, command) >= settings.min_ms
        )
        if gained or lost:
            found.append(command)
    return found


def left_to_confirm(
    base: list[dict[str, float]],
    candidate: list[dict[str, float]],
    commands: Iterable[str],
    settings: CommandSpeed,
    *,
    slowdowns: bool = True,
) -> list[str]:
    """The commands that still differ in the runs so far, faster or with `slowdowns` slower. Most suspicions are the noise of a single
    run, and end here after a few seconds instead of minutes."""
    faster, slower = _looks(settings, len(base))
    left = []
    for command in commands:
        ratio = compare(
            [run.get(command, 0.0) for run in base], [run.get(command, 0.0) for run in candidate]
        ).ratio
        if ratio >= faster or (slowdowns and ratio <= 1 / slower):
            left.append(command)
    return left


def still_suspected(
    base: list[dict[str, float]],
    candidate: list[dict[str, float]],
    commands: Iterable[str],
    settings: CommandSpeed,
    *,
    slowdowns: bool = True,
) -> bool:
    """Whether more runs could confirm a difference."""
    return len(base) < FIRST_LOOK or bool(
        left_to_confirm(base, candidate, commands, settings, slowdowns=slowdowns)
    )


def telling_tests(base: Speeds, candidate: Speeds, commands: Iterable[str]) -> list[TestKey]:
    """For each command, the tests in which it takes most, so that few tests need to run again."""
    both = set(base) & set(candidate)
    chosen: set[TestKey] = set()
    for command in commands:

        def taken(test: TestKey, command: str = command) -> float:
            return sum(s[test].get(command, (0, 0.0, 0.0))[1] for s in (base, candidate))

        using = [test for test in both if taken(test) > 0]
        chosen.update(sorted(using, key=lambda test: (-taken(test), test))[:TESTS_PER_COMMAND])
    return sorted(chosen)


@dataclass(frozen=True, slots=True)
class CommandChange:
    command: str
    comparison: Comparison
    faster: bool
    slower: bool

    def row(self, max_p_value: float) -> dict[str, Any]:
        """As a report lists a benchmark's measurement."""
        c = self.comparison
        return {
            "benchmark": self.command,
            "input": "validation tests",
            "metric": "cpu ms",
            "base_median": round(c.base_median, 2),
            "candidate_median": round(c.candidate_median, 2),
            "ratio": round(min(c.ratio, 1e9), 4),
            "p_value": round(c.p_value, 6),
            "significant": c.p_value <= max_p_value,
        }


def judged(
    base: list[dict[str, float]],
    candidate: list[dict[str, float]],
    commands: Iterable[str],
    settings: CommandSpeed,
    max_p_value: float,
    gains: Collection[str] | None = None,
) -> list[CommandChange]:
    """What the repeated runs say of each command. `base` and `candidate` hold each run's totals.
    Only those in `gains` may count as faster, or all without it: a command that was measured again
    because it looked slower is one that validators do not look at.

    A command counts as faster only when the runs as a whole got faster by at least half of what it
    gained: work that only moved to another command, or to the tool's start, is no gain.
    """

    def in_all(runs: list[dict[str, float]]) -> list[float]:
        return [sum(run.values()) for run in runs]

    whole = compare(in_all(base), in_all(candidate))
    found = []
    for command in commands:
        c = compare([r.get(command, 0.0) for r in base], [r.get(command, 0.0) for r in candidate])
        sure = c.p_value <= max_p_value
        gained = c.base_median - c.candidate_median
        moved = whole.base_median - whole.candidate_median < gained / 2
        found.append(
            CommandChange(
                command,
                c,
                faster=sure
                and c.ratio >= settings.min_speedup
                and not moved
                and (gains is None or command in gains),
                slower=sure
                and c.ratio <= 1 / settings.report_slowdown
                and -gained >= settings.min_ms,
            )
        )
    return found


def speedup_values(changes: Iterable[CommandChange], spec: Spec, scoring: Scoring) -> list[dict[str, Any]]:  # fmt: skip
    """The value of each feature that got faster: its command with the largest speedup counts, once,
    weighted by the feature's priority. Opening and saving belong to no feature and count as the
    first priority does, each on its own."""
    priority_of = {c.id: (f.id, f.priority) for f in spec.features for c in f.commands}
    best: dict[str, tuple[CommandChange, int]] = {}
    for change in changes:
        if not change.faster:
            continue
        feature, priority = priority_of.get(change.command, (change.command, 1))
        known = best.get(feature)
        if known is None or change.comparison.ratio > known[0].comparison.ratio:
            best[feature] = (change, priority)
    return [
        {
            "benchmark": change.command,
            "speedup": round(change.comparison.ratio, 4),
            "value": round(perf_value(change.comparison.ratio, 1 / priority, scoring), 4),
        }
        for change, priority in sorted(best.values(), key=lambda item: item[0].command)
    ]


def speed_test_file(tree: Path, project_id: str) -> list[str]:
    """The project's speed tests, in one file: the tool's commands on large files. They run with the
    validation tests and must keep passing like them, but stand for no criterion."""
    file = f"tests/speed/{project_id}.test.ts"
    return [file] if (tree / file).is_file() else []
