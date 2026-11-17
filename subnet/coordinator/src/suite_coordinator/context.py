"""Spec state and the evaluation context validators pass to the harness."""

from datetime import timedelta
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from suite_coordinator.models import Control, FixedBug, MetCriterion, Submission
from suite_shared.scoring import Scoring


def met_criteria(session: Session, project: str | None = None) -> list[str]:
    query = select(MetCriterion.criterion)
    if project:
        query = query.where(MetCriterion.project == project)
    return sorted(session.scalars(query))


def fixed_bugs(session: Session) -> list[str]:
    return sorted(session.scalars(select(FixedBug.bug)))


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
    session: Session,
    submission: Submission,
    scoring: Scoring,
    round_number: int,
    met: list[str],
    fixed: list[str],
) -> dict[str, Any]:
    """What validators need to evaluate one submission. `met` and `fixed` are the spec state the
    round starts from, the same for every submission in it."""
    return {
        "submission": {
            "id": submission.id,
            "coldkey": submission.coldkey,
            "committed_at": submission.committed_at.isoformat(),
            "round": round_number,
        },
        "met_criteria": met,
        "fixed_bugs": fixed,
        "comparisons": comparisons(session, submission, scoring),
    }
