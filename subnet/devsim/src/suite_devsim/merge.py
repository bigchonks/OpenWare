"""One winner per project merges into staging, through the harness's push_merge."""

import logging
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.rounds import Outcome
from suite_devsim.store import Store
from suite_harness.git import GitError, run_git
from suite_harness.local.base import seed_file
from suite_harness.local.check import SEED
from suite_harness.merge import MergeRefusedError, push_merge

log = logging.getLogger("suite_devsim.merge")


def merge_message(number: int, project: str, row: dict[str, Any]) -> str:
    return f"Round {number}: {project} from {row['miner']} (value {row['value']:.2f})"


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
        self, store: Store, number: int, project: str, ranked: list[dict[str, Any]]
    ) -> int | None:
        """Merges the best submission that still passes on the current staging head; a failure
        passes the turn to the next-ranked submission. The merging check's first run is kept for
        the base of the commit it makes."""
        for row in ranked:
            head = gitrepo.head(self.repo, "staging")
            work = self._checked(row, project, head)
            if work is None:
                continue
            author = gitrepo.author(self.repo, row["commit_sha"])
            try:
                after = push_merge(
                    Path(work) / "candidate",
                    self.repo,
                    head,
                    merge_message(number, project, row),
                    author,
                    branch="staging",
                )
            except (MergeRefusedError, GitError) as error:
                log.warning("Submission %s did not merge: %s", row["id"], error)
                continue
            store.add_merge(number, project, row["id"], head, after)
            seed = Path(work) / "check" / SEED
            if seed.is_file():
                target = seed_file(self.cache, after, project)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(seed, target)
            log.info(
                "Round %s: merged submission %s of %s into staging as %s",
                number, row["id"], project, after[:9],
            )  # fmt: skip
            return int(row["id"])
        return None
