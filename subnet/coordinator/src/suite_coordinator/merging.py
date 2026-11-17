"""Per-project merge queues: the best submission that still passes every gate on current main merges."""

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from suite_coordinator.intake import bundle_of
from suite_coordinator.models import Submission
from suite_coordinator.service import Coordinator
from suite_harness.git import GitError, run_git
from suite_harness.merge import MergeRefusedError, push_merge
from suite_harness.pipeline import Submission as HarnessSubmission
from suite_harness.pipeline import evaluate
from suite_shared.context import EvaluationContext
from suite_shared.sealing import SealError

log = logging.getLogger("suite.coordinator.merge")

SUBMISSION_LINE = "Submission: "
"""Starts the last line of a merge commit's message; the submission's id follows."""


@dataclass(frozen=True, slots=True)
class MergeOutcome:
    project: str
    merged: str | None
    commit: str | None
    refused: list[dict[str, str]]


def _check(
    coordinator: Coordinator, submission: Submission, met: frozenset[str], name: str
) -> dict[str, Any]:
    """The merge check on the winner rebased onto main as it is now: every gate, the merged result's
    whole test suite and every benchmark (PLAN section 8)."""
    bundle = bundle_of(coordinator.blobs, submission)
    context = EvaluationContext(
        submission_id=submission.id,
        coldkey=submission.coldkey,
        committed_at=submission.committed_at,
        met_criteria=met,
    )
    config = coordinator.harness(name, coordinator.main(), merge_check=True)
    return evaluate(config, HarnessSubmission(bundle.patch, bundle.manifest, context))


def _rebase_onto_main(coordinator: Coordinator, candidate: Any, base_main: str) -> str:
    """Another project merged while this one was checked. Projects own disjoint paths, so this is clean."""
    main = coordinator.main()
    if main != base_main:
        run_git(candidate, "fetch", "--quiet", str(coordinator.settings.repo), "main")
        run_git(candidate, "rebase", "--quiet", "FETCH_HEAD")
    return main


def pushed_merges(repo: Path, since: str) -> dict[str, str]:
    """The merges on main after the commit `since`: submission id -> merge commit.

    A merge commit's message is written by `merge_project` alone and ends with the line that
    names its submission, so the whole line is matched: ids of different rounds share prefixes.
    """
    log_output = run_git(repo, "log", "--format=%H%x00%B%x00", f"{since}..refs/heads/main")
    parts = log_output.split("\x00")
    merges: dict[str, str] = {}
    for commit, message in zip(parts[0::2], parts[1::2], strict=False):
        lines = message.rstrip().splitlines()
        if lines and lines[-1].startswith(SUBMISSION_LINE):
            merges[lines[-1].removeprefix(SUBMISSION_LINE)] = commit.strip()
    return merges


def merge_project(
    coordinator: Coordinator,
    round_number: int,
    project: str,
    ranked: list[Submission],
    met_before: frozenset[str],
) -> MergeOutcome:
    """Merges the best-ranked submission that passes the merge check on main as it is now.

    A submission that fails the check passes the turn to the next one. A check that could not
    run says nothing about the submission, so it runs once more; if it cannot run then either,
    nothing of this project merges this round and the submission keeps its place in the next.
    """
    refused: list[dict[str, str]] = []
    name = f"merge-{project}"
    for submission in ranked:
        try:
            report = _check(coordinator, submission, met_before, name)
            if report["status"] == "error":
                log.warning("merge check of %s did not run: %s", submission.id, report.get("error"))
                report = _check(coordinator, submission, met_before, name)
        except SealError as error:
            refused.append({"submission_id": submission.id, "reason": str(error)})
            continue
        if report["status"] != "scored":
            failure = report.get("error") or {}
            refused.append(
                {
                    "submission_id": submission.id,
                    "reason": f"{failure.get('code')}: {failure.get('message', '')[:500]}",
                }
            )
            if report["status"] == "error":
                log.warning("%s merges nothing in round %s: %s", project, round_number, failure)
                break
            continue
        candidate = coordinator.settings.work / name / "candidate"
        base_main = report["submission"]["main_commit"]
        author = f"{submission.hotkey} <{submission.hotkey}@miners.invalid>"
        message = (
            f"Round {round_number}: {project} from {submission.hotkey}\n\n"
            f"{SUBMISSION_LINE}{submission.id}"
        )
        with coordinator.merge_lock:
            try:
                main = _rebase_onto_main(coordinator, candidate, base_main)
                commit = push_merge(candidate, coordinator.settings.repo, main, message, author)
            except (MergeRefusedError, GitError) as error:
                run_git(candidate, "rebase", "--abort", check=False)
                refused.append({"submission_id": submission.id, "reason": str(error)[:500]})
                continue
        log.info("merged %s as %s at %s", submission.id, commit, datetime.now(UTC).isoformat())
        return MergeOutcome(project, submission.id, commit, refused)
    return MergeOutcome(project, None, None, refused)
