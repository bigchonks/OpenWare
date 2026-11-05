"""Owner emergency controls. Each action is published to the ledger with its reason; none blocks merges."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from suite_coordinator.ledger_store import append
from suite_coordinator.models import Control, Issue, MetCriterion, Round, Submission
from suite_coordinator.repo import revert
from suite_coordinator.service import Coordinator

KINDS = {"pause": "project_paused", "disable_tool": "tool_disabled", "ban": "coldkey_banned"}


def current_round(session: Session) -> int:
    latest = session.scalars(select(Round.number).order_by(Round.number.desc()).limit(1)).first()
    return latest or 0


def set_control(coordinator: Coordinator, action: str, target: str, on: bool, reason: str) -> None:
    """`pause` a project, `disable_tool` a tool, or `ban` a coldkey; `on=False` lifts it."""
    kind = KINDS[action]
    with coordinator.sessions.begin() as session:
        existing = session.get(Control, (kind, target))
        if on and existing is None:
            session.add(
                Control(kind=kind, target=target, reason=reason, created_at=datetime.now(UTC))
            )
        elif not on and existing is not None:
            session.delete(existing)
        append(
            session,
            coordinator.keys,
            "control",
            current_round(session),
            {"action": action if on else f"un{action}", "target": target, "reason": reason},
        )


def revert_merge(coordinator: Coordinator, submission_id: str, reason: str) -> str:
    """Reverts a merged submission on main and reopens the criteria and issues it closed."""
    with coordinator.sessions() as session:
        submission = session.get(Submission, submission_id)
        if submission is None or submission.status != "merged" or not submission.merged_commit:
            raise ValueError(f"{submission_id} is not a merged submission")
        merged_commit = submission.merged_commit
    with coordinator.merge_lock:
        commit = revert(
            coordinator.settings.repo,
            merged_commit,
            coordinator.settings.work / "revert",
            f"Revert {submission_id}\n\nReason: {reason}",
        )
    with coordinator.sessions.begin() as session:
        submission = session.get(Submission, submission_id)
        assert submission is not None
        submission.status = "reverted"
        reopened = session.scalars(
            select(MetCriterion).where(MetCriterion.submission_id == submission_id)
        ).all()
        for row in reopened:
            session.delete(row)
        for issue in session.scalars(select(Issue).where(Issue.closed_by == submission_id)):
            issue.status, issue.closed_by = "triaged", None
        append(
            session,
            coordinator.keys,
            "control",
            current_round(session),
            {
                "action": "revert",
                "target": submission_id,
                "reason": reason,
                "commit": commit,
                "reverted_commit": merged_commit,
                "reopened_criteria": sorted(r.criterion for r in reopened),
            },
        )
    return commit
