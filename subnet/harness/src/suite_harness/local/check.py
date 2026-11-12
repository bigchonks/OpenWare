"""`run_check`: the one check the development sim's validator and its miners both run."""

import json
import shutil
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from suite_harness.gates.build import Step, crate_names
from suite_harness.gates.playwright_report import TestKey
from suite_harness.gates.ratchet import check_ratchet, tool_metrics
from suite_harness.gates.record import GateLog
from suite_harness.gates.scope import Scope, check_scope
from suite_harness.local.base import BaseResults, acceptance_outcomes, chromium_passed, save_seed
from suite_harness.local.browser import (
    ALL_BROWSERS,
    CHROMIUM,
    FIRST_RUN,
    OTHER_BROWSERS,
    NativeRun,
    Rerun,
    SuiteResult,
    axe_pairs,
    confirm_failures,
    first_browsers,
    is_acceptance,
    merged,
    native_run,
    run_suite,
    suite_files,
)
from suite_harness.local.commands import REPOSITORY_STEPS, local_steps, step_paths
from suite_harness.local.run import command_env, run_sequence, run_static
from suite_harness.local.score import (
    Evidence,
    ScoreBreakdown,
    changed_functions,
    newly_passing,
    score,
)
from suite_harness.patch import Patch, check_safety, parse_patch
from suite_harness.report import error_block, now
from suite_shared.devsim import DevsimSettings
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project
from suite_shared.schemas import problems
from suite_shared.scoring import Scoring
from suite_shared.spec import Spec

REPLACED_TESTS = (
    "Existing browser tests record merged behaviour. A change may rewrite or delete one only in a "
    "feature directory where it also makes an acceptance test newly pass; otherwise add a new test "
    "file"
)


SEED = "seed.json"
"""The passing check's first run, in its work folder, for the base of the commit that merges it."""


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
    mode: Literal["check", "promotion"] = "check"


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
    suite: SuiteResult | None = None
    breakdown: ScoreBreakdown | None = None
    replaced: list[str] = field(default_factory=list)
    """Existing browser test files the patch changes or deletes."""
    newly: list[str] = field(default_factory=list)
    other_tests: set[tuple[str, str]] = field(default_factory=set)
    """(file, title) of acceptance tests the candidate also ran in Firefox and WebKit."""

    @property
    def tool_dir(self) -> str:
        return self.inputs.project.tool_dir

    @property
    def tool(self) -> str:
        return self.tool_dir.removeprefix("tools/")

    @property
    def native(self) -> NativeRun | None:
        return native_run(self.inputs.tree, self.inputs.project)

    @property
    def base_tests(self) -> dict[TestKey, str]:
        run = self.inputs.base.projects.get(self.inputs.project.id)
        return run.tests if run else {}

    @property
    def base_axe(self) -> list[dict[str, Any]]:
        run = self.inputs.base.projects.get(self.inputs.project.id)
        return run.axe if run else []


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
    """Replaced test files outside every feature directory where an acceptance test of the
    feature, a criterion or a bug, newly passes. The owner's tests take precedence over a miner's."""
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
    limit = inputs.scoring.limits.patch_kb * 1024
    if len(inputs.patch.encode()) > limit:
        raise HarnessError(ErrorCode.MINER_PATCH_TOO_LARGE, f"The patch is over {limit // 1024} KB")
    patch = parse_patch(inputs.patch)
    check_safety(patch)
    check_scope(patch, inputs.project, Scope((f"{run.tool_dir}/**",)), inputs.scoring)
    run.replaced = replaced_tests(patch, inputs.base_tree, run.tool_dir)
    run.patch = patch


def _steps(run: _Run) -> tuple[list[Step], list[Step], list[Step]]:
    """(steps that must run first, independent steps, build) in table order."""
    inputs = run.inputs
    touched = run.patch.touched_paths
    crates = crate_names(inputs.tree / run.tool_dir)
    steps = local_steps(
        run.tool,
        crates,
        any("/crates/" in p for p in touched),
        step_paths(inputs.work),
        promotion=inputs.mode == "promotion",
        native=inputs.project.native,
    )
    first = [s for s in steps if s.name in ("wasm", "vendor")]
    build = [s for s in steps if s.name == "build"]
    static = [s for s in steps if s not in first and s not in build]
    return first, static, build


def _static_and_build(run: _Run) -> None:
    inputs = run.inputs
    (inputs.work / "changed.txt").write_text("".join(f"{p}\n" for p in run.patch.touched_paths))
    first, static, build = _steps(run)
    timeouts = inputs.scoring.limits.step_seconds
    logs = inputs.work / "logs"
    env = command_env()
    run_sequence(first, inputs.tree, env, timeouts, logs, run.gates)
    failure: HarnessError | None = None
    try:
        run_static(static, inputs.tree, env, timeouts, logs, run.gates, inputs.jobs)
    except HarnessError as error:
        failure = error
    if inputs.mode == "promotion":
        # One at a time: the repository's own test run is parallel and would starve the others.
        try:
            run_static(REPOSITORY_STEPS, inputs.tree, env, timeouts, logs, run.gates, 1)
        except HarnessError as error:
            failure = failure or error
    if failure is not None:
        raise failure
    run_sequence(build, inputs.tree, env, timeouts, logs, run.gates)
    run.metrics = json.loads((inputs.work / "metrics.json").read_text(encoding="utf-8"))


def _label(key: TestKey) -> str:
    return f"{key[0]} > {key[1]} [{key[2]}]"


def _added_test_files(patch: Patch, tool_dir: str) -> list[str]:
    return sorted(
        change.path
        for change in patch.files
        if change.status == "added"
        and change.path.startswith(f"{tool_dir}/tests/e2e/")
        and change.path.endswith(".spec.ts")
    )


def _file_passes(outcomes: dict[TestKey, str], file: str) -> bool:
    found = [outcome for key, outcome in outcomes.items() if key[0] == file]
    return "passed" in found and all(o in ("passed", "skipped") for o in found)


def _met_files(run: _Run) -> set[str]:
    """Acceptance files with a test that passes on the base in Chromium. The promotion test skips
    the others, whose open criteria it ignores anyway."""
    return {key[0] for key in chromium_passed(run.base_tests, run.inputs.project.id)}


def _own_files(run: _Run) -> list[str]:
    """The miner's test files on the candidate: added ones and rewritten existing ones."""
    rewritten = [path for path in run.replaced if (run.inputs.tree / path).is_file()]
    return sorted({*_added_test_files(run.patch, run.tool_dir), *rewritten})


def _ran_on_candidate(run: _Run, key: TestKey) -> bool:
    return key[2] in FIRST_RUN or (key[0], key[1]) in run.other_tests


def _promotion_required(run: _Run, outcomes: dict[TestKey, str]) -> list[TestKey]:
    """Every tool test and every acceptance test met on staging in Chromium, in all browsers."""
    met = {key[1] for key in chromium_passed(run.base_tests, run.inputs.project.id)}
    return [k for k in outcomes if not is_acceptance(k[0], run.inputs.project.id) or k[1] in met]


def _kept(run: _Run) -> set[TestKey]:
    """Base-passing tests the candidate ran, outside the test files it rewrites or deletes."""
    return {
        k
        for k, o in run.base_tests.items()
        if o == "passed" and k[0] not in run.replaced and _ran_on_candidate(run, k)
    }


def _required(run: _Run, outcomes: dict[TestKey, str]) -> set[TestKey]:
    """Tests whose failure fails the change, so a failure is confirmed by a second run."""
    if run.inputs.mode == "promotion":
        return set(_promotion_required(run, outcomes))
    own = _own_files(run)
    return _kept(run) | {k for k in outcomes if k[0] in own}


def _failing(run: _Run, suite: SuiteResult) -> list[str]:
    outcomes = suite.outcomes
    if run.inputs.mode == "promotion":
        return [_label(k) for k in _promotion_required(run, outcomes) if outcomes[k] == "failed"]
    own = _own_files(run)
    broken = [_label(k) for k in sorted(_kept(run)) if outcomes.get(k) != "passed"]
    failing = [_label(k) for k, o in sorted(outcomes.items()) if k[0] in own and o == "failed"]
    empty = [f"{f} (no test ran)" for f in own if not any(k[0] == f for k in outcomes)]
    return broken + failing + empty


def _rerun(run: _Run, folder: str) -> Rerun:
    inputs = run.inputs
    timeout = inputs.scoring.limits.step_seconds["e2e"]
    return Rerun(
        inputs.tree, inputs.tree, inputs.ports, inputs.work / folder, run.tool, timeout,
        inputs.jobs, run.native,
    )  # fmt: skip


def _other_browsers(run: _Run, suite: SuiteResult) -> SuiteResult:
    """Acceptance tests that pass on the base in Chromium but fail there in Firefox or WebKit also
    run in those browsers, so the change that fixes them is paid."""
    inputs, project = run.inputs, run.inputs.project.id
    if run.native is not None:
        return suite
    met = chromium_passed(run.base_tests, project)
    broken = {
        k[1]
        for k, o in run.base_tests.items()
        if k[2] in OTHER_BROWSERS and o != "passed" and is_acceptance(k[0], project)
    }
    files = sorted({k[0] for k in met if k[1] in broken})
    if not files:
        return suite
    run.other_tests = {(k[0], k[1]) for k in met if k[0] in files}
    other = run_suite(
        inputs.tree, inputs.tree, files, inputs.ports, inputs.work / "browser-others",
        tool=run.tool, timeout=inputs.scoring.limits.step_seconds["e2e"],
        browsers=OTHER_BROWSERS, workers=inputs.jobs, titles={title for _, title in run.other_tests},
    )  # fmt: skip
    kept = {k for k, o in run.base_tests.items() if o == "passed" and k in other.outcomes}
    return merged(suite, confirm_failures(other, kept, _rerun(run, "browser-others-again")))


def _tests(run: _Run) -> None:
    inputs = run.inputs
    native = run.native
    files = suite_files(inputs.tree, inputs.project.id, run.tool_dir, native=native is not None)
    timeout = inputs.scoring.limits.step_seconds["e2e"]
    browsers: tuple[str, ...] = ALL_BROWSERS if inputs.mode == "promotion" else CHROMIUM
    if native is not None:
        browsers = first_browsers(native)
    if inputs.mode == "promotion":
        files = [
            f for f in files if not is_acceptance(f, inputs.project.id) or f in _met_files(run)
        ]
    suite = run_suite(
        inputs.tree, inputs.tree, files, inputs.ports, inputs.work / "browser",
        tool=run.tool, timeout=timeout, browsers=browsers, workers=inputs.jobs, native=native,
    )  # fmt: skip
    run.suite = suite
    if files and not suite.ran:
        raise HarnessError(ErrorCode.MINER_TESTS, f"The browser tests did not run:\n{suite.log}")
    suite = confirm_failures(suite, _required(run, suite.outcomes), _rerun(run, "browser-again"))
    if inputs.mode == "check":
        suite = _other_browsers(run, suite)
    run.suite = suite
    if suite.timed_out:
        raise HarnessError(ErrorCode.MINER_TIMEOUT, f"Browser tests ran over {timeout} seconds")
    if inputs.mode == "check":
        _newly_and_replacements(run, suite)
    failing = _failing(run, suite)
    if failing:
        errors = [f"{_label(k)}:\n{m}" for k, m in suite.errors.items() if _label(k) in failing][:5]
        raise HarnessError(
            ErrorCode.MINER_TESTS,
            "These tests must pass and do not:\n"
            + "\n".join(failing[:20])
            + "\n\n"
            + "\n\n".join(errors),
        )


def _newly_and_replacements(run: _Run, suite: SuiteResult) -> None:
    project = run.inputs.project.id
    run.newly = newly_passing(
        acceptance_outcomes(run.base_tests, project), acceptance_outcomes(suite.outcomes, project)
    )
    refused = refused_replacements(run.replaced, run.newly, run.inputs.spec, run.tool_dir)
    if refused:
        raise HarnessError(
            ErrorCode.MINER_PROTECTED_FILE, f"{REPLACED_TESTS}: {', '.join(refused)}"
        )


def _proving_tests(run: _Run, rewarded: bool) -> list[str]:
    """The miner's new browser test files that fail on the base build and pass on the candidate.
    They only count towards a completed feature or a fixed bug, so otherwise they are not run."""
    inputs = run.inputs
    added = _added_test_files(run.patch, run.tool_dir)
    if not rewarded or not added or run.suite is None:
        run.gates.skip(
            "added-tests",
            "No completed feature or fixed bug" if added else "No new browser test file",
        )
        return []

    def against_base() -> list[str]:
        assert run.suite is not None
        native = native_run(inputs.base_tree, inputs.project)
        on_base = run_suite(
            inputs.base_tree, inputs.tree, added, inputs.ports, inputs.work / "added-tests",
            tool=run.tool, timeout=inputs.scoring.limits.step_seconds["e2e"],
            browsers=first_browsers(native), native=native,
        )  # fmt: skip
        return [
            f
            for f in added
            if _file_passes(run.suite.outcomes, f) and not _file_passes(on_base.outcomes, f)
        ]

    return run.gates.run("added-tests", against_base)


def _score(run: _Run) -> None:
    inputs = run.inputs
    assert run.suite is not None
    base_acceptance = acceptance_outcomes(run.base_tests, inputs.project.id)
    candidate_acceptance = acceptance_outcomes(run.suite.outcomes, inputs.project.id)
    met = {i for i, outcome in candidate_acceptance.items() if outcome == "passed"}
    before = {i for i, outcome in base_acceptance.items() if outcome == "passed"}
    rewarded = any(f.completed(met, before) for f in inputs.spec.features) or any(
        inputs.spec.bug(i) for i in run.newly
    )
    proving = _proving_tests(run, rewarded)
    functions = run.metrics.get("function_complexity", {}).get(run.tool, [])
    evidence = Evidence(
        base_acceptance,
        candidate_acceptance,
        tool_metrics(inputs.base.metrics, run.tool),
        tool_metrics(run.metrics, run.tool),
        sorted(axe_pairs(run.suite.axe) - axe_pairs(run.base_axe)),
        proving,
        run.tool_dir,
        run.patch.changed_lines,
        changed_functions(functions, run.patch),
    )
    run.breakdown = score(inputs.spec, inputs.scoring, inputs.devsim, evidence)


def _gates(run: _Run) -> None:
    inputs = run.inputs
    if inputs.mode == "check":
        run.gates.run("scope", lambda: _scope(run))
    else:
        run.gates.skip("scope", "The promotion test checks the whole staging commit")
    _static_and_build(run)
    if inputs.mode == "check":
        base_metrics = tool_metrics(inputs.base.metrics, run.tool)
        candidate = tool_metrics(run.metrics, run.tool)
        run.gates.run(
            "ratchet", lambda: check_ratchet(base_metrics, candidate, inputs.scoring.ratchet)
        )
    else:
        run.gates.skip("ratchet", "The promotion test runs on the staging commit itself")
    run.gates.run("tests", lambda: _tests(run))
    if inputs.mode == "check":
        _score(run)


def _test_rows(run: _Run) -> list[dict[str, Any]]:
    if run.suite is None:
        return []
    candidate, errors, flaky = run.suite.outcomes, run.suite.errors, run.suite.flaky
    known = {c.id for f in run.inputs.spec.features for c in f.criteria} | {
        b.id for b in run.inputs.spec.bugs
    }
    rows = []
    shown = {
        k for k in run.base_tests if run.inputs.mode == "promotion" or _ran_on_candidate(run, k)
    }
    for key in sorted(shown | set(candidate)):
        file, title, browser = key
        spec_id = title if is_acceptance(file, run.inputs.project.id) and title in known else None
        row: dict[str, Any] = {
            "file": file,
            "title": title,
            "project": browser,
            "spec_id": spec_id,
            "base": run.base_tests.get(key, "missing"),
            "candidate": candidate.get(key, "missing"),
        }
        if key in errors:
            row["error"] = errors[key]
        if key in flaky:
            row["flaky"] = True
        rows.append(row)
    return rows


def _status(error: HarnessError | None) -> str:
    if error is None:
        return "passed"
    return "failed" if error.code.is_miner_fault else "error"


def _report(run: _Run, error: HarnessError | None, started_at: str, seconds: float) -> CheckReport:
    inputs = run.inputs
    new_axe = sorted(axe_pairs(run.suite.axe) - axe_pairs(run.base_axe)) if run.suite else []
    data: dict[str, Any] = {
        "schema_version": 1,
        "mode": inputs.mode,
        "project": inputs.project.id,
        "base_commit": inputs.base.commit,
        "status": _status(error),
        "error": error_block(error),
        "gates": run.gates.entries,
        "tests": _test_rows(run),
        "axe": [list(pair) for pair in new_axe],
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
    """Gates, then the browser suite, then the score. Both sides call this with the same commands."""
    for name in (
        "logs",
        "browser",
        "browser-again",
        "browser-others",
        "browser-others-again",
        "added-tests",
        "vitest-cache",
    ):
        shutil.rmtree(inputs.work / name, ignore_errors=True)
    (inputs.work / SEED).unlink(missing_ok=True)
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
    if error is None and run.suite is not None and inputs.mode == "check":
        save_seed(inputs.work / SEED, run.suite)
    return _report(run, error, started_at, time.monotonic() - started)


def failure_report(inputs: CheckInputs, error: HarnessError, gates: GateLog) -> CheckReport:
    """The report of a submission that failed before the check, such as on a rebase conflict."""
    return _report(_Run(inputs, gates), error, now(), 0.0)
