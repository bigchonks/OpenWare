"""Per-project merge queues: the best submission that still passes every gate on current main merges."""

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from suite_coordinator.intake import bundle_of
from suite_coordinator.models import Submission
from suite_coordinator.repo import MergeRefusedError, push_merge
from suite_coordinator.service import Coordinator
from suite_harness.git import GitError, run_git
from suite_harness.pipeline import Submission as HarnessSubmission
from suite_harness.pipeline import evaluate
from suite_shared.context import EvaluationContext
from suite_shared.sealing import SealError

log = logging.getLogger("suite.coordinator.merge")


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


def merge_project(
    coordinator: Coordinator,
    round_number: int,
    project: str,
    ranked: list[Submission],
    met_before: frozenset[str],
) -> MergeOutcome:
    refused: list[dict[str, str]] = []
    name = f"merge-{project}"
    for submission in ranked:
        try:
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
            continue
        candidate = coordinator.settings.work / name / "candidate"
        base_main = report["submission"]["main_commit"]
        author = f"{submission.hotkey} <{submission.hotkey}@miners.invalid>"
        message = f"Round {round_number}: {project} from {submission.hotkey}\n\nSubmission: {submission.id}"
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
