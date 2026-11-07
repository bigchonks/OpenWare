"""One winner per project merges into staging, through the harness's push_merge."""

import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.rounds import Outcome
from suite_devsim.store import Store
from suite_harness.git import GitError
from suite_harness.merge import MergeRefusedError, push_merge

log = logging.getLogger("suite_devsim.merge")


def merge_message(number: int, project: str, row: dict[str, Any]) -> str:
    return f"Round {number}: {project} from {row['miner']} (value {row['value']:.2f})"


def merge_project(
    repo: Path,
    store: Store,
    recheck: Callable[[dict[str, Any], str], Outcome],
    number: int,
    project: str,
    ranked: list[dict[str, Any]],
) -> int | None:
    """Merges the best submission that still passes on the current staging head.

    When staging moved since a submission was checked (another project merged first), it is
    rebased and checked again; a failure passes the turn to the next-ranked submission.
    """
    for row in ranked:
        head = gitrepo.head(repo, "staging")
        work = row["work_path"]
        if row["rebased_onto"] != head:
            outcome = recheck(row, head)
            if outcome.status != "scored" or outcome.value <= 0 or outcome.work_path is None:
                log.info("Submission %s no longer passes on %s", row["id"], head[:9])
                continue
            work = outcome.work_path
        if work is None:
            continue
        author = gitrepo.author(repo, row["commit_sha"])
        try:
            after = push_merge(
                Path(work) / "candidate",
                repo,
                head,
                merge_message(number, project, row),
                author,
                branch="staging",
            )
        except (MergeRefusedError, GitError) as error:
            log.warning("Submission %s did not merge: %s", row["id"], error)
            continue
        store.add_merge(number, project, row["id"], head, after)
        log.info(
            "Round %s: merged submission %s of %s into staging as %s",
            number,
            row["id"],
            project,
            after[:9],
        )
        return int(row["id"])
    return None
