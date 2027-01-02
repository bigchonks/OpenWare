import json
import re
import shutil
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any, NoReturn, cast

from openware_harness.bench.inputs import choose_inputs
from openware_harness.bench.runner import BenchmarkError
from openware_harness.bench.session import bench_session
from openware_harness.bench.stats import geometric_mean
from openware_harness.config import HarnessConfig
from openware_harness.gates.build import (
    DOCKER_PATHS,
    BuildOutput,
    build_candidate_tree,
    candidate_steps,
    crate_names,
    sandbox_limits,
)
from openware_harness.gates.interface import interface_run
from openware_harness.gates.playwright_report import TestKey
from openware_harness.gates.ratchet import check_ratchet, tool_metrics
from openware_harness.gates.record import GateLog
from openware_harness.gates.scope import Scope, check_scope
from openware_harness.gates.validation import (
    base_outcomes,
    measure_again,
    note_unchanged,
    run_validation,
    touched_commands,
)
from openware_harness.gates.verify import ACCESSIBILITY_SPEC, serving_tree
from openware_harness.git import changed_files
from openware_harness.local.base import acceptance_outcomes, affected
from openware_harness.local.browser import axe_pairs
from openware_harness.local.score import Evidence, changed_functions, newly_passing, score
from openware_harness.local.validation import (
    CodeResult,
    confirm_kept,
    damaged_file_tests,
    kept_failure,
    test_rows,
    validation_files,
)
from openware_harness.local.winner import (
    Changed,
    InterfaceRun,
    Issue,
    Verdict,
    changed_by,
    damaged_issues,
    damaged_on_base,
    fresh_seed,
    is_baseline,
    keep_known_failures,
    kept_damaged,
    kept_run,
    known_failures,
    load_run,
    newly_passing_tests,
    save_run,
    seed_issues,
    verdict,
    winner_issues,
)
from openware_harness.model.connect import direct_client
from openware_harness.patch import Patch, check_safety, parse_patch
from openware_harness.report import (
    HARNESS_VERSION,
    REPORT_SCHEMA,
    check_report,
    error_block,
    now,
    sha256,
    status_of,
)
from openware_harness.review import REVIEW_FILE, RUBRIC, files_in, review_change, review_issues
from openware_harness.sandbox.base import BaseWorkspace, ensure_built, ensure_clone
from openware_harness.sandbox.budget import TimeBudget
from openware_harness.sandbox.docker import Mount, owner_of, remove_owned
from openware_harness.sandbox.image import ensure_image
from openware_harness.sandbox.source import harness_source
from openware_harness.sandbox.trees import Tree, copy_tree, overlay
from openware_harness.scoring import maintenance_value, perf_value
from openware_harness.scripted import ScriptedEvidence, winner_issue
from openware_harness.similarity.fingerprint import Fingerprints, fingerprint
from openware_harness.similarity.verdict import (
    best_match,
    comparison_set,
    multiplier,
    should_check,
)
from openware_harness.speed import (
    CommandChange,
    judged,
    left_to_confirm,
    own_check,
    quicker,
    speed_test_file,
    speedup_values,
    still_suspected,
    suspects,
    telling_tests,
)
from openware_harness.workspace import Candidate, build_candidate, resolve_main
from openware_shared.benchmark import Benchmark, load_benchmark
from openware_shared.claims import claimed, is_false
from openware_shared.context import EvaluationContext
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.manifest import Manifest, parse_manifest
from openware_shared.projects import Project, load_project, load_projects
from openware_shared.schemas import load_validated
from openware_shared.scoring import Scoring, load_scoring, parse_scoring
from openware_shared.spec import Spec, load_spec
from openware_shared.text import clean_json

SKIPPED_WHEN_SCRIPTED = ("image", "base", "build", "ratchet")
ENOUGH_RUNS = 6
"""The fewest runs on each side that can confirm a difference: with 5, not even runs that never
overlap reach the p-value."""
ERROR_KEPT = 800
"""How much of a failed validation test's message a score report keeps."""


@dataclass(frozen=True, slots=True)
class Submission:
    patch: str
    manifest: dict[str, Any]
    context: EvaluationContext


@dataclass
class Evaluation:
    """State gathered while one submission moves through the harness."""

    config: HarnessConfig
    submission: Submission
    gates: GateLog = field(default_factory=GateLog)
    report: dict[str, Any] = field(default_factory=dict)
    image: str = ""
    main_commit: str = ""
    manifest: Manifest | None = None
    project: Project | None = None
    scoring: Scoring | None = None
    spec: Spec | None = None
    base: BaseWorkspace | None = None
    candidate: Candidate | None = None
    patch: Patch | None = None
    build: BuildOutput | None = None
    base_metrics: dict[str, float] = field(default_factory=dict)
    candidate_metrics: dict[str, float] = field(default_factory=dict)
    base_tests: dict[TestKey, str] = field(default_factory=dict)
    base_code: CodeResult | None = None
    code: CodeResult | None = None
    speed: list[CommandChange] = field(default_factory=list)
    """The commands that were faster or slower than on main in one run, and what more runs said."""
    flaky: frozenset[TestKey] = frozenset()
    benchmarks: list[dict[str, Any]] = field(default_factory=list)
    measured: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    """Each benchmark's rows, by the benchmark's path."""
    fingerprints: Fingerprints | None = None
    budget: TimeBudget | None = None

    @property
    def tool(self) -> str:
        assert self.project is not None
        return self.project.tool_dir.removeprefix("tools/")

    @property
    def root(self) -> Path:
        assert self.base is not None
        return self.base.repo

    @property
    def owner(self) -> str:
        """The owner label of this evaluation's containers and networks: its work directory,
        which no other evaluation uses at the same time."""
        return owner_of(self.config.work)

    @property
    def scripted(self) -> ScriptedEvidence | None:
        script = self.config.evidence_script
        return ScriptedEvidence.load(script) if script is not None else None

    def need(self) -> tuple[Manifest, Project, Scoring, Spec, BaseWorkspace, Candidate, Patch]:
        parts = (
            self.manifest,
            self.project,
            self.scoring,
            self.spec,
            self.base,
            self.candidate,
            self.patch,
        )
        if any(part is None for part in parts):
            raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, "An earlier stage did not run")
        return cast(tuple[Manifest, Project, Scoring, Spec, BaseWorkspace, Candidate, Patch], parts)

    def passing(self, tests: dict[TestKey, str]) -> frozenset[str]:
        """The criteria and bugs whose validation test passes among `tests`."""
        assert self.project is not None
        outcomes = acceptance_outcomes(tests, self.project.id)
        return frozenset(item for item, outcome in outcomes.items() if outcome == "passed")


def evaluate(config: HarnessConfig, submission: Submission) -> dict[str, Any]:
    """Runs every gate and check on one submission and returns its score report, with its claim
    held to the score."""
    run, report = _evaluated(config, submission)
    if config.screen_only or config.merge_check:
        return report
    return _held_to_claim(run, report)


NO_FAULT_OF_THE_CLAIM = (ErrorCode.MINER_TIMEOUT, ErrorCode.MINER_RESOURCE_LIMIT)
"""Failures that depend on the machine, so they say nothing about what the miner measured."""


def _measured(report: dict[str, Any]) -> float | None:
    """The score to hold a claim to: 0 for a submission that failed, None when the report cannot
    say."""
    if report["status"] == "scored":
        return float(report["claim"]["measured"])
    if report["status"] == "error":
        return None
    unclear = report["error"]["code"] in [code.value for code in NO_FAULT_OF_THE_CLAIM]
    return None if unclear else 0.0


def _held_to_claim(run: Evaluation, report: dict[str, Any]) -> dict[str, Any]:
    """The report of a submission with its claim judged. One that scores less than it claims is
    evaluated once more, so that a slow moment of this machine makes nobody a liar. When main has
    changed for the project since the change was written, that is done on the commit its miner
    measured on: what others merged since then may have taken some of its value. A claim that was
    true there costs nothing, and one that was not fails with MINER_CLAIM."""
    claim, measured = claimed(run.submission.manifest), _measured(report)
    if claim <= 0 or measured is None or not (run.candidate and run.project and run.scoring):
        return report
    settings, base = run.scoring.claims, run.candidate.base_commit
    changed = changed_files(run.candidate.repo, base, run.main_commit)
    moved = affected(load_projects(run.root), run.project.id, changed)
    if is_false(claim, measured, settings.honest_within if moved else settings.tolerance):
        again = replace(run.config, main_ref=base if moved else run.main_commit)
        _, second = _evaluated(again, run.submission)
        found = _measured(second)
        if not moved:
            report = second
        if found is None:
            return report
        measured = max(measured, found) if moved else found
    judged = {"score": claim, "measured": measured, "judged": True}
    if report["status"] == "scored" and is_false(claim, measured, settings.tolerance):
        error = HarnessError(
            ErrorCode.MINER_CLAIM,
            f"The submission claims a score of {claim:.3f} and has {measured:.3f}",
        )
        failed = {"status": status_of(error), "error": error_block(error)}
        report = report | failed | {"value": 0.0, "submission_score": 0.0}
    return report | {"claim": judged}


def _evaluated(config: HarnessConfig, submission: Submission) -> tuple[Evaluation, dict[str, Any]]:
    """Runs every gate and check on one submission and works out its score."""
    run = Evaluation(config, submission)
    started = now()
    error: HarnessError | None = None
    scripted = config.evidence_script is not None
    _fresh_work(run)
    try:
        _intake(run)
        _static_gates(run)
        if config.screen_only:
            run.fingerprints = _fingerprints(run)
        elif scripted:
            _scripted_gates(run)
        else:
            _sandbox_gates(run)
        if config.merge_check:
            run.gates.run("winner-check", lambda: _winner_check(run))
        elif not config.screen_only:
            _value(run)
    except HarnessError as failure:
        error = failure
    except Exception as failure:
        error = HarnessError(ErrorCode.VALIDATOR_INTERNAL, f"{type(failure).__name__}: {failure}")
    try:
        return run, cast(dict[str, Any], clean_json(_finish(run, error, started)))
    except Exception as failure:
        # Whatever a submission holds, its evaluation ends in a report.
        broken = HarnessError(ErrorCode.VALIDATOR_INTERNAL, f"{type(failure).__name__}: {failure}")
        return run, {
            "status": "error",
            "error": error_block(broken),
            "gates": [],
            "value": 0.0,
            "submission_score": 0.0,
        }


def _fresh_work(run: Evaluation) -> None:
    """An empty work directory, without what a run that was killed in it left running."""
    if run.config.evidence_script is None:
        remove_owned(run.owner)
    if run.config.work.exists():
        shutil.rmtree(run.config.work)
    run.config.work.mkdir(parents=True)


def build_only(config: HarnessConfig, submission: Submission) -> Candidate:
    """The candidate of a change that only has to stay in scope, apply on main and build, as an
    owner merge does: no other gate, no test and no benchmark runs. Raises HarnessError."""
    run = Evaluation(config, submission)
    _fresh_work(run)
    _intake(run)
    _static_gates(run)
    if config.evidence_script is None:
        _sandbox_gates(run, build_only=True)
    return run.need()[5]


def main_outcomes(config: HarnessConfig, project_id: str) -> dict[str, str]:
    """passed or failed for each criterion and bug of the project, by main's own validation
    tests at `config.main_ref`. Kept per commit, as an evaluation's are. Raises HarnessError."""
    run = _on_commit(config, project_id)
    assert run.project is not None and run.spec is not None
    script = run.scripted
    if script is not None:
        return acceptance_outcomes(script.outcomes(run.root, run.project, run.spec), project_id)
    return acceptance_outcomes(_main_tests(run, _test_files(run)).outcomes, project_id)


def _on_commit(config: HarnessConfig, project_id: str) -> Evaluation:
    """Main itself at `config.main_ref`, built, with nothing submitted to it."""
    context = EvaluationContext(f"main-{project_id}", "", datetime.now(UTC))
    run = Evaluation(config, Submission("", {}, context))
    _main(run)
    root = run.root
    run.project, run.spec = load_project(root, project_id), load_spec(root, project_id)
    if config.evidence_script is None:
        assert run.base is not None and run.scoring is not None
        _fresh_work(run)
        run.image = ensure_image(root)
        ensure_built(run.base, run.image, sandbox_limits(run.scoring.limits))
    return run


def _main(run: Evaluation) -> None:
    """Main's commit, its clone and the owner's scoring settings there."""
    run.main_commit = resolve_main(run.config.repo, run.config.main_ref)
    run.base = ensure_clone(run.config.repo, run.main_commit, run.config.cache)
    root = run.base.repo
    run.scoring = (
        parse_scoring(
            load_validated(run.config.scoring_override, root / "schemas", "scoring.schema.json")
        )
        if run.config.scoring_override
        else load_scoring(root)
    )
    run.scoring = replace(run.scoring, limits=replace(run.scoring.limits, cores=run.config.cores))


def _intake(run: Evaluation) -> None:
    patch_text, data = run.submission.patch, run.submission.manifest
    _main(run)
    root = run.root

    def intake() -> None:
        run.manifest = parse_manifest(data, root / "schemas")
        run.project = load_project(root, run.manifest.project)
        check_safety(parse_patch(patch_text))

    run.gates.run("intake", intake)
    assert run.manifest is not None
    run.spec = load_spec(root, run.manifest.project)


def _bench_files(root: Path, project: Project) -> dict[str, Benchmark]:
    paths = sorted((root / project.tool_dir / "bench").glob("*.yaml"))
    return {str(p.relative_to(root)): load_benchmark(root, str(p.relative_to(root))) for p in paths}


def _static_gates(run: Evaluation) -> None:
    assert run.manifest and run.project and run.scoring
    manifest, project, scoring = run.manifest, run.project, run.scoring

    def rebase() -> None:
        run.candidate = build_candidate(
            run.config.repo,
            run.config.work / "candidate",
            run.main_commit,
            manifest.base_commit,
            run.submission.patch,
        )
        run.patch = parse_patch(run.candidate.diff)
        check_safety(run.patch)
        if set(run.patch.touched_paths) != set(run.candidate.changed):
            raise HarnessError(
                ErrorCode.MINER_PATCH_UNSAFE, "The patch does not name the files it changes"
            )

    run.gates.run("rebase", rebase)
    assert run.patch is not None
    patch = run.patch

    def scope() -> None:
        check_scope(patch, project, Scope((f"{project.tool_dir}/**",)), scoring)

    run.gates.run("scope", scope)


def _tree(run: Evaluation, name: str, source: Path) -> Tree:
    assert run.base and run.scoring
    return Tree(name, source, run.base.node_modules, run.scoring.limits.disk_mb)


def _sandbox_gates(run: Evaluation, build_only: bool = False) -> None:
    """With `build_only`, the steps that build the tool and nothing after them."""
    _, project, scoring, _, base, candidate, patch = run.need()
    run.image = run.gates.run("image", lambda: ensure_image(base.repo))
    run.gates.run("base", lambda: ensure_built(base, run.image, sandbox_limits(scoring.limits)))
    source = copy_tree(base.repo, run.config.work / "trees/candidate")
    overlay(source, candidate.repo, patch.touched_paths)
    (source / ".harness").mkdir(exist_ok=True)
    (source / ".harness/changed.txt").write_text("\n".join(patch.touched_paths) + "\n")
    crates_changed = any("/crates/" in path for path in patch.touched_paths)
    crates = crate_names(source / project.tool_dir)
    # The shell is protected, so main's build of it, already in every served tree, is the
    # candidate's too.
    steps = candidate_steps(
        run.tool, crates, crates_changed, DOCKER_PATHS, shell=False, related=patch.touched_paths
    )
    if build_only:
        steps = [step for step in steps if step.code == ErrorCode.MINER_BUILD]
    elif not run.config.unit_tests:
        # The submission's own unit tests decide nothing, so only its miner's check runs them.
        steps = [step for step in steps if step.code != ErrorCode.MINER_UNIT_TESTS]
    run.budget = TimeBudget(scoring.limits.submission_seconds)
    tree = _tree(run, "repo", source)
    run.build = build_candidate_tree(
        tree, run.image, scoring.limits, steps, run.gates, run.config.work / "artifacts",
        tool=run.tool, owner=run.owner, budget=run.budget,
    )  # fmt: skip
    if build_only:
        return
    run.base_metrics = tool_metrics(base.metrics(), run.tool)
    run.candidate_metrics = tool_metrics(run.build.metrics, run.tool)
    run.gates.run(
        "ratchet",
        lambda: check_ratchet(run.base_metrics, run.candidate_metrics, scoring.ratchet),
    )
    run.gates.run("tests", lambda: _validation(run))
    if not run.config.merge_check:
        run.gates.run("speed", lambda: _speed(run))
    _benchmarks(run)


def _scripted_gates(run: Evaluation) -> None:
    """The gates of a scripted evaluation: no sandbox stage runs, and the validation outcomes of
    main and of the candidate come from the markers in their trees."""
    _, project, _, spec, base, candidate, _ = run.need()
    script = run.scripted
    assert script is not None
    for name in SKIPPED_WHEN_SCRIPTED:
        run.gates.skip(name, "Scripted evidence")

    def tests() -> None:
        run.base_tests = script.outcomes(base.repo, project, spec)
        found = CodeResult(script.outcomes(candidate.repo, project, spec), {})
        _judge(run, found, lambda files: found)

    run.gates.run("tests", tests)
    run.gates.skip("benchmarks", "Scripted evidence")


def _built_candidate(run: Evaluation, name: str, *, cargo: bool = False) -> Path:
    """The candidate's source with its build output laid over it, as the tool's tests and
    benchmarks need it. The vendored crates stay out unless `cargo` asks for them."""
    assert run.build is not None
    without = frozenset() if cargo else frozenset({"vendor"})
    source = copy_tree(
        run.config.work / "trees/candidate", run.config.work / f"trees/{name}", without
    )
    shutil.copytree(run.build.artifacts, source, dirs_exist_ok=True)
    return source


def _on_main(run: Evaluation, files: list[str], **options: Any) -> CodeResult:
    """Test files of the project run on main, in a container of their own."""
    assert run.project and run.scoring and run.spec and run.base
    source = copy_tree(
        run.base.repo, run.config.work / "trees/validation-base", frozenset({"vendor"})
    )
    tree = _tree(run, "repo", source)
    limits = run.scoring.limits
    return run_validation(
        tree, run.image, limits, run.project, run.spec, files, run.owner, **options
    )


def _test_files(run: Evaluation) -> list[str]:
    """The project's validation tests, and its speed tests, which run and must pass with them."""
    assert run.project and run.base
    root = run.base.repo
    return validation_files(root, run.project) + speed_test_file(root, run.project.id)


def _main_tests(run: Evaluation, files: list[str]) -> CodeResult:
    """Main's own result for the project's validation tests, kept per commit: run in a container
    of their own when none is kept."""
    assert run.project and run.scoring and run.base
    project, limits, base = run.project, run.scoring.limits, run.base

    def produce() -> CodeResult:
        result = _on_main(run, files)
        if not (files and result.ran):
            return result
        if run.config.merge_check:
            return result
        # Every submission on this main is compared with these readings, so one that caught a slow
        # moment would cost each of them a measurement.
        again = _on_main(run, files, bad_input=(), backwards=True)
        return replace(result, speeds=quicker(result.speeds, again.speeds))

    return base_outcomes(
        base.directory, project.id, run.image, files, limits.step_seconds["validation"], produce
    )


def _validation(run: Evaluation) -> None:
    """The project's validation tests on main and on the candidate, each in its own container.
    Main's outcomes are kept per commit, so most evaluations run only the candidate's.

    The bad-input tests try every command of the tool, which takes longer than all others together.
    An evaluation tries the commands of the features the change touches; the merge check, which a
    change passes before it reaches main, tries all."""
    _, project, scoring, spec, _, _, patch = run.need()
    limits = scoring.limits
    bad_input = (
        None
        if run.config.merge_check
        else touched_commands(spec, project.tool_dir, patch.touched_paths)
    )
    files = _test_files(run)

    def on_candidate(chosen: list[str], name: str) -> CodeResult:
        tree = _tree(run, "repo", _built_candidate(run, name))
        return run_validation(
            tree, run.image, limits, project, spec, chosen, run.owner,
            budget=run.budget, bad_input=bad_input,
        )  # fmt: skip

    run.base_code = _main_tests(run, files)
    run.base_tests = run.base_code.outcomes
    found = on_candidate(files, "validation")
    if files and not found.ran:
        _did_not_run(found, limits.step_seconds["validation"])
    _judge(run, found, lambda again: on_candidate(again, "validation-again"))


def _speed(run: Evaluation) -> None:
    """Compares the processor time of the tool's commands with main's. What differs in the one run
    each had is measured again, several times on both, and only that counts. A slower command is
    reported and costs nothing: a complete feature or a safer one may have more to do. So only a
    miner's own check looks for slower ones."""
    _, project, scoring, spec, base, _, _ = run.need()
    assert run.base_code is not None and run.code is not None
    settings, p_value = scoring.perf.commands, scoring.perf.max_p_value
    before, after = run.base_code.speeds, run.code.speeds
    slowdowns = run.config.unit_tests
    if run.config.unit_tests:
        settings = own_check(settings)
    gains = suspects(before, after, settings, slowdowns=False)
    commands = suspects(before, after, settings, slowdowns=slowdowns)
    if not commands:
        return
    on_main = copy_tree(base.repo, run.config.work / "trees/speed-base", frozenset({"vendor"}))
    trees = (_tree(run, "base", on_main), _tree(run, "cand", _built_candidate(run, "speed")))
    tests = telling_tests(before, after, commands)

    def worth(on_base: list[dict[str, float]], on_candidate: list[dict[str, float]]) -> bool:
        return still_suspected(on_base, on_candidate, commands, settings, slowdowns=slowdowns)

    def narrow(
        on_base: list[dict[str, float]], on_candidate: list[dict[str, float]]
    ) -> list[TestKey]:
        nonlocal commands
        asked = commands
        commands = left_to_confirm(on_base, on_candidate, commands, settings, slowdowns=slowdowns)
        unchanged = set(asked) - set(commands)
        note_unchanged(base.directory, project.id, run.image, unchanged, after)
        return telling_tests(before, after, commands)

    runs = measure_again(trees, run.image, scoring, project, spec, tests, worth, run.owner, narrow)
    enough = len(runs[0]) >= ENOUGH_RUNS
    run.speed = judged(*runs, commands, settings, p_value, gains) if enough else []


def _did_not_run(found: CodeResult, limit: int) -> NoReturn:
    if found.timed_out:
        raise HarnessError(
            ErrorCode.MINER_TIMEOUT, f"Validation tests ran over {limit} seconds:\n{found.log}"
        )
    if found.fault is not None:
        raise HarnessError(
            ErrorCode.MINER_RESOURCE_LIMIT, f"The validation tests {found.fault}:\n{found.log}"
        )
    raise HarnessError(ErrorCode.MINER_TESTS, f"The validation tests did not run:\n{found.log}")


def _judge(run: Evaluation, found: CodeResult, rerun: Callable[[list[str]], CodeResult]) -> None:
    """Holds the candidate's validation run to main's: every test that passes on main must still
    pass."""
    run.code, run.flaky, failing = confirm_kept(run.base_tests, found, rerun)
    if failing:
        raise kept_failure(failing, run.code)


def _project_benchmarks(run: Evaluation) -> dict[str, Benchmark]:
    _, project, _, _, base, _, _ = run.need()
    return _bench_files(base.repo, project)


def _inputs_for(run: Evaluation, benchmark: Benchmark) -> tuple[list[str], list[Mount]]:
    _, project, scoring, _, base, _, _ = run.need()
    if benchmark.inputs_set is None:
        return [], []
    count = scoring.perf.inputs_per_benchmark * benchmark.inputs_per_run
    hidden = run.config.bench_inputs
    if hidden is not None and (hidden / project.id / benchmark.inputs_set).is_dir():
        chosen = choose_inputs(hidden / project.id / benchmark.inputs_set, run.main_commit, count)
        return [f"/inputs/{p.relative_to(hidden)}" for p in chosen], [Mount(hidden, "/inputs")]
    fixtures = base.repo / "product/fixtures" / project.id
    chosen = choose_inputs(fixtures, run.main_commit, count)
    return [f"/w/base/{p.relative_to(base.repo)}" for p in chosen], []


def _benchmarks(run: Evaluation) -> None:
    _, _, scoring, _, base, _, _ = run.need()
    benchmarks = _project_benchmarks(run)
    if not benchmarks or not run.config.run_benchmarks:
        run.gates.skip("benchmarks", "No benchmarks" if not benchmarks else "Turned off")
        return
    base_tree = _tree(
        run, "base", serving_tree(base, run.config.work / "trees/bench-base", None, {}, cargo=True)
    )
    cand_tree = _tree(run, "cand", _built_candidate(run, "bench-candidate", cargo=True))

    def measure() -> None:
        regressions: list[str] = []
        mounts = [m for b in benchmarks.values() for m in _inputs_for(run, b)[1]][:1]
        trees = (base_tree, cand_tree)
        harness = harness_source(run.config.cache)
        with bench_session(
            run.image, trees, run.tool, scoring, mounts, harness,
            owner=run.owner, budget=run.budget,
        ) as session:  # fmt: skip
            for path, benchmark in benchmarks.items():
                inputs, _ = _inputs_for(run, benchmark)
                try:
                    rows = [m.report(scoring.perf) for m in session.run(benchmark, inputs)]
                except BenchmarkError as failure:
                    if failure.side == "candidate":
                        regressions.append(f"{path}: {failure}")
                    if session.ended:
                        break
                    continue
                run.benchmarks += rows
                run.measured[path] = rows
                regressions += _regressions(path, rows, scoring)
        if regressions:
            raise HarnessError(ErrorCode.MINER_REGRESSION, "\n".join(regressions))

    run.gates.run("benchmarks", measure)


def _regressions(path: str, rows: list[dict[str, Any]], scoring: Scoring) -> list[str]:
    tolerance = scoring.perf.regression_tolerance
    return [
        f"{path} {row['metric']} on {row['input']}: {1 / row['ratio']:.2f}x worse than main"
        for row in rows
        if row["ratio"] < 1 / (1 + tolerance) and row["significant"]
    ]


def _speedups(run: Evaluation) -> list[dict[str, Any]]:
    """The spec's performance targets that the change makes significantly faster, with the value
    of each: the geometric mean of its speed rows, when every one of them is significant."""
    _, _, scoring, spec, _, _, _ = run.need()
    found = []
    for path, rows in sorted(run.measured.items()):
        target = spec.perf_target(path)
        speed = [
            r for r in rows if r["metric"] in ("seconds", "fuel") or r["metric"].endswith(" ms")
        ]
        if target is None or not speed or not all(r["significant"] for r in speed):
            continue
        speedup = geometric_mean([r["ratio"] for r in speed])
        if speedup >= scoring.perf.min_speedup:
            found.append(
                {
                    "benchmark": path,
                    "speedup": round(speedup, 4),
                    "value": round(perf_value(speedup, target.usage_weight, scoring), 4),
                }
            )
    return found


def _maintenance(run: Evaluation) -> dict[str, Any] | None:
    """What the change tidies by the metrics: duplicated lines removed and baseline entries
    cleared. None when it tidies nothing."""
    scoring = run.need()[2]
    base, candidate = run.base_metrics, run.candidate_metrics
    removed = base.get("duplicated_lines", 0) - candidate.get("duplicated_lines", 0)
    cleared = base.get("baseline_entries", 0) - candidate.get("baseline_entries", 0)
    value = maintenance_value(removed, cleared, scoring)
    if value <= 0:
        return None
    return {
        "duplicated_lines_removed": max(0, removed),
        "baseline_entries_cleared": max(0, cleared),
        "value": round(value, 4),
    }


TEST_SOURCE = re.compile(r"^tools/[^/]+/(?:src/.*\.test\.tsx?|tests/.*|bench/.*)$")
"""The files structure.yaml gives a test's or a benchmark's role. A folder or a file anywhere else
may carry the word in its name and holds the tool's code all the same."""


def compared_source(path: str) -> bool:
    """Copy detection compares source code only: tests and stylesheets are mostly shared boilerplate."""
    generated = {"node_modules", "dist", "pkg", "target"} & set(path.split("/"))
    return path.endswith((".ts", ".tsx", ".rs")) and not TEST_SOURCE.match(path) and not generated


def _main_fingerprints(run: Evaluation) -> frozenset[int]:
    _, project, _, _, base, _, _ = run.need()
    return _tree_fingerprints(base.repo, project.tool_dir)


@lru_cache(maxsize=32)
def _tree_fingerprints(repo: Path, tool_dir: str) -> frozenset[int]:
    """Those of a project's source in a base's clone, which never changes. Every submission of a
    round asks for the same ones."""
    files = [p for p in (repo / tool_dir).rglob("*") if p.is_file()]
    added = {
        str(p.relative_to(repo)): list(enumerate(p.read_text(errors="replace").splitlines(), 1))
        for p in files
        if compared_source(str(p.relative_to(repo)))
    }
    return fingerprint(added).hashes


def _fingerprints(run: Evaluation) -> Fingerprints:
    """What copies of the change are recognised by."""
    patch = run.need()[6]
    added = {path: lines for path, lines in patch.added_by_file().items() if compared_source(path)}
    return fingerprint(added, exclude=_main_fingerprints(run))


def _value(run: Evaluation) -> None:
    """What the change is worth: the features its validation tests newly complete, the bugs they
    newly fix, measured speedups and tidying, times quality and the copy multiplier."""
    _, project, scoring, spec, _, _, patch = run.need()
    assert run.code is not None
    metrics = run.build.metrics if run.build is not None else {}
    functions = metrics.get("function_complexity", {}).get(run.tool, [])
    base_items = acceptance_outcomes(run.base_tests, project.id)
    candidate_items = acceptance_outcomes(run.code.outcomes, project.id)
    evidence = Evidence(
        base_items,
        candidate_items,
        run.base_metrics,
        run.candidate_metrics,
        project.tool_dir,
        patch.changed_lines,
        changed_functions(functions, patch),
    )
    speedups = _speedups(run) + speedup_values(run.speed, spec, scoring)
    tidied = _maintenance(run)
    extra = sum(item["value"] for item in speedups) + (tidied["value"] if tidied else 0.0)
    alone = score(spec, scoring, scoring.quality, evidence, extra_value=extra)
    run.fingerprints = _fingerprints(run)
    sim_score, match_id, mult = 0.0, None, 1.0
    if should_check(alone.score, scoring.similarity):
        match = best_match(
            run.fingerprints, comparison_set(run.submission.context, scoring.similarity)
        )
        if match is not None:
            sim_score, match_id, mult = (
                match.score,
                match.comparison_id,
                multiplier(match.score, scoring.similarity),
            )
    final = score(spec, scoring, scoring.quality, evidence, extra_value=extra, multiplier=mult)
    criteria = {c.id for feature in spec.features for c in feature.criteria}
    run.report |= {
        "criteria": [
            item for item in newly_passing(base_items, candidate_items) if item in criteria
        ],
        "features": final.features,
        "bugs": final.bugs,
        "perf": speedups,
        "quality": {
            "factor": final.quality,
            "components": final.components,
            "details": final.details,
        },
        "similarity": {
            "score": round(sim_score, 4),
            "multiplier": round(mult, 4),
            "match": match_id,
        },
        "raw_value": final.raw_value,
        "value": final.value,
        "submission_score": final.score,
    }
    if tidied is not None:
        run.report["maintenance"] = tidied
    # Before what a copy loses, which its miner cannot know of. `evaluate` judges the claim.
    run.report["claim"] = {
        "score": claimed(run.submission.manifest),
        "measured": alone.score,
        "judged": False,
    }


def _use_main(
    run: Evaluation,
    met: frozenset[str],
    only: frozenset[TestKey] | None,
    changed: Changed | None = None,
    known: frozenset[TestKey] = frozenset(),
) -> InterfaceRun:
    """The interface check on main as it is: all of it, only the tests in `only`, or what a winner
    that `changed` something is checked for, without the tests in `known`."""
    assert run.project and run.scoring and run.spec and run.base
    source = serving_tree(run.base, run.config.work / "trees/interface-base", None, {})
    tree = _tree(run, "repo", source)
    return interface_run(
        tree,
        run.image,
        run.scoring.limits,
        run.project,
        run.spec,
        met,
        run.owner,
        only,
        changed,
        known,
    )


def _main_interface_run(
    run: Evaluation,
    met: frozenset[str],
    only: frozenset[TestKey] | None,
    changed: Changed | None = None,
    known: frozenset[TestKey] = frozenset(),
) -> InterfaceRun:
    """Main's own interface run: the whole one kept for this commit and project, or else a new one
    (`_use_main`). Only a whole run is kept. Raises when it gave no result."""
    assert run.project and run.scoring and run.base
    base = run.base
    kept = kept_run(run.config.cache, base.commit, run.project.id)
    found = load_run(kept)
    if found is not None:
        return found
    found = _use_main(run, met, only, changed, known)
    if only is None and changed is None and is_baseline(found):
        save_run(kept, found)
    if is_baseline(found):
        return found
    limit = run.scoring.limits.step_seconds["interface"]
    why = (
        f"ran over {limit} seconds"
        if found.timed_out
        else "ended before any test ran"
        if found.ran
        else "did not run"
    )
    raise HarnessError(
        ErrorCode.VALIDATOR_BASE_BROKEN,
        f"The interface check {why} on main {base.commit[:9]} itself, so there is nothing to "
        f"compare with:\n{found.log}",
    )


def _interface_verdict(run: Evaluation) -> Verdict:
    """The winner check's browser run in the sandbox. It checks what the winner's change can have
    broken (`changed_by`); the daily check of staging uses everything (`interface_problems`)."""
    _, project, scoring, spec, base, _, patch = run.need()
    assert run.build is not None and run.code is not None
    before, met = run.passing(run.base_tests), run.passing(run.code.outcomes)
    source = serving_tree(base, run.config.work / "trees/interface", run.build.artifacts, {})
    tree = _tree(run, "repo", source)
    changed = changed_by(spec, project, patch.touched_paths, met - before)
    known = known_failures(run.config.cache, project.id)

    def used(
        only: frozenset[TestKey] | None = None, changed: Changed | None = None
    ) -> InterfaceRun:
        return interface_run(
            tree, run.image, scoring.limits, project, spec, met, run.owner, only, changed, known
        )

    def on_main(only: frozenset[TestKey] | None) -> InterfaceRun:
        whole = changed if only is None else None
        found = _main_interface_run(run, before, only, whole, known)
        keep_known_failures(run.config.cache, project.id, known | _with(found, "failed"))
        return found

    found = used(changed=changed)
    if not found.ran:
        raise HarnessError(
            ErrorCode.VALIDATOR_DOCKER, f"The interface check did not run:\n{found.log}"
        )
    return verdict(
        _new_problems(
            found,
            used,
            on_main,
            needs_session=bool(met),
            limit=scoring.limits.step_seconds["interface"],
        ),
        scoring,
    )


def _new_problems(
    found: InterfaceRun,
    used: Callable[[frozenset[TestKey]], InterfaceRun],
    earlier: Callable[[frozenset[TestKey] | None], InterfaceRun],
    *,
    needs_session: bool,
    limit: int,
) -> list[Issue]:
    """What fails in `found` and did not on the earlier commit, which runs only the tests with a
    problem in `found`, and none when it has none. What passes there, and an
    accessibility finding that is not there, runs once more on the newer one, so that a slow moment
    on this machine is no problem of the tool. A security finding is noted
    with the test that ran when it came, which need not be the one that caused it. So a new one only
    counts once the earlier commit has run everything `found` did."""

    def issues(before: InterfaceRun) -> list[Issue]:
        return winner_issues(before, found, needs_session=needs_session, limit=limit)

    if not issues(InterfaceRun({}, {}, [], [])):
        return []
    before = earlier(_to_compare(found))
    if any(issue.kind == "security" for issue in issues(before)):
        before = earlier(None)
    broken = _with(found, "failed") - _with(before, "failed")
    unclear = axe_pairs(found.axe) - axe_pairs(before.axe)
    if unclear:
        broken |= {key for key in found.outcomes if key[0] == ACCESSIBILITY_SPEC}
    if broken and not found.timed_out:
        again = used(broken)
        works = broken & _with(again, "passed")
        outcomes = found.outcomes | dict.fromkeys(works, "passed")
        found = replace(found, outcomes=outcomes, axe=again.axe if unclear else found.axe)
    return issues(before)


def _with(found: InterfaceRun, outcome: str) -> frozenset[TestKey]:
    return frozenset(key for key, each in found.outcomes.items() if each == outcome)


def _to_compare(found: InterfaceRun) -> frozenset[TestKey]:
    """The tests of `found` with a problem: a failure, or a security or accessibility finding."""
    noted = {entry["test"] for entry in found.security}
    unclear = bool(axe_pairs(found.axe))
    return _with(found, "failed") | {
        key
        for key in found.outcomes
        if key[1] in noted or (unclear and key[0] == ACCESSIBILITY_SPEC)
    }


def interface_problems(config: HarnessConfig, project_id: str, before: str | None) -> list[Issue]:
    """The whole interface check of a browser tool on main at `config.main_ref`: every control and
    shortcut, in every browser and on the phone. What fails there and did not at the commit
    `before`, or nothing without one. Raises HarnessError when it could not run."""
    if config.evidence_script is not None:
        return []
    run = _on_commit(config, project_id)
    assert run.project is not None and run.scoring is not None
    if run.project.native:
        return []
    files = _test_files(run)
    met = run.passing(_main_tests(run, files).outcomes)

    def earlier(only: frozenset[TestKey] | None) -> InterfaceRun:
        if before is None:
            return found
        old = _on_commit(replace(config, main_ref=before, work=config.work / "before"), project_id)
        return _main_interface_run(
            old, old.passing(_main_tests(old, _test_files(old)).outcomes), only
        )

    found = _main_interface_run(run, met, None)
    keep_known_failures(config.cache, project_id, _with(found, "failed"))
    return _new_problems(
        found,
        lambda only: _use_main(run, met, only),
        earlier,
        needs_session=before is not None and bool(met),
        limit=run.scoring.limits.step_seconds["interface"],
    )


def _security_review(run: Evaluation) -> list[Issue]:
    """The AI security review of the winner's change, the last step of the winner check, run only
    once everything else in the check passed. Its high and critical findings are its issues. The
    whole review goes to REVIEW_FILE beside the report, whose schema main fixes. A model that
    cannot be reached, or gives no valid reply even for a known clean change, means the check
    could not run."""
    model, base, candidate = run.config.model, run.need()[4], run.need()[5]
    if model is None or not model.configured:
        return []
    rubric = (base.repo / RUBRIC).read_text()
    try:
        review = review_change(
            direct_client(model), candidate.diff, rubric, files_in(candidate.repo)
        )
    except ValueError as error:
        raise HarnessError(ErrorCode.VALIDATOR_MODEL, str(error)) from error
    record = {"model": model.label, "main_commit": run.main_commit, **review.to_dict()}
    (run.config.work / REVIEW_FILE).write_text(json.dumps(record))
    return review_issues(review)


def _seed_rerun(run: Evaluation) -> list[Issue]:
    """The winner's newly passing validation tests run again, in a container of their own, with a
    seed drawn now instead of the tests' public one: a test that then fails is an issue, as the
    tool returned results prepared for the public inputs (`seed_issues`)."""
    _, project, scoring, spec, _, _, _ = run.need()
    assert run.code is not None
    seed, limits = fresh_seed(), scoring.limits

    def again(files: list[str]) -> CodeResult:
        tree = _tree(run, "repo", _built_candidate(run, "validation-seed"))
        return run_validation(tree, run.image, limits, project, spec, files, run.owner, seed)

    tests = newly_passing_tests(run.base_tests, run.code.outcomes)
    return seed_issues(tests, seed, again, limits.step_seconds["validation"])


def _damaged_files(run: Evaluation) -> list[Issue]:
    """The damaged-file tests on the winner, in a container of their own, and on main when the winner
    fails one, whose outcomes are kept per commit: one that only the winner fails, twice, is an issue
    (`damaged_issues`)."""
    _, project, scoring, spec, base, _, _ = run.need()
    files = damaged_file_tests(base.repo, project)
    if not files:
        return []

    def on_winner() -> CodeResult:
        tree = _tree(run, "repo", _built_candidate(run, "damaged"))
        return run_validation(tree, run.image, scoring.limits, project, spec, files, run.owner)

    kept = kept_damaged(run.config.cache, base.commit, project.id)
    return damaged_issues(on_winner, lambda: damaged_on_base(kept, lambda: _on_main(run, files)))


def _winner_check(run: Evaluation) -> None:
    """The owner's check of a round's winner before it merges. A winner with an issue fails with
    MINER_WINNER_CHECK and the report says what its worst issue costs; a check that could not run
    is the coordinator's fault and says nothing about the winner."""
    scoring, candidate = run.need()[2], run.need()[5]
    if run.config.evidence_script is not None:
        severity = winner_issue(candidate.diff)
        issues = [Issue(severity, "scripted", "the change asks for this issue")] if severity else []
        result = verdict(issues, scoring)
    else:
        result = _interface_verdict(run)
        if result.status == "passed":
            result = verdict(_seed_rerun(run), scoring)
        if result.status == "passed":
            result = verdict(_damaged_files(run), scoring)
    if result.status == "passed":
        result = verdict(_security_review(run), scoring)
    run.report["winner_check"] = result.to_dict()
    if result.status == "failed":
        lines = [f"{issue.severity}: {issue.kind}: {issue.detail}" for issue in result.issues]
        raise HarnessError(
            ErrorCode.MINER_WINNER_CHECK, "The winner check found:\n" + "\n".join(lines[:20])
        )


def _test_rows(run: Evaluation) -> list[dict[str, Any]]:
    spec = run.spec
    if spec is None or run.code is None:
        return []
    rows = test_rows(run.base_tests, run.code, run.flaky, set(spec.items()))
    for row in rows:
        if "error" in row:
            row["error"] = row["error"][-ERROR_KEPT:]
    return rows


def _speed_rows(run: Evaluation) -> list[dict[str, Any]]:
    if not run.speed or run.scoring is None:
        return []
    return [change.row(run.scoring.perf.max_p_value) for change in run.speed]


def _finish(run: Evaluation, error: HarnessError | None, started: str) -> dict[str, Any]:
    manifest_data = run.submission.manifest
    report: dict[str, Any] = {
        "schema_version": 2,
        "submission": {
            "id": run.submission.context.submission_id,
            "project": str(manifest_data.get("project", "")),
            "base_commit": str(manifest_data.get("base_commit", "0000000")),
            "main_commit": run.main_commit or "0000000",
            "patch_sha256": sha256(run.submission.patch),
            "manifest_sha256": sha256(json.dumps(manifest_data, sort_keys=True)),
        },
        "harness": {
            "version": HARNESS_VERSION,
            "image": run.image or "none",
            "mode": run.config.mode,
        },
        "status": status_of(error),
        "error": error_block(error),
        "gates": run.gates.entries,
        "tests": _test_rows(run),
        "benchmarks": run.benchmarks + _speed_rows(run),
        "metrics": {"base": run.base_metrics, "candidate": run.candidate_metrics},
        "value": 0.0,
        "submission_score": 0.0,
        "started_at": started,
        "finished_at": now(),
    } | dict(run.report)
    if run.candidate is not None:
        report["submission"]["candidate_commit"] = run.candidate.commit
    if not re.fullmatch(r"[0-9a-f]{7,40}", report["submission"]["base_commit"]):
        report["submission"]["base_commit"] = "0000000"
    if error is not None:
        report["value"], report["submission_score"] = 0.0, 0.0
    if run.fingerprints is not None:
        report["fingerprints"] = sorted(run.fingerprints.hashes)
    schema_dir = run.base.repo / "schemas" if run.base else run.config.repo / "schemas"
    # An evaluation that fails before main is cloned has only the configured repository, which
    # is bare on a validator and the coordinator: there is no schema to hold its report to.
    problems = check_report(report, schema_dir) if (schema_dir / REPORT_SCHEMA).is_file() else []
    if problems:
        report["status"] = "error"
        report["error"] = {
            "code": ErrorCode.VALIDATOR_INTERNAL.value,
            "message": "Invalid report: " + "; ".join(problems[:5]),
        }
    return report
