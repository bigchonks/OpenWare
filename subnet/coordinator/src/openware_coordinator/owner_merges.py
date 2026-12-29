"""Owner merges: a change the owner sends straight to main, without a round.

The change keeps to its project's tool directory, applies on main and builds. No validator scores
it and no winner check runs. It earns nothing: there is no submission. The ledger records it as a
control, and the project's met criteria and fixed bugs follow what main's own validation tests say
before and after it.
"""

import logging
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from openware_coordinator.context import listed_items
from openware_coordinator.controls import current_round
from openware_coordinator.ledger_store import append
from openware_coordinator.models import FixedBug, MetCriterion, OwnerMerge
from openware_coordinator.service import Coordinator
from openware_harness.git import GitError, changed_files, run_git
from openware_harness.merge import MergeRefusedError, push_merge
from openware_harness.pipeline import Submission, build_only, main_outcomes
from openware_shared.context import EvaluationContext
from openware_shared.errors import HarnessError
from openware_shared.spec import Spec

log = logging.getLogger("openware_coordinator.owner_merges")

AUTHOR = "Owner <owner@openware.invalid>"
MERGE_LINE = "Owner-merge: "
"""Starts the last line of an owner merge's commit message; the merge's id follows."""
ATTEMPTS = 3
"""How often a merge is checked again because main moved in its project meanwhile."""
RETRY_SECONDS = 600
"""The wait before a merged change's record is tried again after it first failed. Each further
failure doubles it, up to MAX_RETRY_SECONDS: a try can cost a run of main's validation tests."""
MAX_RETRY_SECONDS = 6 * 3600
MESSAGE_KEPT = 4000
CHANGES = ("criteria", "bugs", "reopened_criteria", "reopened_bugs")
"""What a recorded merge lists: the criteria and bugs it met, and those it opened again."""


class RefusedError(Exception):
    """Why an owner merge is not made."""


def queue(coordinator: Coordinator, project: str, base_commit: str, patch: str, reason: str) -> int:
    """Queues an owner merge and returns its id. Raises ValueError for a project main lacks."""
    if project not in coordinator.projects():
        raise ValueError(f"{project} is not a project")
    with coordinator.sessions.begin() as session:
        row = OwnerMerge(
            project=project,
            base_commit=base_commit,
            patch=patch,
            reason=reason,
            created_at=datetime.now(UTC),
        )
        session.add(row)
        session.flush()
        return row.id


def to_json(row: OwnerMerge) -> dict[str, Any]:
    changes: dict[str, list[str]] = {name: [] for name in CHANGES}
    return {
        "id": row.id,
        "project": row.project,
        "status": row.status,
        "reason": row.reason,
        "message": row.message,
        "base_commit": row.base_commit,
        "main_before": row.main_before,
        "commit": row.commit,
        "recorded": row.recorded,
        **changes,
        **row.changes,
        "created_at": row.created_at.isoformat(),
        "finished_at": row.finished_at.isoformat() if row.finished_at else None,
    }


def newest(session: Session, limit: int = 50) -> list[dict[str, Any]]:
    rows = session.scalars(select(OwnerMerge).order_by(OwnerMerge.id.desc()).limit(limit))
    return [to_json(row) for row in rows]


def pushed(repo: Path, since: str) -> dict[int, str]:
    """The owner merges on main after the commit `since`: id -> merge commit."""
    output = run_git(repo, "log", "--format=%H%x00%B%x00", f"{since}..refs/heads/main")
    parts = output.split("\x00")
    found: dict[int, str] = {}
    for commit, message in zip(parts[0::2], parts[1::2], strict=False):
        lines = message.rstrip().splitlines()
        if lines and lines[-1].startswith(MERGE_LINE):
            number = lines[-1].removeprefix(MERGE_LINE)
            if number.isdigit():
                found[int(number)] = commit.strip()
    return found


def _message(row: OwnerMerge) -> str:
    reason = f"\n\n{row.reason.strip()}" if row.reason.strip() else ""
    return f"Owner merge: {row.project}{reason}\n\n{MERGE_LINE}{row.id}"


def _candidate(coordinator: Coordinator, row: OwnerMerge) -> tuple[Path, str]:
    """The change applied on main and built: its clone and the main it was checked on. A check
    that could not run says nothing about the change, so it runs once more."""
    submission = Submission(
        row.patch,
        {"project": row.project, "base_commit": row.base_commit},
        EvaluationContext(f"owner-merge-{row.id}", "", row.created_at),
    )
    for last in (False, True):
        config = coordinator.harness("owner-merge", coordinator.main())
        try:
            found = build_only(config, submission)
        except HarnessError as error:
            if error.code.value.startswith("VALIDATOR_") and not last:
                log.warning("The check of owner merge %s did not run: %s", row.id, error.message)
                continue
            raise RefusedError(f"{error.code.value}: {error.message}") from error
        return found.repo, found.main_commit
    raise AssertionError("unreachable")


def _push(coordinator: Coordinator, row: OwnerMerge) -> str:
    """Checks the change and pushes it to main. Raises RefusedError."""
    repo = coordinator.settings.repo
    for _ in range(ATTEMPTS):
        project = coordinator.projects().get(row.project)
        if project is None:
            raise RefusedError(f"{row.project} is not a project")
        candidate, checked = _candidate(coordinator, row)
        with coordinator.merge_lock:
            main = coordinator.main()
            try:
                if main != checked:
                    moved = changed_files(repo, checked, main)
                    if any(path.startswith(f"{project.tool_dir}/") for path in moved):
                        continue
                    # Another project merged meanwhile. Projects own disjoint paths.
                    run_git(candidate, "fetch", "--quiet", str(repo), "main")
                    run_git(candidate, "rebase", "--quiet", "FETCH_HEAD")
                return push_merge(candidate, repo, main, _message(row), AUTHOR)
            except (MergeRefusedError, GitError) as error:
                run_git(candidate, "rebase", "--abort", check=False)
                raise RefusedError(str(error)) from error
    raise RefusedError(f"main kept changing in {row.project} while the change was checked")


def _passing(coordinator: Coordinator, project: str, commit: str, name: str) -> set[str]:
    """The criteria and bugs of the project that main's own validation tests pass at `commit`."""
    if project not in coordinator.projects(commit) or coordinator.spec(project, commit) is None:
        return set()
    outcomes = main_outcomes(coordinator.harness(name, commit), project)
    return {item for item, outcome in outcomes.items() if outcome == "passed"}


def _list_passing(
    session: Session, project: str, spec: Spec | None, passing: set[str], number: int
) -> dict[str, list[str]]:
    """Lists what passes and was not listed yet as met and fixed. Returns what that is."""
    bug_ids = {bug.id for bug in spec.bugs} if spec else set()
    items = set(spec.items()) if spec else set()
    newly = (passing & items) - listed_items(session)[project]
    criteria, bugs = sorted(newly - bug_ids), sorted(newly & bug_ids)
    session.add_all(
        MetCriterion(criterion=criterion, project=project, round=number) for criterion in criteria
    )
    session.add_all(FixedBug(bug=bug, project=project, round=number) for bug in bugs)
    return {"criteria": criteria, "bugs": bugs}


def count(coordinator: Coordinator, project: str, passing: set[str], reason: str) -> dict[str, Any]:
    """Lists what a native project's tests pass on main as the owner measured it, since the
    sandbox here cannot run them, and says so in the ledger. It opens nothing again. Raises
    ValueError."""
    main = coordinator.main()
    known = coordinator.projects(main).get(project)
    if known is None:
        raise ValueError(f"{project} is not a project")
    if not known.native:
        raise ValueError(f"{project} is tested here, so its owner merges count what it meets")
    spec = coordinator.spec(project, main)
    unknown = passing - set(spec.items() if spec else ())
    if unknown:
        raise ValueError(f"{project} has no {', '.join(sorted(unknown)[:5])}")
    with coordinator.sessions.begin() as session:
        number = current_round(session)
        listed = _list_passing(session, project, spec, passing, number)
        body = {"action": "count", "target": project, "reason": reason, "commit": main, **listed}
        append(session, coordinator.keys, "control", number, body)
    return listed


def record(coordinator: Coordinator, merge_id: int) -> None:
    """Brings the project's met criteria and fixed bugs in line with main after the merge, and
    writes its ledger record, in one transaction. What main's tests pass is met, by the owner
    where nobody met it before, also when an earlier push of the owner's brought it. What they
    passed before the merge and no longer do is open again."""
    with coordinator.sessions() as session:
        row = session.get(OwnerMerge, merge_id)
        assert row is not None and row.commit and row.main_before
        project, commit, parent = row.project, row.commit, row.main_before
        listed = listed_items(session)[project]
    after = _passing(coordinator, project, commit, "owner-merge-after")
    # Only this merge's own doing is opened again: another merge may be listed by now whose work
    # the commit does not have. Without anything to open, one run of the tests is enough.
    lost = listed - after
    if lost:
        lost &= _passing(coordinator, project, parent, "owner-merge-before")
    spec = coordinator.spec(project, commit)
    changes: dict[str, list[str]] = {"reopened_criteria": [], "reopened_bugs": []}
    with coordinator.sessions.begin() as session:
        row = session.get(OwnerMerge, merge_id)
        assert row is not None
        number = current_round(session)
        changes |= _list_passing(session, project, spec, after, number)
        for item in sorted(lost):
            met = session.get(MetCriterion, (item, project))
            fixed = session.get(FixedBug, (item, project))
            if met is not None:
                session.delete(met)
                changes["reopened_criteria"].append(item)
            if fixed is not None:
                session.delete(fixed)
                changes["reopened_bugs"].append(item)
        row.changes, row.recorded, row.message = changes, True, ""
        append(
            session,
            coordinator.keys,
            "control",
            number,
            {
                "action": "owner_merge",
                "target": project,
                "reason": row.reason,
                "owner_merge": row.id,
                "commit": commit,
                "main_before": parent,
                **changes,
            },
        )


class OwnerMergeWorker:
    """Makes the queued owner merges, one at a time, oldest first."""

    def __init__(self, coordinator: Coordinator) -> None:
        self.coordinator = coordinator
        self.stopping = threading.Event()
        self._resumed = False
        self._retry_at: dict[int, float] = {}
        """When a merged change's record is tried again, after it failed."""
        self._failed: dict[int, int] = {}
        """How often each merged change's record failed."""

    def _resume(self) -> None:
        """A merge that was running when the coordinator stopped is queued again."""
        with self.coordinator.sessions.begin() as session:
            for row in session.scalars(select(OwnerMerge).where(OwnerMerge.status == "running")):
                row.status = "queued"
        self._resumed = True

    def step(self) -> bool:
        """Makes the oldest queued merge, then writes the record of every merge that lacks one.
        Returns True when it did either."""
        if not self._resumed:
            self._resume()
        made = self._merge_next()
        return self._record_merged() or made

    def _merge_next(self) -> bool:
        coordinator = self.coordinator
        with coordinator.sessions.begin() as session:
            row = session.scalars(
                select(OwnerMerge).where(OwnerMerge.status == "queued").order_by(OwnerMerge.id)
            ).first()
            if row is None:
                return False
            row.status = "running"
            row.main_before = row.main_before or coordinator.main()
            session.flush()
            session.expunge(row)
        assert row.main_before is not None
        repo = coordinator.settings.repo
        # A merge is on main before the database records it, so one an earlier run pushed is
        # found there instead of being made again.
        commit, problem = pushed(repo, row.main_before).get(row.id), ""
        if commit is None:
            try:
                commit = _push(coordinator, row)
            except RefusedError as error:
                problem = str(error)
            except Exception as error:
                # Refused too, so that one merge that cannot be made never holds up the next.
                log.exception("Owner merge %s could not be made", row.id)
                problem = f"The merge could not be made: {type(error).__name__}: {error}"
        with coordinator.sessions.begin() as session:
            stored = session.get(OwnerMerge, row.id)
            assert stored is not None
            stored.finished_at = datetime.now(UTC)
            if commit is None:
                stored.status, stored.message = "refused", problem[-MESSAGE_KEPT:]
                log.warning("Owner merge %s of %s refused: %s", row.id, row.project, problem)
            else:
                stored.status, stored.commit = "merged", commit
                stored.main_before = run_git(repo, "rev-parse", f"{commit}^").strip()
                log.info("Owner merge %s of %s is on main as %s", row.id, row.project, commit[:9])
        return True

    def _record_merged(self) -> bool:
        with self.coordinator.sessions() as session:
            waiting = session.scalars(
                select(OwnerMerge.id)
                .where(OwnerMerge.status == "merged", OwnerMerge.recorded.is_(False))
                .order_by(OwnerMerge.id)
            ).all()
        recorded = False
        for merge_id in waiting:
            if time.monotonic() < self._retry_at.get(merge_id, 0.0):
                continue
            try:
                record(self.coordinator, merge_id)
            except Exception as error:
                # The merge stands; only what the spec and the ledger say of it waits.
                failed = self._failed.get(merge_id, 0)
                wait = min(MAX_RETRY_SECONDS, RETRY_SECONDS * 2 ** min(failed, 10))
                self._retry_at[merge_id], self._failed[merge_id] = (
                    time.monotonic() + wait,
                    failed + 1,
                )
                problem = f"Its record failed and is tried again: {type(error).__name__}: {error}"
                with self.coordinator.sessions.begin() as session:
                    row = session.get(OwnerMerge, merge_id)
                    assert row is not None
                    row.message = problem[-MESSAGE_KEPT:]
                log.exception("The record of owner merge %s failed; retrying later", merge_id)
                continue
            self._retry_at.pop(merge_id, None)
            self._failed.pop(merge_id, None)
            recorded = True
        return recorded

    def run(self, poll_seconds: float = 5.0) -> None:
        while not self.stopping.is_set():
            try:
                while self.step() and not self.stopping.is_set():
                    pass
            except Exception:
                log.exception("Owner merge step failed; retrying")
            self.stopping.wait(poll_seconds)
