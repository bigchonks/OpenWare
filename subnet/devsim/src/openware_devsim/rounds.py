"""The round state machine. Each project has its own rounds: one opens on the staging head as soon
as the project's results there are ready, closes on its clock, then has its submissions evaluated one
by one and its best merged, while other projects' rounds go on.

`tick` does the light steps, opening and closing rounds, and `work` the heavy ones, evaluating,
merging and preparing bases, so that a round never waits behind another project's heavy work. Heavy
work goes through `Operations`, so the machine runs with fakes in tests.
"""

import logging
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from openware_devsim.gitrepo import MinerRef
from openware_devsim.store import Entry, Store
from openware_harness.local.score import RankEntry, rank
from openware_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("openware_devsim.rounds")

MAX_ATTEMPTS = 2
RETRIES = 2
"""How often a base is prepared again after a failure that is no fault of the commit."""
RETRY_MINUTES = 5


@dataclass(frozen=True, slots=True)
class Outcome:
    """A finished evaluation. `status` is scored, failed or error."""

    status: str
    code: str | None
    value: float
    score: float
    changed_lines: int
    report_path: str | None
    work_path: str | None = None
    rebased_onto: str | None = None


class CheckDidNotRunError(Exception):
    """A submission's check on the staging head could not run, twice or while the sim stops."""


class Operations(Protocol):
    def projects(self, commit: str | None = None) -> tuple[str, ...]:
        """The sim's projects at a staging commit, by default the staging head."""
        ...

    def staging_head(self) -> str: ...

    def tree_of(self, commit: str) -> str: ...

    def base_ready(self, commit: str, project: str) -> bool:
        """Whether the project's results on `commit` are there, reusing earlier ones when the
        change since leaves them as they were. Light work only."""
        ...

    def prepare(self, commit: str, project: str) -> object: ...

    def owner_update(self) -> None: ...

    def freeze(self, round_id: int, project: str) -> list[MinerRef]: ...

    def evaluate(self, submission: dict[str, Any]) -> Outcome: ...

    def merge(self, round_id: int, project: str, ranked: list[dict[str, Any]]) -> int | None:
        """Merges the project's best submission that still passes and returns its id, or None when
        none merged. Raises CheckDidNotRunError when a check on a staging head that moved could
        not run, which stops the project's merging for the round."""
        ...

    def after_round(self, round_id: int, merged: bool) -> None: ...


def utcnow() -> datetime:
    return datetime.now(UTC)


def stamp(moment: datetime) -> str:
    return moment.isoformat(timespec="seconds")


class RoundMachine:
    def __init__(
        self,
        store: Store,
        ops: Operations,
        minutes: Callable[[], float],
        clock: Callable[[], datetime] = utcnow,
        stopping: Callable[[], bool] = lambda: False,
    ) -> None:
        self.store = store
        self.ops = ops
        self.minutes = minutes
        self.clock = clock
        self.stopping = stopping
        """Whether the sim is being stopped. Stopping ends the commands of the work in progress, so
        what that work reports is not a result: it is left to run again at the next start."""
        self.update_pending = False
        self.problems: dict[str, str] = {}
        """Why a project's next round cannot open, by project."""
        self.merge_problems: dict[str, str] = {}
        """Why a project's latest round merged nothing though a submission was ready: a check on
        a staging head that moved could not run. Kept until a later round of the project comes to
        its merge."""
        self._blocked: dict[str, str] = {}
        """The staging commit each project's base failed on; it is not prepared again."""
        self._retries: dict[str, tuple[str, int, datetime]] = {}
        """For a project whose base could not be prepared through no fault of the commit: the
        commit, how often it failed so, and when it is prepared again."""
        self._merge_failures: dict[int, int] = {}
        """How often each round's merge ended in an error that is not a check's own outcome."""
        self._lock = threading.Lock()

    # The light steps

    def tick(self) -> bool:
        """Closes the rounds that are due and opens the next round of every project whose base is
        ready. Returns False when there was nothing to do."""
        with self._lock:
            busy = False
            projects = self.ops.projects()
            for row in self.store.unfinished_rounds():
                if row["status"] != "open":
                    continue
                if row["project"] is None:
                    # A round every project shared, from before each had its own: it closes at
                    # once, and no project's own round opens until it is finished.
                    self.store.set_round(row["id"], "open", closes_at=stamp(self.clock()))
                    busy = self._close_if_due(self.store.round(row["id"]) or row) or busy
                elif row["project"] not in projects:
                    self.store.set_round(row["id"], "done")
                    busy = True
            if any(row["project"] is None for row in self.store.unfinished_rounds()):
                return busy
            for project in projects:
                current = self.store.current_round(project)
                if current is not None and current["status"] == "open":
                    busy = self._close_if_due(current) or busy
                elif current is None or current["status"] == "done":
                    busy = self._open_if_ready(project) or busy
            return busy

    def close_now(self, project: str | None = None) -> list[str]:
        """Brings the close of the open rounds forward to now: one project's, or every project's.
        Returns the projects whose round was open."""
        with self._lock:
            closed = []
            for name in (project,) if project else self.ops.projects():
                current = self.store.current_round(name)
                if current is not None and current["status"] == "open":
                    self.store.set_round(current["id"], "open", closes_at=stamp(self.clock()))
                    closed.append(name)
            return closed

    def _open_if_ready(self, project: str) -> bool:
        base = self.ops.staging_head()
        if self._blocked.get(project) == base:
            return False
        try:
            ready = self.ops.base_ready(base, project)
        except (HarnessError, OSError, ValueError) as error:
            problem = f"{project}: its base on {base[:9]} cannot be read: {error}"[:2000]
            if self.problems.get(project) != problem:
                log.warning(problem)
            self.problems[project] = problem
            return False
        if not ready:
            return False
        opens = self.clock()
        closes = opens + timedelta(minutes=self.minutes())
        opened = self.store.round(self.store.open_round(project, base, stamp(opens), stamp(closes)))
        self.problems.pop(project, None)
        log.info(
            "Round %s of %s opened on %s, closing at %s",
            opened["number"] if opened else "?", project, base[:9], stamp(closes),
        )  # fmt: skip
        return True

    def _close_if_due(self, current: dict[str, Any]) -> bool:
        if datetime.fromisoformat(current["closes_at"]) > self.clock():
            return False
        round_id, project = current["id"], current["project"]
        projects = self.ops.projects()
        entries = []
        for ref in self.ops.freeze(round_id, project):
            if ref.commit == current["base_commit"] or ref.project not in projects:
                continue
            pushed = (
                self.store.push_time(ref.miner, ref.project, ref.commit) or current["closes_at"]
            )
            tree = self.ops.tree_of(ref.commit)
            entries.append(Entry(ref.miner, ref.project, ref.commit, tree, pushed))
        # Everything git has to say is read before the round's rows change, in one transaction:
        # a close that fails or is killed part-way is closed again from the same frozen refs.
        recorded = self.store.close_round(round_id, entries)
        if not recorded:
            self.ops.after_round(round_id, merged=False)
        log.info(
            "Round %s of %s closed with %s submissions",
            current["number"],
            project or "every project",
            recorded,
        )
        return True

    # The heavy steps

    def work(self) -> bool:
        """Does one piece of heavy work: an owner update, one evaluation, one round's merge or one
        project's base. Returns False when there was nothing to do."""
        if self.update_pending:
            self.update_pending = False
            self.ops.owner_update()
            return True
        evaluating = [r for r in self.store.unfinished_rounds() if r["status"] == "evaluating"]
        for row in evaluating:
            queued = self.store.next_queued(row["id"])
            if queued is not None:
                self._evaluate(queued)
                return True
        for row in evaluating:
            self._finish(row)
            return True
        return self._prepare_next()

    def _prepare_next(self) -> bool:
        base = self.ops.staging_head()
        for project in self.ops.projects(base):
            current = self.store.current_round(project)
            if current is not None and current["status"] == "evaluating":
                continue
            # An open round whose base is still the head has its results. One that a direct
            # merge or an owner update left behind gets the head's, which its evaluation needs.
            if (
                current is not None
                and current["status"] == "open"
                and current["base_commit"] == base
            ):
                continue
            if self._blocked.get(project) == base or self._waits(project, base):
                continue
            if self.ops.base_ready(base, project):
                continue
            try:
                self.ops.prepare(base, project)
            except HarnessError as error:
                if self.stopping():
                    return True
                if error.code == ErrorCode.VALIDATOR_BASE_BROKEN or not self._retry(project, base):
                    self._blocked[project] = base
                    self.problems[project] = (
                        f"{project}: its next round cannot open, because staging {base[:9]} does "
                        f"not pass its base checks: {error.message[-1500:]}"
                    )
                else:
                    self.problems[project] = (
                        f"{project}: its base on staging {base[:9]} could not be prepared and is "
                        f"tried again in {RETRY_MINUTES} minutes: {error.message[-1500:]}"
                    )
                log.warning(self.problems[project])
            else:
                self.problems.pop(project, None)
            return True
        return False

    def _waits(self, project: str, base: str) -> bool:
        """Whether the project's base on `base` failed through no fault of the commit and its next
        try is still to come."""
        commit, _, again = self._retries.get(project, ("", 0, self.clock()))
        return commit == base and self.clock() < again

    def _retry(self, project: str, base: str) -> bool:
        """Notes that the base could not be prepared through no fault of the commit, such as a
        full disk or a command killed from outside. False once it failed so RETRIES times after
        the first: a fault that stays is not tried without end, as each try takes the worker."""
        commit, failed, _ = self._retries.get(project, (base, 0, self.clock()))
        failed = failed + 1 if commit == base else 1
        self._retries[project] = (base, failed, self.clock() + timedelta(minutes=RETRY_MINUTES))
        return failed <= RETRIES

    def _finish(self, row: dict[str, Any]) -> None:
        """Merges the round's best submission of each project and ends the round. A merge that
        ends in an error of the machine's own is tried MAX_ATTEMPTS times, the worker's pause
        between them; then the round ends without it, so one round's fault never keeps every
        other round from its merge. An error raised while the sim stops is not counted."""
        round_id = row["id"]
        projects = [row["project"]] if row["project"] else self.ops.projects()
        merged = False
        for project in projects:
            ranked = self.ranked(round_id, project)
            self.merge_problems.pop(project, None)
            try:
                if ranked and self.ops.merge(round_id, project, ranked) is not None:
                    merged = True
            except CheckDidNotRunError as error:
                self.merge_problems[project] = (
                    f"{project}: round {row['number']} merged nothing: {error}"
                )
                log.warning(self.merge_problems[project])
            except Exception as error:
                if self.stopping():
                    return
                failed = self._merge_failures.get(round_id, 0) + 1
                self._merge_failures[round_id] = failed
                if failed < MAX_ATTEMPTS:
                    raise
                self.merge_problems[project] = (
                    f"{project}: round {row['number']} merged nothing: its merge failed "
                    f"{failed} times, last with {type(error).__name__}: {error}"
                )[:2000]
                log.exception(self.merge_problems[project])
        if self.stopping():
            return
        self._merge_failures.pop(round_id, None)
        with self._lock:
            self.store.set_round(round_id, "done")
        self.ops.after_round(round_id, merged)

    def _evaluate(self, submission: dict[str, Any]) -> None:
        twin = self.store.evaluated_twin(
            submission["round"], submission["tree"], submission["project"]
        )
        if twin is not None:
            fields = (
                "status",
                "code",
                "value",
                "score",
                "changed_lines",
                "report_path",
                "work_path",
                "rebased_onto",
            )
            self.store.update_submission(submission["id"], **{name: twin[name] for name in fields})
            return
        attempts = submission["attempts"] + 1
        self.store.update_submission(submission["id"], status="running", attempts=attempts)
        try:
            outcome = self.ops.evaluate(submission)
        except Exception:
            log.exception("Evaluating submission %s failed", submission["id"])
            outcome = Outcome("error", "VALIDATOR_INTERNAL", 0.0, 0.0, 0, None)
        if self.stopping():
            self.store.update_submission(
                submission["id"], status="queued", attempts=submission["attempts"]
            )
            return
        if outcome.status == "error" and attempts < MAX_ATTEMPTS:
            self.store.update_submission(submission["id"], status="queued")
            return
        self.store.update_submission(
            submission["id"],
            status=outcome.status, code=outcome.code, value=outcome.value, score=outcome.score,
            changed_lines=outcome.changed_lines, report_path=outcome.report_path,
            work_path=outcome.work_path, rebased_onto=outcome.rebased_onto,
        )  # fmt: skip

    def ranked(self, round_id: int, project: str) -> list[dict[str, Any]]:
        """Scored submissions with value above 0, best first; their rank is stored."""
        rows = {
            str(row["id"]): row
            for row in self.store.submissions(round_id)
            if row["project"] == project and row["status"] == "scored" and row["value"] > 0
        }
        entries = [
            RankEntry(key, row["value"], row["changed_lines"], row["pushed_at"], row["miner"])
            for key, row in rows.items()
        ]
        ordered = [rows[entry.key] for entry in rank(entries)]
        for position, row in enumerate(ordered, 1):
            self.store.update_submission(row["id"], rank=position)
        return ordered
