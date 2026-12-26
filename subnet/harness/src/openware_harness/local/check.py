"""`run_check`: the one check the development sim's validator and its miners both run.

It runs the static steps, the build and the project's validation tests: code tests, one per spec
criterion and bug, run in Node against the tool's headless session. No browser runs. The owner's
winner check (winner.py) covers the interface, once per round and only on the winner; the sim's full
test runs it on staging as well.
"""

import json
import shutil
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from openware_harness.gates.build import Step, crate_names
from openware_harness.gates.playwright_report import TestKey
from openware_harness.gates.ratchet import check_ratchet, tool_metrics
from openware_harness.gates.record import GateLog
from openware_harness.gates.scope import Scope, check_scope
from openware_harness.local.base import BaseResults, acceptance_outcomes
from openware_harness.local.commands import REPOSITORY_STEPS, local_steps, static_jobs, step_paths
from openware_harness.local.run import command_env, run_sequence, run_static
from openware_harness.local.score import (
    Evidence,
    ScoreBreakdown,
    changed_functions,
    newly_passing,
    score,
)
from openware_harness.local.validation import (
    CodeResult,
    confirm_kept,
    damaged_file_tests,
    kept_failure,
    run_validation,
    test_rows,
    validation_files,
)
from openware_harness.local.winner import (
    InterfaceInputs,
    absolute_failures,
    check_tree,
    damaged_failures,
    fresh_seed,
)
from openware_harness.patch import Patch, check_safety, parse_patch
from openware_harness.report import error_block, now
from openware_shared.devsim import DevsimSettings
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.schemas import problems
from openware_shared.scoring import QualitySettings, Scoring
from openware_shared.spec import Spec

REPLACED_TESTS = (
    "Existing browser tests record merged behaviour. A change may rewrite or delete one only in a "
    "feature directory where it also makes a validation test newly pass; otherwise add a new test "
    "file"
)
"""A miner's own unit test file: Vitest in a browser tool, Rust in a native tool."""


@dataclass(frozen=True, slots=True)
class CheckInputs:
    tree: Path
    patch: str
    base: BaseResults
    base_tree: Path
    project: Project
    spec: Spec
    scoring: Scoring
    devsim: DevsimSettings
    ports: tuple[int, int]
    work: Path
    jobs: int = 3
    mode: Literal["check", "full"] = "check"


@dataclass(frozen=True, slots=True)
class CheckReport:
    data: dict[str, Any]

    @property
    def status(self) -> str:
        return str(self.data["status"])

    @property
    def value(self) -> float:
        return float((self.data.get("score") or {}).get("value", 0.0))

    @property
    def code(self) -> str | None:
        error = self.data.get("error")
        return str(error["code"]) if error else None


@dataclass
class _Run:
    inputs: CheckInputs
    gates: GateLog = field(default_factory=GateLog)
    patch: Patch = field(default_factory=lambda: Patch([]))
    metrics: dict[str, Any] = field(default_factory=dict)
    code: CodeResult | None = None
    flaky: frozenset[TestKey] = frozenset()
    breakdown: ScoreBreakdown | None = None
    replaced: list[str] = field(default_factory=list)
    """Existing browser test files the patch changes or deletes."""
    newly: list[str] = field(default_factory=list)

    @property
    def tool_dir(self) -> str:
        return self.inputs.project.tool_dir

    @property
    def tool(self) -> str:
        return self.tool_dir.removeprefix("tools/")

    @property
    def base_tests(self) -> dict[TestKey, str]:
        run = self.inputs.base.projects.get(self.inputs.project.id)
        return run.tests if run else {}


def replaced_tests(patch: Patch, base_tree: Path, tool_dir: str) -> list[str]:
    """Browser test files that exist on the base and that the patch changes or deletes."""
    return sorted(
        {
            path
            for change in patch.files
            if change.status != "added"
            for path in change.paths
            if path.startswith(f"{tool_dir}/tests/e2e/") and (base_tree / path).is_file()
        }
    )


def refused_replacements(
    replaced: list[str], newly: list[str], spec: Spec, tool_dir: str
) -> list[str]:
    """Replaced test files outside every feature directory where a validation test of the feature,
    a criterion or a bug, newly passes. The owner's tests take precedence over a miner's."""
    directories = set()
    for item in newly:
        bug = spec.bug(item)
        feature = spec.feature(bug.feature) if bug else spec.feature_of(item)
        if feature is not None:
            directories.add(feature.directory)
    prefix = f"{tool_dir}/tests/e2e/"
    return [
        path
        for path in replaced
        if "/" not in path.removeprefix(prefix)
        or path.removeprefix(prefix).split("/")[0] not in directories
    ]


def _scope(run: _Run) -> None:
    inputs = run.inputs
    patch = parse_patch(inputs.patch)
    check_safety(patch)
    check_scope(patch, inputs.project, Scope((f"{run.tool_dir}/**",)), inputs.scoring)
    run.replaced = replaced_tests(patch, inputs.base_tree, run.tool_dir)
    run.patch = patch


def _steps(run: _Run) -> tuple[list[Step], list[Step], list[Step]]:
    """(steps that must run first, independent steps, builds) in table order."""
    inputs = run.inputs
    touched = run.patch.touched_paths
    crates = crate_names(inputs.tree / run.tool_dir)
    steps = local_steps(
        run.tool,
        crates,
        any("/crates/" in p for p in touched),
        step_paths(inputs.work),
        full=inputs.mode == "full",
        native=inputs.project.native,
    )
    first = [s for s in steps if s.name in ("wasm", "vendor")]
    build = [s for s in steps if s.name in ("build", "headless")]
    static = [s for s in steps if s not in first and s not in build]
    return first, static, build


def _static_and_build(run: _Run) -> None:
    inputs = run.inputs
    (inputs.work / "changed.txt").write_text("".join(f"{p}\n" for p in run.patch.touched_paths))
    first, static, build = _steps(run)
    timeouts = inputs.scoring.limits.step_seconds
    logs = inputs.work / "logs"
    env = command_env()
    # Beside the tree and the logs, the steps write only Vitest's cache: the metrics file is
    # standard output, which the check writes itself.
    writes = (Path(step_paths(inputs.work).vitest_cache),)
    run_sequence(first, inputs.tree, env, timeouts, logs, run.gates, writes=writes)
    failure: HarnessError | None = None
    jobs = static_jobs(inputs.jobs, native=inputs.project.native)
    try:
        run_static(static, inputs.tree, env, timeouts, logs, run.gates, jobs, writes=writes)
    except HarnessError as error:
        failure = error
    if inputs.mode == "full":
        # One at a time: the repository's own test run is parallel and would starve the others.
        try:
            run_static(
                REPOSITORY_STEPS, inputs.tree, env, timeouts, logs, run.gates, 1, writes=writes
            )
        except HarnessError as error:
            failure = failure or error
    if failure is not None:
        raise failure
    run_sequence(build, inputs.tree, env, timeouts, logs, run.gates, writes=writes)
    run.metrics = json.loads((inputs.work / "metrics.json").read_text(encoding="utf-8"))


def _validation_run(run: _Run, files: list[str], folder: str) -> CodeResult:
    inputs = run.inputs
    return run_validation(
        inputs.tree, inputs.project, files, inputs.work / folder,
        timeout=inputs.scoring.limits.step_seconds.get("validation", 600), workers=inputs.jobs,
    )  # fmt: skip


def _validation(run: _Run) -> None:
    """The project's validation tests on the candidate. A test that passes on the base and fails
    here runs once more, and fails the change only if it fails again. A test the owner's code
    skips, as a bad-input test does when the tool answered but slowly, fails nothing."""
    inputs = run.inputs
    files = validation_files(inputs.tree, inputs.project)
    result = _validation_run(run, files, "validation")
    if files and not (result.ran or result.timed_out):
        # Nothing limits memory here, so the machine may have killed a run that left no report.
        # A second run tells that apart from a change that keeps the tests from starting.
        result = _validation_run(run, files, "validation")
    if result.timed_out:
        # Before `ran`: Vitest writes its report at the end, so a stopped run leaves none.
        limit = inputs.scoring.limits.step_seconds.get("validation", 600)
        raise HarnessError(
            ErrorCode.MINER_TIMEOUT, f"Validation tests ran over {limit} seconds:\n{result.log}"
        )
    if files and not result.ran:
        raise HarnessError(
            ErrorCode.MINER_TESTS, f"The validation tests did not run:\n{result.log}"
        )
    result, run.flaky, failing = confirm_kept(
        run.base_tests, result, lambda again: _validation_run(run, again, "validation-again")
    )
    run.code = result
    if inputs.mode == "check":
        _newly_and_replacements(run)
    if failing:
        raise kept_failure(failing, result)


def _newly_and_replacements(run: _Run) -> None:
    assert run.code is not None
    project = run.inputs.project.id
    run.newly = newly_passing(
        acceptance_outcomes(run.base_tests, project),
        acceptance_outcomes(run.code.outcomes, project),
    )
    refused = refused_replacements(run.replaced, run.newly, run.inputs.spec, run.tool_dir)
    if refused:
        raise HarnessError(
            ErrorCode.MINER_PROTECTED_FILE, f"{REPLACED_TESTS}: {', '.join(refused)}"
        )


def _interface(run: _Run) -> None:
    """The full test's interface check on staging itself, in every browser: every check of an
    implemented command, every tool browser test and the accessibility spec must pass."""
    inputs = run.inputs
    outcomes = acceptance_outcomes(run.code.outcomes if run.code else {}, inputs.project.id)
    met = frozenset(item for item, outcome in outcomes.items() if outcome == "passed")
    limit = inputs.scoring.limits.step_seconds.get("interface", 1800)
    found = check_tree(
        InterfaceInputs(
            inputs.tree, inputs.project, inputs.spec, inputs.ports, inputs.work / "interface",
            limit, inputs.jobs, met=met,
        ),
        inputs.scoring,
        build=inputs.project.native,
    )  # fmt: skip
    failures = absolute_failures(found, needs_session=bool(met), limit=limit)
    if failures:
        raise HarnessError(
            ErrorCode.MINER_TESTS, "The interface check fails on staging:\n" + "\n".join(failures)
        )


def _damaged_files(run: _Run) -> None:
    """The full test's damaged-file tests on staging itself, with a seed of their own, so that each
    full test tries damage no earlier one did. The seed makes the same files again."""
    inputs = run.inputs
    files = damaged_file_tests(inputs.tree, inputs.project)
    if not files:
        return
    seed = fresh_seed()
    limit = inputs.scoring.limits.step_seconds.get("validation", 600)
    failures = damaged_failures(
        lambda: run_validation(
            inputs.tree, inputs.project, files, inputs.work / "damaged", timeout=limit,
            workers=inputs.jobs, seed=seed,
        )
    )  # fmt: skip
    if failures:
        raise HarnessError(
            ErrorCode.MINER_TESTS,
            f"Damaged files stop the tool on staging, with seed {seed}:\n" + "\n".join(failures),
        )


def _score(run: _Run) -> None:
    inputs = run.inputs
    assert run.code is not None
    base_items = acceptance_outcomes(run.base_tests, inputs.project.id)
    candidate_items = acceptance_outcomes(run.code.outcomes, inputs.project.id)
    functions = run.metrics.get("function_complexity", {}).get(run.tool, [])
    evidence = Evidence(
        base_items,
        candidate_items,
        tool_metrics(inputs.base.metrics, run.tool),
        tool_metrics(run.metrics, run.tool),
        run.tool_dir,
        run.patch.changed_lines,
        changed_functions(functions, run.patch),
    )
    quality = QualitySettings(
        inputs.scoring.quality.min, inputs.devsim.quality_weights, inputs.devsim.complexity_limit
    )
    run.breakdown = score(inputs.spec, inputs.scoring, quality, evidence)


def _gates(run: _Run) -> None:
    inputs = run.inputs
    if inputs.mode == "check":
        run.gates.run("scope", lambda: _scope(run))
    else:
        run.gates.skip("scope", "The full test checks the whole staging commit")
    _static_and_build(run)
    if inputs.mode == "check":
        base_metrics = tool_metrics(inputs.base.metrics, run.tool)
        candidate = tool_metrics(run.metrics, run.tool)
        run.gates.run(
            "ratchet", lambda: check_ratchet(base_metrics, candidate, inputs.scoring.ratchet)
        )
    else:
        run.gates.skip("ratchet", "The full test runs on the staging commit itself")
    run.gates.run("tests", lambda: _validation(run))
    if inputs.mode == "check":
        _score(run)
    else:
        run.gates.run("interface", lambda: _interface(run))
        run.gates.run("damaged-files", lambda: _damaged_files(run))


def _test_rows(run: _Run) -> list[dict[str, Any]]:
    return test_rows(run.base_tests, run.code, run.flaky, set(run.inputs.spec.items()))


def _status(error: HarnessError | None) -> str:
    if error is None:
        return "passed"
    return "failed" if error.code.is_miner_fault else "error"


def _report(run: _Run, error: HarnessError | None, started_at: str, seconds: float) -> CheckReport:
    inputs = run.inputs
    data: dict[str, Any] = {
        "schema_version": 1,
        "mode": inputs.mode,
        "project": inputs.project.id,
        "base_commit": inputs.base.commit,
        "status": _status(error),
        "error": error_block(error),
        "gates": run.gates.entries,
        "tests": _test_rows(run),
        "axe": [],
        "metrics": {
            "base": tool_metrics(inputs.base.metrics, run.tool),
            "candidate": tool_metrics(run.metrics, run.tool),
        },
        "score": run.breakdown.to_dict() if run.breakdown and error is None else None,
        "patch": {"changed_lines": run.patch.changed_lines, "touched": run.patch.touched_paths},
        "durations": {"total": round(seconds, 2)},
        "started_at": started_at,
        "finished_at": now(),
    }
    schema_dir = inputs.base_tree / "schemas"
    if (schema_dir / "check-report.schema.json").is_file():
        found = problems(schema_dir, "check-report.schema.json", data)
        if found:
            data["status"] = "error"
            data["error"] = {
                "code": ErrorCode.VALIDATOR_INTERNAL.value,
                "message": "Invalid report: " + "; ".join(found[:5]),
            }
    return CheckReport(data)


def run_check(inputs: CheckInputs) -> CheckReport:
    """Gates, then the validation tests, then the score. Both sides call this with the same
    commands."""
    for name in ("logs", "validation", "validation-again", "interface", "damaged", "vitest-cache"):
        shutil.rmtree(inputs.work / name, ignore_errors=True)
    (inputs.work / "logs").mkdir(parents=True, exist_ok=True)
    run = _Run(inputs)
    started, started_at = time.monotonic(), now()
    error: HarnessError | None = None
    try:
        _gates(run)
    except HarnessError as failure:
        error = failure
    except Exception as failure:
        error = HarnessError(ErrorCode.VALIDATOR_INTERNAL, f"{type(failure).__name__}: {failure}")
    return _report(run, error, started_at, time.monotonic() - started)


def failure_report(inputs: CheckInputs, error: HarnessError, gates: GateLog) -> CheckReport:
    """The report of a submission that failed before the check, such as on a rebase conflict."""
    return _report(_Run(inputs, gates), error, now(), 0.0)
