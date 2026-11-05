"""Spec state and the evaluation context validators pass to the harness."""

from datetime import timedelta
from typing import Any

from sqlalchemy import select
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
    rows = session.scalars(
        select(Submission).where(
            Submission.coldkey != submission.coldkey,
            Submission.score >= settings.min_score,
            Submission.revealed_at <= submission.committed_at,
            Submission.id != submission.id,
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
        if row.fingerprints and (row.revealed_at >= since or row.status == "active")
    ]


def evaluation_context(
    session: Session, submission: Submission, scoring: Scoring, round_number: int
) -> dict[str, Any]:
    return {
        "submission": {
            "id": submission.id,
            "coldkey": submission.coldkey,
            "committed_at": submission.committed_at.isoformat(),
            "round": round_number,
        },
        "met_criteria": met_criteria(session),
        "fixed_bugs": fixed_bugs(session),
        "comparisons": comparisons(session, submission, scoring),
    }
