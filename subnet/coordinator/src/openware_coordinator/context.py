"""Spec state for the public pages and the evaluation context validators pass to the harness."""

from collections import defaultdict
from datetime import timedelta
from typing import Any

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from openware_coordinator.models import Control, FixedBug, MetCriterion, Submission
from openware_shared.claims import UNTESTED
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
    """Earlier submissions from other coldkeys that score high, or claim to and were never tested.
    Everybody can read those once their round has closed, so a copy of one sent in the next round is
    worth nothing either. The harness applies the exact window."""
    settings = scoring.similarity
    since = submission.committed_at - timedelta(hours=settings.window_hours)
    rows = session.execute(
        select(
            Submission.id,
            Submission.coldkey,
            Submission.score,
            Submission.claim,
            Submission.revealed_at,
            Submission.fingerprints,
        ).where(
            Submission.coldkey != submission.coldkey,
            or_(
                Submission.score >= settings.min_score,
                and_(Submission.status == UNTESTED, Submission.claim >= settings.min_score),
            ),
            Submission.revealed_at <= submission.committed_at,
            Submission.id != submission.id,
            Submission.revealed_at >= since,
        )
    )
    return [
        {
            "id": row.id,
            "coldkey": row.coldkey,
            # One that was never tested is compared by what it claims.
            "score": row.score or row.claim,
            "revealed_at": row.revealed_at.isoformat(),
            "fingerprints": row.fingerprints,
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
