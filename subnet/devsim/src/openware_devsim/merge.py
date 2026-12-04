"""One winner per project merges into staging, through the harness's push_merge."""

import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.evaluate import WINNER_RUN
from openware_devsim.rounds import CheckDidNotRunError, Outcome
from openware_devsim.store import Store
from openware_harness.git import GitError, run_git
from openware_harness.local.winner import Verdict, kept_run, load_run, save_run
from openware_harness.merge import MergeRefusedError, push_merge
from openware_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("openware_devsim.merge")


def merge_message(project: str, row: dict[str, Any]) -> str:
    """Names the round by its number in the project; a shared round's by its own."""
    return f"Round {row['round_number']}: {project} from {row['miner']} (value {row['value']:.2f})"


def shortened(message: str, limit: int = 2000) -> str:
    """`message` cut to `limit` characters by leaving out its middle: a verdict's message opens
    with what happened and ends with the last lines of a log."""
    if len(message) <= limit:
        return message
    gap = "\n...\n"
    opening = limit // 4
    return f"{message[:opening]}{gap}{message[opening + len(gap) - limit :]}"


def failed_on(row: dict[str, Any]) -> str | None:
    """The staging head on which the submission's stored winner check failed, or None when it
    has no failed check or its report cannot be read."""
    if row["winner_status"] != "failed" or not row["winner_report"]:
        return None
    try:
        report = json.loads(Path(row["winner_report"]).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(report, dict) or report.get("status") != "failed":
        return None
    head = report.get("staging")
    return head if isinstance(head, str) else None


def onto(candidate: Path, old: str, head: str) -> bool:
    """Moves the candidate's commit from `old` onto staging's `head`. False on a conflict."""
    try:
        run_git(candidate, "fetch", "--quiet", "origin", "staging")
        run_git(candidate, "rebase", "--quiet", "--onto", head, old)
    except GitError:
        run_git(candidate, "rebase", "--abort", check=False)
        return False
    return True


@dataclass(frozen=True, slots=True)
class Merger:
    repo: Path
    cache: Path
    recheck: Callable[[dict[str, Any], str], Outcome]
    unaffected: Callable[[str, str, str], bool]
    """Whether the change between two commits leaves a project's check results as they were."""
    winner: Callable[[dict[str, Any], str, str], tuple[Verdict, str]]
    """The owner's winner check of a submission whose work folder builds on a staging head."""
    stopping: Callable[[], bool] = lambda: False
    """Whether the sim is being stopped, which ends a check in progress: its outcome is no result."""

    def _checked(self, row: dict[str, Any], project: str, head: str) -> str | None:
        """The work folder of a check of the submission that still holds on `head`, or None when
        it no longer passes there. A submission checked on an earlier staging is checked again,
        unless staging moved only in other projects' files; then its commit is moved onto the new
        head as it is. Raises CheckDidNotRunError when the check could not run."""
        work, checked = row["work_path"], row["rebased_onto"]
        if work is not None and checked == head:
            return str(work)
        moved = work is not None and checked and self.unaffected(checked, head, project)
        if moved and onto(Path(work) / "candidate", checked, head):
            return str(work)
        outcome = self._rechecked(row, head)
        if outcome.status != "scored" or outcome.value <= 0 or outcome.work_path is None:
            log.info("Submission %s no longer passes on %s", row["id"], head[:9])
            return None
        return outcome.work_path

    def _rechecked(self, row: dict[str, Any], head: str) -> Outcome:
        """The submission's check on `head`. One that could not run says nothing about the
        submission, so it runs once more, unless the sim is being stopped. Nor does one that ran
        out of time: the submission passed this check within the time before, so it is the
        machine that was slow."""
        reason = ""
        for attempt in range(2):
            if attempt and self.stopping():
                break
            try:
                outcome = self.recheck(row, head)
            except HarnessError as error:
                reason = error.message
                continue
            if outcome.status != "error" and outcome.code != ErrorCode.MINER_TIMEOUT.value:
                return outcome
            reason = outcome.code or "error"
        raise CheckDidNotRunError(
            f"the check of submission {row['id']} on staging {head[:9]} did not run: "
            f"{reason[-1500:]}"
        )

    def _keep_run(self, work: str, project: str, after: str) -> None:
        """Keeps the winner's own interface run as staging's on `after`, the commit the winner
        became, so the next winner check on it starts from that run. The merge is done by now,
        and a run that cannot be kept only has staging's made again, so that fails nothing."""
        run = load_run(Path(work) / WINNER_RUN)
        if run is None:
            return
        try:
            save_run(kept_run(self.cache, after, project), run)
        except OSError as error:
            log.warning("The winner's run was not kept for staging %s: %s", after[:9], error)

    def _judged(self, store: Store, row: dict[str, Any], work: str, head: str) -> Verdict | None:
        """The submission's winner check on `head`, recorded on the submission. None when the
        sim is stopping, which leaves nothing to record."""
        verdict, report = self.winner(row, work, head)
        if self.stopping():
            return None
        # The stored score has lost the penalty of an earlier check, which this one replaces.
        unpenalised = row["score"] + (row["penalty"] or 0)
        store.update_submission(
            row["id"], winner_status=verdict.status, winner_severity=verdict.severity,
            penalty=verdict.penalty, winner_report=report,
            score=round(unpenalised - verdict.penalty, 4),
        )  # fmt: skip
        if verdict.status == "error":
            log.warning(
                "The winner check of submission %s did not run: %s",
                row["id"],
                shortened(verdict.message),
            )
        elif verdict.status == "failed":
            log.info(
                "Submission %s failed the winner check (%s): %s", row["id"], verdict.severity,
                "; ".join(f"{i.kind}: {i.detail[:200]}" for i in verdict.issues[:3]),
            )  # fmt: skip
        return verdict

    def merge(
        self, store: Store, round_id: int, project: str, ranked: list[dict[str, Any]]
    ) -> int | None:
        """Merges the best submission that still passes on the current staging head and passes the
        owner's winner check; a failure passes the turn to the next-ranked submission. A winner
        that fails the winner check loses the penalty of its worst issue from its score. A check
        that cannot run, the one on a staging head that moved or the winner check, stops the
        round's merging, as it would stop every other's too: the winner check's is recorded on
        the submission, and the other raises CheckDidNotRunError unless the sim is stopping.

        A round's merge runs again after a stop or an error, so it takes up what the earlier run
        recorded: a project that merged then is merged, and a winner check that failed on this
        staging head stands, without a second run or a second penalty."""
        done = next((m for m in store.merges(round_id) if m["project"] == project), None)
        if done is not None:
            return int(done["submission_id"])
        for row in ranked:
            head = gitrepo.head(self.repo, "staging")
            if failed_on(row) == head:
                continue
            try:
                work = self._checked(row, project, head)
            except CheckDidNotRunError:
                if self.stopping():
                    return None
                raise
            if self.stopping():
                return None
            if work is None:
                continue
            verdict = self._judged(store, row, work, head)
            if verdict is None or verdict.status == "error":
                return None
            if verdict.status == "failed":
                continue
            author = gitrepo.author(self.repo, row["commit_sha"])
            try:
                after = push_merge(
                    Path(work) / "candidate",
                    self.repo,
                    head,
                    merge_message(project, row),
                    author,
                    branch="staging",
                )
            except (MergeRefusedError, GitError) as error:
                log.warning("Submission %s did not merge: %s", row["id"], error)
                continue
            store.add_merge(round_id, project, row["id"], head, after)
            self._keep_run(work, project, after)
            log.info(
                "Round %s: merged submission %s of %s into staging as %s",
                row["round_number"], row["id"], project, after[:9],
            )  # fmt: skip
            return int(row["id"])
        return None
