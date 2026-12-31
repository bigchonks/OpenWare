"""A project's tasks for the miner's page and for choosing between projects: every spec feature and
bug, with its worth, priority, what it depends on, and whether it is complete, read from the spec at
the round's base so they match what the agent is told."""

from dataclasses import dataclass
from pathlib import Path

import yaml

from openware_agent_miner.repo import GitError, git
from openware_shared.repo import parse_yaml
from openware_shared.scoring import Scoring, load_scoring, parse_scoring
from openware_shared.spec import Spec, load_spec, parse_spec


@dataclass(frozen=True, slots=True)
class TaskInfo:
    id: str
    kind: str
    """feature or bug"""
    title: str
    priority: int
    """A bug has its feature's priority."""
    worth: float
    criteria: int
    met: int
    depends_on: tuple[str, ...]
    waiting_on: tuple[str, ...]
    """Features it depends on that are not complete, so it is worth nothing until they are."""
    complete: bool | None
    """None while the base's results are not known."""
    pushed: bool
    """Completed by work pushed in this round."""
    severity: str = ""


def owner_files(repo: Path, commit: str | None, project: str) -> tuple[Spec, Scoring]:
    """The spec and scoring at `commit`; the clone's own when the commit is unknown or not
    fetched yet."""
    if commit:
        try:
            spec = git(repo, "show", f"{commit}:product/spec/{project}.yaml")
            scoring = git(repo, "show", f"{commit}:product/scoring.yaml")
            return parse_spec(parse_yaml(spec)), parse_scoring(parse_yaml(scoring))
        except (GitError, yaml.YAMLError, KeyError, TypeError, ValueError):
            pass
    return load_spec(repo, project), load_scoring(repo)


def task_list(
    spec: Spec, scoring: Scoring, met: frozenset[str] | None, pushed: frozenset[str]
) -> list[TaskInfo]:
    """Features by priority, then bugs. `met` holds the criterion and bug ids passing on the
    base, or None when that is not known; `pushed` the features and bugs the round's pushed work
    completes."""
    known = met or frozenset()
    tasks = []
    for feature in spec.by_priority():
        waiting = tuple(d for d in spec.waiting_on(feature, known) if d not in pushed)
        tasks.append(
            TaskInfo(
                id=feature.id,
                kind="feature",
                title=feature.summary,
                priority=feature.priority,
                worth=round(feature.value(scoring.value.feature_base), 2),
                criteria=len(feature.criteria),
                met=sum(1 for c in feature.criteria if c.id in known),
                depends_on=feature.depends_on,
                waiting_on=waiting if met is not None else (),
                complete=None if met is None else feature.complete(known) or feature.id in pushed,
                pushed=feature.id in pushed,
            )
        )
    for bug in spec.bugs:
        owner = spec.feature(bug.feature)
        tasks.append(
            TaskInfo(
                id=bug.id,
                kind="bug",
                title=bug.summary,
                priority=owner.priority if owner else 9,
                worth=scoring.value.bug_severity.get(bug.severity, 0.0),
                criteria=1,
                met=int(bug.id in known),
                depends_on=(),
                waiting_on=(),
                complete=None if met is None else bug.id in known or bug.id in pushed,
                pushed=bug.id in pushed,
                severity=bug.severity,
            )
        )
    return tasks


def next_worth(
    spec: Spec, scoring: Scoring, met: frozenset[str], picked: str | None = None
) -> float:
    """What the project's next task is worth: the picked one, or the best that can be done now."""
    return max(
        (
            task.worth
            for task in task_list(spec, scoring, met, frozenset())
            if task.id == picked or (picked is None and not task.complete and not task.waiting_on)
        ),
        default=0.0,
    )
