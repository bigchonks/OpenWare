import json
import os
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, cast

from suite_harness.bench.inputs import choose_inputs
from suite_harness.bench.runner import BenchmarkError
from suite_harness.bench.session import bench_session
from suite_harness.claims.agent_job import agent_job, harness_source, model_network, run_agent
from suite_harness.claims.evaluate import ClaimResult, Evidence, evaluate_claims, tests_prove_change
from suite_harness.claims.scripted import ScriptedEvidence
from suite_harness.config import HarnessConfig
from suite_harness.gates.build import (
    DOCKER_PATHS,
    VITEST_FLAGS,
    BuildOutput,
    build_candidate_tree,
    candidate_steps,
    crate_names,
    sandbox_limits,
)
from suite_harness.gates.playwright_report import test_outcomes
from suite_harness.gates.ratchet import check_ratchet, tool_metrics
from suite_harness.gates.record import GateLog
from suite_harness.gates.scope import ClaimInputs, check_claims, check_scope, claim_scope
from suite_harness.gates.verify import (
    ACCESSIBILITY_SPEC,
    BrowserRun,
    check_accessibility,
    check_merged_suite,
    check_regressions,
    run_browser_tests,
    serving_tree,
)
from suite_harness.locking import exclusive
from suite_harness.model.connect import direct_client
from suite_harness.patch import Patch, check_safety, parse_patch
from suite_harness.quality import Review, components, quality_factor, review
from suite_harness.report import (
    HARNESS_VERSION,
    REPORT_SCHEMA,
    check_report,
    error_block,
    now,
    sha256,
    status_of,
)
from suite_harness.sandbox.base import BaseWorkspace, ensure_built, ensure_clone
from suite_harness.sandbox.docker import Container, Mount, StepResult, owner_of, remove_owned
from suite_harness.sandbox.image import ensure_image
from suite_harness.sandbox.trees import Tree, copy_tree, overlay
from suite_harness.scoring import inflated, submission_score, submission_value
from suite_harness.similarity.fingerprint import Fingerprints, fingerprint
from suite_harness.similarity.verdict import (
    best_match,
    comparison_set,
    multiplier,
    should_check,
)
from suite_harness.workspace import Candidate, build_candidate, resolve_main
from suite_shared.benchmark import Benchmark, load_benchmark
from suite_shared.context import EvaluationContext
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.manifest import FeatureClaim, Manifest, PerfClaim, parse_manifest
from suite_shared.projects import Project, load_project
from suite_shared.schemas import load_validated
from suite_shared.scoring import Scoring, load_scoring, parse_scoring
from suite_shared.spec import Criterion, Spec, load_spec

SANDBOX_GATES = ("image", "base", "build", "ratchet", "tests", "accessibility", "benchmarks")
VITEST_BASE = "pnpm --filter @tools/{tool} exec vitest run {files} " + VITEST_FLAGS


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
    evidence: Evidence = field(default_factory=Evidence)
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
    claims: list[ClaimResult] = field(default_factory=list)
    benchmarks: list[dict[str, Any]] = field(default_factory=list)
    fingerprints: Fingerprints | None = None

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


def evaluate(config: HarnessConfig, submission: Submission) -> dict[str, Any]:
    """Runs every gate and check on one submission and returns its score report."""
    run = Evaluation(config, submission)
    started = now()
    error: HarnessError | None = None
    if config.evidence_script is None:
        # What an evaluation that was killed in this work directory left running.
        remove_owned(run.owner)
    if config.work.exists():
        shutil.rmtree(config.work)
    config.work.mkdir(parents=True)
    try:
        _intake(run)
        _static_gates(run)
        if config.evidence_script is None:
            _sandbox_gates(run)
        else:
            for name in SANDBOX_GATES:
                run.gates.skip(name, "Scripted evidence")
        if not (config.screen_only or config.merge_check):
            _claims(run)
            _value(run)
    except HarnessError as failure:
        error = failure
    except Exception as failure:
        error = HarnessError(ErrorCode.VALIDATOR_INTERNAL, f"{type(failure).__name__}: {failure}")
    return _finish(run, error, started)


def _intake(run: Evaluation) -> None:
    patch_text, data = run.submission.patch, run.submission.manifest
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
    limit = run.scoring.limits.patch_kb * 1024

    def intake() -> None:
        if len(patch_text.encode()) > limit:
            raise HarnessError(
                ErrorCode.MINER_PATCH_TOO_LARGE, f"The patch is over {limit // 1024} KB"
            )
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
    assert run.manifest and run.project and run.scoring and run.spec and run.base
    manifest, project, scoring, spec, base = (
        run.manifest,
        run.project,
        run.scoring,
        run.spec,
        run.base,
    )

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

    run.gates.run("rebase", rebase)
    assert run.patch is not None
    patch = run.patch

    def scope() -> None:
        check_claims(manifest, patch, scoring)
        inputs = ClaimInputs(spec, run.submission.context, _bench_files(base.repo, project))
        check_scope(patch, project, claim_scope(manifest, project, inputs), scoring)

    run.gates.run("scope", scope)


def _tree(run: Evaluation, name: str, source: Path) -> Tree:
    assert run.base and run.scoring
    return Tree(name, source, run.base.node_modules, run.scoring.limits.disk_mb)


def _sandbox_gates(run: Evaluation) -> None:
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
    steps = candidate_steps(run.tool, crates, crates_changed, DOCKER_PATHS, shell=False)
    tree = _tree(run, "repo", source)
    run.build = build_candidate_tree(
        tree, run.image, scoring.limits, steps, run.gates, run.config.work / "artifacts",
        tool=run.tool, owner=run.owner,
    )  # fmt: skip
    if run.config.screen_only:
        return
    run.evidence.base_metrics = tool_metrics(base.metrics(), run.tool)
    run.evidence.candidate_metrics = tool_metrics(run.build.metrics, run.tool)
    run.gates.run(
        "ratchet",
        lambda: check_ratchet(
            run.evidence.base_metrics, run.evidence.candidate_metrics, scoring.ratchet
        ),
    )
    _browser_gates(run)
    _benchmarks(run)


def _regression_files(root: Path, project: Project) -> list[str]:
    specs = sorted((root / project.tool_dir / "tests/e2e").glob("*/*.spec.ts"))
    return [str(p.relative_to(root)) for p in specs] + [ACCESSIBILITY_SPEC]


def _cached_browser_run(cache: Path, files: list[str]) -> BrowserRun | None:
    """Main's results kept in `cache` for exactly `files`. None when there are none, or the
    file cannot be read."""
    try:
        data = json.loads(cache.read_text())
        if data["files"] != files:
            return None
        return BrowserRun(data["outcomes"], data["axe"], None, StepResult(0, "cached"))
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _base_browser_run(run: Evaluation, files: list[str]) -> BrowserRun:
    """Main's own results for its tests, cached per commit and project. Evaluations that share
    the cache wait for the one that runs them.

    Only a run that reached its end is a result. One stopped at the time limit, or one whose
    runner left no test results, would read as every test failing on main, which lets a change
    break any of them and counts each accessibility violation main already has as new: it fails
    the evaluation as the validator's fault and is not kept.
    """
    _, project, scoring, _, base, _, _ = run.need()
    cache = base.directory / f"browser-{project.id}.json"
    timeout = scoring.limits.step_seconds["e2e"]
    with exclusive(base.directory / f"browser-{project.id}.lock"):
        kept = _cached_browser_run(cache, files)
        if kept is not None:
            return kept
        source = serving_tree(base, run.config.work / "trees/base-serve", None, {})
        result = run_browser_tests(
            _tree(run, "repo", source), run.image, scoring.limits, files, run.tool, timeout,
            owner=run.owner,
        )  # fmt: skip
        if result.step.timed_out:
            raise HarnessError(
                ErrorCode.VALIDATOR_BASE_BROKEN,
                f"Main's own browser tests ran over {timeout} seconds on {base.commit[:9]}",
            )
        if not test_outcomes(result.report):
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER,
                f"Main's own browser tests left no results on {base.commit[:9]}:\n{result.log}",
            )
        data = {"files": files, "outcomes": result.outcomes, "axe": result.axe}
        temporary = cache.with_name(f".{cache.name}.{os.getpid()}")
        temporary.write_text(json.dumps(data))
        temporary.replace(cache)
    return result


def _browser_gates(run: Evaluation) -> None:
    """Main's browser tests against the candidate. A merge check runs the merged result's whole suite."""
    _, project, scoring, _, base, candidate, _ = run.need()
    assert run.build is not None
    files = _regression_files(base.repo, project)
    timeout = scoring.limits.step_seconds["e2e"]
    artifacts = run.build.artifacts
    merge = run.config.merge_check
    suite = _regression_files(candidate.repo, project) if merge else files
    overlay = {f: candidate.repo / f for f in suite if f != ACCESSIBILITY_SPEC} if merge else {}

    def tests() -> tuple[BrowserRun, BrowserRun]:
        base_run = _base_browser_run(run, files)
        source = serving_tree(base, run.config.work / "trees/candidate-serve", artifacts, overlay)
        tree = _tree(run, "repo", source)
        candidate_run = run_browser_tests(
            tree, run.image, scoring.limits, suite, run.tool, timeout, owner=run.owner
        )
        check_regressions(base_run, candidate_run, timeout)
        if merge:
            check_merged_suite(base_run, candidate_run)
        return base_run, candidate_run

    base_run, candidate_run = run.gates.run("tests", tests)
    run.gates.run("accessibility", lambda: check_accessibility(base_run, candidate_run))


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
    manifest, _, scoring, _, base, _, _ = run.need()
    benchmarks = _project_benchmarks(run)
    if not benchmarks or not run.config.run_benchmarks:
        run.gates.skip("benchmarks", "No benchmarks" if not benchmarks else "Turned off")
        return
    assert run.build is not None
    candidate_source = copy_tree(
        run.config.work / "trees/candidate", run.config.work / "trees/bench-candidate"
    )
    shutil.copytree(run.build.artifacts, candidate_source, dirs_exist_ok=True)
    base_tree = _tree(
        run, "base", serving_tree(base, run.config.work / "trees/bench-base", None, {}, cargo=True)
    )
    cand_tree = _tree(run, "cand", candidate_source)
    claimed = {c.benchmark for c in manifest.claims if isinstance(c, PerfClaim)}

    def measure() -> None:
        regressions: list[str] = []
        mounts = [m for b in benchmarks.values() for m in _inputs_for(run, b)[1]][:1]
        trees = (base_tree, cand_tree)
        harness = harness_source(run.config.cache)
        with bench_session(
            run.image, trees, run.tool, scoring, mounts, harness, owner=run.owner
        ) as session:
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
                run.evidence.benchmarks[path] = rows
                regressions += _regressions(path, rows, scoring, path in claimed)
        if regressions:
            raise HarnessError(ErrorCode.MINER_REGRESSION, "\n".join(regressions))

    run.gates.run("benchmarks", measure)


def _regressions(
    path: str, rows: list[dict[str, Any]], scoring: Scoring, claimed: bool
) -> list[str]:
    tolerance = scoring.perf.regression_tolerance
    found = []
    for row in rows:
        worse = row["ratio"] < 1 / (1 + tolerance) and row["significant"]
        if worse:
            found.append(
                f"{path} {row['metric']} on {row['input']}: {1 / row['ratio']:.2f}x worse than main"
            )
    return found if not claimed or found else []


def _claim_test_runs(run: Evaluation) -> None:
    manifest, _, scoring, _, base, candidate, _ = run.need()
    assert run.build is not None
    tests = manifest.tests
    e2e = [t for t in tests if "/tests/e2e/" in t]
    unit = [t for t in tests if t not in e2e]
    files = {t: candidate.repo / t for t in tests}
    timeout = scoring.limits.step_seconds["claim_test"]
    for path in unit:
        run.evidence.tests[path] = {"base": "passed", "candidate": "passed"}
    if e2e:
        base_source = serving_tree(
            base, run.config.work / "trees/claims-base", None, {t: files[t] for t in e2e}
        )
        cand_source = serving_tree(
            base,
            run.config.work / "trees/claims-cand",
            run.build.artifacts,
            {t: files[t] for t in e2e},
        )
        on_base = run_browser_tests(
            _tree(run, "repo", base_source), run.image, scoring.limits, e2e, run.tool, timeout,
            owner=run.owner,
        )  # fmt: skip
        on_cand = run_browser_tests(
            _tree(run, "repo", cand_source), run.image, scoring.limits, e2e, run.tool, timeout,
            owner=run.owner,
        )  # fmt: skip
        for path in e2e:
            run.evidence.tests[path] = {
                "base": on_base.outcomes[path],
                "candidate": on_cand.outcomes[path],
            }
    if unit:
        outcomes = _unit_tests_on_base(run, unit, files, timeout)
        for path in unit:
            run.evidence.tests[path]["base"] = outcomes[path]


def _unit_tests_on_base(
    run: Evaluation, unit: list[str], files: dict[str, Path], timeout: int
) -> dict[str, str]:
    _, project, scoring, _, base, _, _ = run.need()
    source = copy_tree(base.repo, run.config.work / "trees/unit-base")
    for path in unit:
        (source / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(files[path], source / path)
    tree = _tree(run, "repo", source)
    outcomes: dict[str, str] = {}
    remaining = list(unit)
    while remaining:
        # A test that runs over its time takes the container with it; the tests after it get
        # a fresh one, so that each fails on main only by what it does itself.
        with Container(
            run.image, sandbox_limits(scoring.limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()],
            owner=run.owner,
        ) as box:  # fmt: skip
            copied = box.run(tree.copy_script(), timeout=600)
            if not copied.ok:
                raise HarnessError(
                    ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
                )
            while remaining and box.started:
                path = remaining.pop(0)
                relative = path.removeprefix(f"{project.tool_dir}/")
                script = f"cd {tree.path} && " + VITEST_BASE.format(tool=run.tool, files=relative)
                outcomes[path] = "passed" if box.run(script, timeout=timeout).ok else "failed"
    return outcomes


def _agent_criteria(run: Evaluation) -> list[Criterion]:
    """Open criteria of the features each claim would complete. A feature the claim cannot complete
    is worth nothing, so its criteria are not worth the browser agent's time."""
    manifest, _, _, spec, _, _, _ = run.need()
    met = set(run.submission.context.met_criteria)
    chosen: list[Criterion] = []
    for claim in manifest.claims:
        if not isinstance(claim, FeatureClaim) or not tests_prove_change(claim.tests, run.evidence):
            continue
        covered = set(claim.criteria) | met
        for criterion_id in claim.criteria:
            criterion, feature = spec.criterion(criterion_id), spec.feature_of(criterion_id)
            if (
                criterion
                and feature
                and criterion_id not in met
                and feature.completed(covered, met)
            ):
                chosen.append(criterion)
    return chosen


def _browser_agent(run: Evaluation) -> None:
    _, project, scoring, _, base, _, _ = run.need()
    assert run.build is not None
    criteria = _agent_criteria(run)
    if not criteria:
        run.gates.skip(
            "browser-agent", "No claim completes a feature with linked tests that prove the change"
        )
        return
    if not (run.config.run_agent and run.config.model.configured):
        run.gates.skip("browser-agent", "No model is configured, so no criterion can be verified")
        return
    source = serving_tree(base, run.config.work / "trees/agent", run.build.artifacts, {})
    tree = _tree(run, "repo", source)
    max_requests = len(criteria) * scoring.claims.agent_runs * (scoring.claims.agent_steps + 5)

    def agent() -> None:
        source = harness_source(run.config.cache)
        work = run.config.work / "agent"
        model = run.config.model
        proxied = model_network(run.image, model, max_requests, source, work, owner=run.owner)
        with proxied as (model_url, network):
            job = agent_job(
                criteria, run.tool, model_url, scoring, f"{tree.path}/product/fixtures/{project.id}"
            )
            run.evidence.agent = run_agent(
                run.image, tree, scoring, job, network, work, source, owner=run.owner
            )
        if all(r["verdict"] == "error" for runs in run.evidence.agent.values() for r in runs):
            raise HarnessError(
                ErrorCode.VALIDATOR_MODEL, "Every browser agent run failed to reach the model"
            )

    run.gates.run("browser-agent", agent)


def _scripted_claims(run: Evaluation, script: ScriptedEvidence) -> None:
    manifest = run.need()[0]
    run.gates.run(
        "claim-tests",
        lambda: run.evidence.tests.update({t: script.test(t) for t in manifest.tests}),
    )
    criteria = _agent_criteria(run)
    if not criteria:
        run.gates.skip(
            "browser-agent", "No claim completes a feature with linked tests that prove the change"
        )
        return
    run.gates.run(
        "browser-agent",
        lambda: run.evidence.agent.update({c.id: script.agent_runs(c.id) for c in criteria}),
    )


def _claims(run: Evaluation) -> None:
    manifest, _, scoring, spec, _, _, _ = run.need()
    if run.config.evidence_script is not None:
        _scripted_claims(run, ScriptedEvidence.load(run.config.evidence_script))
    else:
        run.gates.run("claim-tests", lambda: _claim_test_runs(run))
        _browser_agent(run)
    run.claims = evaluate_claims(manifest, spec, run.submission.context, scoring, run.evidence)


def compared_source(path: str) -> bool:
    """Copy detection compares source code only: tests and stylesheets are mostly shared boilerplate."""
    parts = path.split("/")
    is_test = "tests" in parts or ".test." in path or path.endswith(".spec.ts")
    generated = {"node_modules", "dist", "pkg", "target"} & set(parts)
    return path.endswith((".ts", ".tsx", ".rs")) and not is_test and not generated


def _main_fingerprints(run: Evaluation) -> frozenset[int]:
    _, project, _, _, base, _, _ = run.need()
    files = [p for p in (base.repo / project.tool_dir).rglob("*") if p.is_file()]
    added = {
        str(p.relative_to(base.repo)): list(
            enumerate(p.read_text(errors="replace").splitlines(), 1)
        )
        for p in files
        if compared_source(str(p.relative_to(base.repo)))
    }
    return fingerprint(added).hashes


def _value(run: Evaluation) -> None:
    _, _, scoring, spec, base, _, patch = run.need()
    claimed = sum(c.claimed for c in run.claims)
    verified = sum(c.value for c in run.claims)
    review_result = None
    if run.config.model.configured:
        manifest, candidate = run.need()[0], run.need()[5]
        criteria = manifest.criteria
        chat = direct_client(run.config.model)
        review_result = run.gates.run(
            "quality-review",
            lambda: review(chat, candidate.diff, spec, criteria, scoring.quality, base.repo),
        )
        parts = components(review_result, run.evidence.base_metrics, run.evidence.candidate_metrics)
    else:
        run.gates.skip("quality-review", "No model is configured; the review component counts as 1")
        parts = components(
            Review(1.0, 0, 0, []), run.evidence.base_metrics, run.evidence.candidate_metrics
        )
    quality = quality_factor(parts, scoring.quality)
    run.report["quality"] = {"factor": quality, "components": parts}
    if review_result is not None:
        run.report["quality"]["review"] = {
            "runs": review_result.runs,
            "unrelated_hunks": review_result.unrelated,
        }
    added = {path: lines for path, lines in patch.added_by_file().items() if compared_source(path)}
    run.fingerprints = fingerprint(added, exclude=_main_fingerprints(run))
    before = submission_score(submission_value(verified, quality, 1.0), scoring)
    sim_score, match_id, mult = 0.0, None, 1.0
    if should_check(before, scoring.similarity):
        match = best_match(
            run.fingerprints, comparison_set(run.submission.context, scoring.similarity)
        )
        if match is not None:
            sim_score, match_id, mult = (
                match.score,
                match.comparison_id,
                multiplier(match.score, scoring.similarity),
            )
    run.report["similarity"] = {
        "score": round(sim_score, 4),
        "multiplier": round(mult, 4),
        "match": match_id,
    }
    value = submission_value(verified, quality, mult)
    run.report |= {"claimed_value": round(claimed, 4), "verified_value": round(verified, 4)}
    if inflated(verified, claimed, scoring):
        raise HarnessError(
            ErrorCode.MINER_CLAIMS_INFLATED,
            f"Verified value {verified:.2f} is under {scoring.claims.min_verified_ratio:.0%} of the claimed {claimed:.2f}",
            "claims",
        )
    run.report["value"] = round(value, 4)
    run.report["submission_score"] = round(submission_score(value, scoring), 4)


def _finish(run: Evaluation, error: HarnessError | None, started: str) -> dict[str, Any]:
    manifest_data = run.submission.manifest
    report: dict[str, Any] = {
        "schema_version": 1,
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
            "model": run.config.model.label or None,
            "mode": run.config.mode,
        },
        "status": status_of(error),
        "error": error_block(error),
        "gates": run.gates.entries,
        "claims": [c.report for c in run.claims],
        "benchmarks": run.benchmarks,
        "metrics": {"base": run.evidence.base_metrics, "candidate": run.evidence.candidate_metrics},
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
