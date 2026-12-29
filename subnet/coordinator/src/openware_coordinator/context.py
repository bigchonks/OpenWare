"""Spec state for the public pages and the evaluation context validators pass to the harness."""

from collections import defaultdict
from datetime import timedelta
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from openware_coordinator.models import Control, FixedBug, MetCriterion, Submission
from openware_shared.scoring import Scoring


def listed_items(session: Session) -> dict[str, set[str]]:
    """Each project's criteria that are listed as met and its bugs that are listed as fixed."""
    found: dict[str, set[str]] = defaultdict(set)
    for project, item in [
        *session.execute(select(MetCriterion.project, MetCriterion.criterion)),
        *session.execute(select(FixedBug.project, FixedBug.bug)),
    ]:
        found[project].add(item)
    return found


def controls(session: Session, kind: str) -> set[str]:
    return set(session.scalars(select(Control.target).where(Control.kind == kind)))


def comparisons(session: Session, submission: Submission, scoring: Scoring) -> list[dict[str, Any]]:
    """Earlier high-scoring submissions from other coldkeys; the harness applies the exact window."""
    settings = scoring.similarity
    since = submission.committed_at - timedelta(hours=settings.window_hours)
    rows = session.execute(
        select(
            Submission.id,
            Submission.coldkey,
            Submission.score,
            Submission.revealed_at,
            Submission.fingerprints,
            Submission.status,
        ).where(
            Submission.coldkey != submission.coldkey,
            Submission.score >= settings.min_score,
            Submission.revealed_at <= submission.committed_at,
            Submission.id != submission.id,
            or_(Submission.revealed_at >= since, Submission.status == "active"),
        )
    )
    return [
        {
            "id": row.id,
            "coldkey": row.coldkey,
            "score": row.score,
            "revealed_at": row.revealed_at.isoformat(),
            "fingerprints": row.fingerprints,
            "carry_over": row.status == "active",
        }
        for row in rows
        if row.fingerprints
    ]


def evaluation_context(
    session: Session, submission: Submission, scoring: Scoring, round_number: int
) -> dict[str, Any]:
    """What validators need to evaluate one submission beyond the repository: who sent it and
    the earlier submissions to compare it with. What main already meets is read from main itself,
    by its validation tests."""
    return {
        "submission": {
            "id": submission.id,
            "coldkey": submission.coldkey,
            "committed_at": submission.committed_at.isoformat(),
            "round": round_number,
        },
        "comparisons": comparisons(session, submission, scoring),
    }
