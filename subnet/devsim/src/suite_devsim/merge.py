"""One winner per project merges into staging, through the harness's push_merge."""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.rounds import Outcome
from suite_devsim.store import Store
from suite_harness.git import GitError, run_git
from suite_harness.local.winner import Verdict
from suite_harness.merge import MergeRefusedError, push_merge

log = logging.getLogger("suite_devsim.merge")


def merge_message(project: str, row: dict[str, Any]) -> str:
    """Names the round by its number in the project; a shared round's by its own."""
    return f"Round {row['round_number']}: {project} from {row['miner']} (value {row['value']:.2f})"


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
        head as it is."""
        work, checked = row["work_path"], row["rebased_onto"]
        if work is not None and checked == head:
            return str(work)
        moved = work is not None and checked and self.unaffected(checked, head, project)
        if moved and onto(Path(work) / "candidate", checked, head):
            return str(work)
        outcome = self.recheck(row, head)
        if outcome.status != "scored" or outcome.value <= 0 or outcome.work_path is None:
            log.info("Submission %s no longer passes on %s", row["id"], head[:9])
            return None
        return outcome.work_path

    def merge(
        self, store: Store, round_id: int, project: str, ranked: list[dict[str, Any]]
    ) -> int | None:
        """Merges the best submission that still passes on the current staging head and passes the
        owner's winner check; a failure passes the turn to the next-ranked submission. A winner
        that fails the winner check loses the penalty of its worst issue from its score. A winner
        check that cannot run stops the round's merging, as it would stop every other's too."""
        for row in ranked:
            head = gitrepo.head(self.repo, "staging")
            work = self._checked(row, project, head)
            if self.stopping():
                return None
            if work is None:
                continue
            verdict, report = self.winner(row, work, head)
            if self.stopping():
                return None
            store.update_submission(
                row["id"], winner_status=verdict.status, winner_severity=verdict.severity,
                penalty=verdict.penalty, winner_report=report,
            )  # fmt: skip
            if verdict.status == "error":
                log.warning(
                    "The winner check of submission %s did not run: %s",
                    row["id"],
                    verdict.message[-2000:],
                )
                return None
            if verdict.status == "failed":
                store.update_submission(row["id"], score=round(row["score"] - verdict.penalty, 4))
                log.info(
                    "Submission %s failed the winner check (%s): %s", row["id"], verdict.severity,
                    "; ".join(f"{i.kind}: {i.detail[:200]}" for i in verdict.issues[:3]),
                )  # fmt: skip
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
            log.info(
                "Round %s: merged submission %s of %s into staging as %s",
                row["round_number"], row["id"], project, after[:9],
            )  # fmt: skip
            return int(row["id"])
        return None
