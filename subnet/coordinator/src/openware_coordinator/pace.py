"""How long the work on a closed round still takes, which says when the next round may open."""

import math
from datetime import datetime, timedelta

from sqlalchemy import select, union
from sqlalchemy.orm import Session

from openware_coordinator.models import Evaluation, Round, Submission, Upload

ROUNDS_COMPARED = 5
"""The newest finished rounds with work in them whose pace is taken."""


def _projects(session: Session, number: int) -> int:
    """How many projects a round has work for: what was uploaded in it and what was carried over."""
    found = union(
        select(Upload.project).where(Upload.round == number),
        select(Submission.project).where(Submission.status == "active"),
    )
    return len(session.execute(found).all())


def _batches(projects: int, at_once: int) -> int:
    return math.ceil(projects / max(1, at_once))


def _seconds_a_batch(session: Session, at_once: int) -> float | None:
    """The longest that one set of projects, tested and merged side by side, took in the newest
    rounds. None before any round had work."""
    evaluated = (
        select(Evaluation.round, Submission.project)
        .join(Submission, Submission.id == Evaluation.submission_id)
        .distinct()
        .subquery()
    )
    rows = session.execute(
        select(Round.number, Round.evaluation_started_at, Round.finalized_at, evaluated.c.project)
        .join(evaluated, evaluated.c.round == Round.number)
        .where(Round.status == "finalized", Round.evaluation_started_at.is_not(None))
        .order_by(Round.number.desc())
    )
    took: dict[int, tuple[float, int]] = {}
    for number, started, finished, _project in rows:
        if number not in took and len(took) == ROUNDS_COMPARED:
            break
        seconds, projects = took.get(number, ((finished - started).total_seconds(), 0))
        took[number] = (seconds, projects + 1)
    return max((s / _batches(projects, at_once) for s, projects in took.values()), default=None)


def seconds_left(session: Session, row: Round, now: datetime, at_once: int) -> float | None:
    """What is left of the work on a closed round, by how long the last ones took. 0 when it has
    none, None when no earlier round says."""
    projects = _projects(session, row.number)
    if projects == 0:
        return 0.0
    each = _seconds_a_batch(session, at_once)
    if each is None:
        return None
    ends = (row.evaluation_started_at or now) + timedelta(
        seconds=each * _batches(projects, at_once)
    )
    return max(0.0, (ends - now).total_seconds())


def next_opens_in(session: Session, now: datetime, at_once: int, open_before: int) -> float | None:
    """In how many seconds the next round opens once the last one has closed: when at most
    `open_before` seconds of its work are left. None when only its end can tell. One round at most
    waits for its tests, so an older one that is not finished comes first."""
    unfinished = session.scalars(
        select(Round).where(Round.status.in_(["closed", "evaluating"])).order_by(Round.number)
    ).all()
    if not unfinished:
        return 0.0
    if len(unfinished) > 1:
        return None
    left = seconds_left(session, unfinished[0], now, at_once)
    return None if left is None else max(0.0, left - open_before)
