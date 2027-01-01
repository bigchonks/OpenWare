"""Owner emergency controls, and the bans the anti-cheat makes by itself. Each action is published to
the ledger with its reason; none blocks merges."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from openware_coordinator.ledger_store import append, records
from openware_coordinator.models import Control, FixedBug, MetCriterion, Round, Submission
from openware_coordinator.repo import revert
from openware_coordinator.service import Coordinator
from openware_shared.anticheat import evidence, is_cheating, tallies

KINDS = {"pause": "project_paused", "ban": "coldkey_banned"}


def current_round(session: Session) -> int:
    latest = session.scalars(select(Round.number).order_by(Round.number.desc()).limit(1)).first()
    return latest or 0


def set_control(coordinator: Coordinator, action: str, target: str, on: bool, reason: str) -> None:
    """`pause` a project or `ban` a coldkey; `on=False` lifts it.

    Only a project on main can be paused: a pause of any other name would be published in the
    ledger and listed as paused without stopping anything. Lifting takes any target, so a pause
    of a project that has since left main can still be lifted."""
    kind = KINDS[action]
    if action == "pause" and on and target not in coordinator.projects():
        raise ValueError(f"{target} is not a project")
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


BLACKLISTED = "Anti-cheat: its submissions keep scoring less than they claim"


def blacklist_cheaters(session: Session, coordinator: Coordinator, number: int) -> list[str]:
    """Blacklists every coldkey whose claims reached the anti-cheat's limit, in the caller's
    transaction, and records the claims it follows from. Gives the coldkeys."""
    settings = coordinator.scoring().claims
    known = tallies(records(session, limit=10**9), settings)
    kind, found = KINDS["ban"], []
    for coldkey, tally in sorted(known.items()):
        if not is_cheating(tally, settings) or session.get(Control, (kind, coldkey)) is not None:
            continue
        session.add(
            Control(kind=kind, target=coldkey, reason=BLACKLISTED, created_at=datetime.now(UTC))
        )
        body = {"action": "ban", "target": coldkey, "reason": BLACKLISTED, "by": "anti-cheat"}
        shown = {"points": round(tally.points, 4), "claims": evidence(tally)}
        append(session, coordinator.keys, "control", number, body | shown)
        found.append(coldkey)
    return found


def revert_merge(coordinator: Coordinator, submission_id: str, reason: str) -> str:
    """Reverts a merged submission on main and reopens the criteria and bugs it closed."""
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
        unfixed = session.scalars(
            select(FixedBug).where(FixedBug.submission_id == submission_id)
        ).all()
        for row in [*reopened, *unfixed]:
            session.delete(row)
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
                "reopened_bugs": sorted(r.bug for r in unfixed),
            },
        )
    return commit
