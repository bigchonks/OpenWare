"""The round state machine: open on the staging head, close, evaluate one by one, merge, repeat.

Heavy work goes through `Operations`, so the machine runs with fakes in tests.
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from suite_devsim.gitrepo import MinerRef
from suite_devsim.store import Store
from suite_harness.local.score import RankEntry, rank

log = logging.getLogger("suite_devsim.rounds")

MAX_ATTEMPTS = 2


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


class Operations(Protocol):
    def staging_head(self) -> str: ...

    def tree_of(self, commit: str) -> str: ...

    def prepare(self, commit: str) -> object: ...

    def owner_update(self) -> None: ...

    def freeze(self, number: int) -> list[MinerRef]: ...

    def evaluate(self, submission: dict[str, Any]) -> Outcome: ...

    def merge(self, number: int, project: str, ranked: list[dict[str, Any]]) -> int | None: ...

    def after_round(self, number: int, merged: bool) -> None: ...


def utcnow() -> datetime:
    return datetime.now(UTC)


def stamp(moment: datetime) -> str:
    return moment.isoformat(timespec="seconds")


class RoundMachine:
    def __init__(
        self,
        store: Store,
        ops: Operations,
        projects: tuple[str, ...],
        minutes: Callable[[], float],
        clock: Callable[[], datetime] = utcnow,
    ) -> None:
        self.store = store
        self.ops = ops
        self.projects = projects
        self.minutes = minutes
        self.clock = clock
        self.update_pending = False

    def step(self) -> bool:
        """Advances one step. Returns False when there was nothing to do yet."""
        current = self.store.current_round()
        if current is None or current["status"] == "done":
            self._open(current)
            return True
        if current["status"] == "open":
            return self._close_if_due(current)
        return self._evaluate_or_finish(current)

    def close_now(self) -> bool:
        current = self.store.current_round()
        if current is None or current["status"] != "open":
            return False
        self.store.set_round(current["number"], "open", closes_at=stamp(self.clock()))
        return True

    def _open(self, previous: dict[str, Any] | None) -> None:
        if self.update_pending:
            self.ops.owner_update()
            self.update_pending = False
        base = self.ops.staging_head()
        self.ops.prepare(base)
        opens = self.clock()
        number = (previous["number"] if previous else 0) + 1
        closes = opens + timedelta(minutes=self.minutes())
        self.store.open_round(number, base, stamp(opens), stamp(closes))
        log.info("Round %s opened on %s, closing at %s", number, base[:9], stamp(closes))

    def _close_if_due(self, current: dict[str, Any]) -> bool:
        if datetime.fromisoformat(current["closes_at"]) > self.clock():
            return False
        number = current["number"]
        recorded = 0
        for ref in self.ops.freeze(number):
            if ref.commit == current["base_commit"] or ref.project not in self.projects:
                continue
            pushed = (
                self.store.push_time(ref.miner, ref.project, ref.commit) or current["closes_at"]
            )
            tree = self.ops.tree_of(ref.commit)
            self.store.add_submission(number, ref.miner, ref.project, ref.commit, tree, pushed)
            recorded += 1
        if recorded:
            self.store.set_round(number, "evaluating")
        else:
            self.store.set_round(number, "done")
            self.ops.after_round(number, merged=False)
        log.info("Round %s closed with %s submissions", number, recorded)
        return True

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
        if outcome.status == "error" and attempts < MAX_ATTEMPTS:
            self.store.update_submission(submission["id"], status="queued")
            return
        self.store.update_submission(
            submission["id"],
            status=outcome.status, code=outcome.code, value=outcome.value, score=outcome.score,
            changed_lines=outcome.changed_lines, report_path=outcome.report_path,
            work_path=outcome.work_path, rebased_onto=outcome.rebased_onto,
        )  # fmt: skip

    def _evaluate_or_finish(self, current: dict[str, Any]) -> bool:
        number = current["number"]
        queued = self.store.next_queued(number)
        if queued is not None:
            self._evaluate(queued)
            return True
        merged = False
        for project in self.projects:
            ranked = self.ranked(number, project)
            if ranked and self.ops.merge(number, project, ranked) is not None:
                merged = True
        self.store.set_round(number, "done")
        self.ops.after_round(number, merged)
        return True

    def ranked(self, number: int, project: str) -> list[dict[str, Any]]:
        """Scored submissions with value above 0, best first; their rank is stored."""
        rows = {
            str(row["id"]): row
            for row in self.store.submissions(number)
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
