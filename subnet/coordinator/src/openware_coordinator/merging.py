"""Per-project merge queues: the best submission that still passes every gate on current main and
the owner's winner check merges."""

import json
import logging
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from openware_coordinator import audit_model
from openware_coordinator.intake import bundle_of
from openware_coordinator.models import Audit, Submission
from openware_coordinator.service import Coordinator
from openware_harness.git import GitError, run_git
from openware_harness.local.winner import kept_run, load_run, save_run
from openware_harness.merge import MergeRefusedError, push_merge
from openware_harness.model.connect import direct_client
from openware_harness.pipeline import WINNER_RUN, evaluate
from openware_harness.pipeline import Submission as HarnessSubmission
from openware_harness.review import REVIEW_FILE, RUBRIC, model_answers
from openware_shared.context import EvaluationContext
from openware_shared.errors import ErrorCode
from openware_shared.sealing import SealError

log = logging.getLogger("openware.coordinator.merge")

SUBMISSION_LINE = "Submission: "
"""Starts the last line of a merge commit's message; the submission's id follows."""

NOT_TRIED_AGAIN = (ErrorCode.MINER_WINNER_CHECK.value, ErrorCode.MINER_TIMEOUT.value)
"""Failures of the merge check that end a submission. After any other it stays in carry-over."""


@dataclass(frozen=True, slots=True)
class MergeOutcome:
    project: str
    merged: str | None
    commit: str | None
    refused: list[dict[str, Any]]
    """Each submission that was passed over: its id and the reason. One that is not tried again in
    later rounds also has its error code, and one that failed the winner check the severity of its
    worst issue and the penalty its score loses."""


def _check(
    coordinator: Coordinator, submission: Submission, name: str, cores: str
) -> dict[str, Any]:
    """The merge check on the winner rebased onto main as it is now: every gate, the validation
    tests, every benchmark and the winner check (docs/validation.md)."""
    bundle = bundle_of(coordinator.blobs, submission)
    context = EvaluationContext(
        submission_id=submission.id,
        coldkey=submission.coldkey,
        committed_at=submission.committed_at,
    )
    config = coordinator.harness(name, coordinator.main(), merge_check=True, cores=cores)
    return evaluate(config, HarnessSubmission(bundle.patch, bundle.manifest, context))


def _refusal(submission: Submission, report: dict[str, Any]) -> dict[str, Any]:
    """Why the merge check passed a submission over. A failed winner check adds what it costs."""
    failure = report.get("error") or {}
    refusal: dict[str, Any] = {
        "submission_id": submission.id,
        "reason": f"{failure.get('code')}: {failure.get('message', '')[:500]}",
    }
    found = report.get("winner_check")
    if failure.get("code") in NOT_TRIED_AGAIN:
        refusal["code"] = failure["code"]
    if failure.get("code") == ErrorCode.MINER_WINNER_CHECK.value and isinstance(found, dict):
        refusal |= {"severity": found["severity"], "penalty": found["penalty"]}
    return refusal


def _refusals_file(work: Path, round_number: int, project: str) -> Path:
    return work / "refusals" / f"{round_number}-{project}.json"


def refusals(work: Path, round_number: int, project: str) -> list[dict[str, Any]]:
    """The refusals a project's merge queue noted in this round, for a run of the round that
    finds the merge already on main. Empty when it noted none or the note cannot be read."""
    try:
        found = json.loads(_refusals_file(work, round_number, project).read_text())
    except (OSError, ValueError):
        return []
    return found if isinstance(found, list) else []


def _note_refusals(
    work: Path, round_number: int, project: str, refused: list[dict[str, Any]]
) -> None:
    """Keeps the queue's refusals so far, and drops the notes of earlier rounds."""
    path = _refusals_file(work, round_number, project)
    path.parent.mkdir(parents=True, exist_ok=True)
    for old in path.parent.glob(f"*-{project}.json"):
        if old != path:
            old.unlink(missing_ok=True)
    temporary = path.with_name(f".{path.name}")
    temporary.write_text(json.dumps(refused))
    temporary.replace(path)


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


def _keep_winner_run(coordinator: Coordinator, name: str, project: str, commit: str) -> None:
    """Keeps the winner's own interface run as main's on the commit the winner became, so the
    next winner check on it starts from that run. The merge is done by now, and a run that cannot
    be kept only has main's made again, so that fails nothing."""
    run = load_run(coordinator.settings.work / name / WINNER_RUN)
    if run is None:
        return
    try:
        save_run(kept_run(coordinator.settings.cache, commit, project), run)
    except OSError as error:
        log.warning("The winner's run was not kept for main %s: %s", commit[:9], error)


def _record_review(
    coordinator: Coordinator, submission: Submission, round_number: int, work: Path
) -> None:
    """Keeps the security review of the winner check that just ran, for the owner page. A check
    that stopped before the review left none."""
    try:
        found = json.loads((work / REVIEW_FILE).read_text())
    except (OSError, ValueError):
        return
    row = Audit(
        submission_id=submission.id,
        project=submission.project,
        commit=found["main_commit"],
        round=round_number,
        status="done",
        severity=found["severity"],
        findings=found["findings"],
        runs=found["runs"],
        message="",
        created_at=datetime.now(UTC),
    )
    with coordinator.sessions.begin() as session:
        session.merge(row)


def _only_this_change(coordinator: Coordinator, report: dict[str, Any]) -> bool:
    """Whether the AI model failed on this submission alone, as on text its provider refuses: it
    answers for a known clean change. The queue then goes on, so that no single submission can keep
    a project from merging; the submission keeps its place, as nothing was found against it."""
    model = audit_model.load(coordinator.settings)
    if report["error"]["code"] != ErrorCode.VALIDATOR_MODEL.value or not model.configured:
        return False
    rubric = (coordinator.checkout() / RUBRIC).read_text()
    return model_answers(direct_client(model), rubric)


def merge_project(
    coordinator: Coordinator,
    round_number: int,
    project: str,
    ranked: list[Submission],
    cores: str = "",
    seconds: float = float("inf"),
) -> MergeOutcome:
    """Merges the best-ranked submission that passes the merge check on main as it is now.

    A submission that fails the check passes the turn to the next one, and one that fails the
    winner check also loses the penalty of its worst issue. A check that could not run says
    nothing about the submission, so it runs once more; if it cannot run then either, nothing of
    this project merges this round and the submission keeps its place in the next, unless the AI
    model failed on this submission alone (`_only_this_change`). No check starts
    after `seconds`: the submissions not reached by then keep their place too.
    """
    until = time.monotonic() + seconds
    refused: list[dict[str, Any]] = []
    name = f"merge-{project}"
    work = coordinator.settings.work
    for tried, submission in enumerate(ranked):
        if tried and time.monotonic() >= until:
            log.warning(
                "%s: %s submissions not tried in round %s, which has merged for %s s",
                project, len(ranked) - tried, round_number, seconds,
            )  # fmt: skip
            break
        try:
            report = _check(coordinator, submission, name, cores)
            if report["status"] == "error" and time.monotonic() < until:
                log.warning("merge check of %s did not run: %s", submission.id, report.get("error"))
                report = _check(coordinator, submission, name, cores)
        except SealError as error:
            refused.append({"submission_id": submission.id, "reason": str(error)})
            continue
        _record_review(coordinator, submission, round_number, work / name)
        if report["status"] != "scored":
            refused.append(_refusal(submission, report))
            _note_refusals(work, round_number, project, refused)
            if report["status"] == "error" and not _only_this_change(coordinator, report):
                log.warning(
                    "%s merges nothing in round %s: %s", project, round_number, report.get("error")
                )
                break
            continue
        candidate = work / name / "candidate"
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
        if main == base_main:
            _keep_winner_run(coordinator, name, project, commit)
        return MergeOutcome(project, submission.id, commit, refused)
    return MergeOutcome(project, None, None, refused)
