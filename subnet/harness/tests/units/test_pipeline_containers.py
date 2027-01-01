"""What the pipeline does around its containers when one is lost to a time limit or to a killed
harness, with stand-ins for the containers themselves."""

import json
import shutil
import subprocess
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, ClassVar

import pytest

from e2e.practice import practice_root
from openware_harness import pipeline
from openware_harness.bench.runner import BenchmarkError
from openware_harness.config import HarnessConfig
from openware_harness.gates import validation
from openware_harness.gates.build import BuildOutput, Step
from openware_harness.gates.verify import ACCESSIBILITY_SPEC
from openware_harness.local.validation import CODE, CodeResult
from openware_harness.local.winner import Changed, InterfaceRun, Issue, Verdict, kept_damaged
from openware_harness.patch import Patch
from openware_harness.pipeline import Evaluation, Submission, evaluate
from openware_harness.sandbox.base import BaseWorkspace
from openware_harness.sandbox.docker import StepResult, owner_of
from openware_harness.sandbox.trees import Tree
from openware_harness.workspace import Candidate
from openware_shared.benchmark import Benchmark
from openware_shared.context import EvaluationContext
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.manifest import Manifest
from openware_shared.projects import load_project
from openware_shared.scoring import load_scoring
from openware_shared.spec import Spec

ROOT = practice_root()
TOOL = "tools/pdf-toolkit"
CONTEXT = EvaluationContext("s", "c", datetime.now(UTC))


@pytest.fixture
def run(tmp_path: Path) -> Evaluation:
    """An evaluation that has passed its static gates, on a main that holds two benchmarks."""
    repo = tmp_path / "cache/bases/main/repo"
    shutil.copytree(ROOT / "schemas", repo / "schemas")
    for name in ("first", "second"):
        bench = repo / TOOL / "bench" / f"{name}.yaml"
        bench.parent.mkdir(parents=True, exist_ok=True)
        bench.write_text("runner: fuel\ncrate: pdf-core\nbench: merge\n")
    config = HarnessConfig(repo=tmp_path / "r", work=tmp_path / "work", cache=tmp_path / "cache")
    found = Evaluation(config, Submission("", {}, CONTEXT), image="image")
    found.manifest = Manifest(project="pdf-toolkit", base_commit="abcdef0")
    found.project = load_project(ROOT, "pdf-toolkit")
    found.scoring = load_scoring(ROOT)
    found.spec = Spec("pdf-toolkit", (), ())
    found.base = BaseWorkspace("c" * 40, repo)
    found.candidate = Candidate(tmp_path / "candidate", "c" * 40, "c" * 40, "d" * 40, "")
    found.patch = Patch([])
    return found


class Box:
    """A container that answers each step from `answers`, in order, and is gone after a step
    that ran over its time."""

    answers: ClassVar[list[StepResult]] = []
    made: ClassVar[list["Box"]] = []

    def __init__(self, *_: object, owner: str = "", **__: object) -> None:
        self.owner = owner
        self.started = False
        Box.made.append(self)

    def __enter__(self) -> "Box":
        self.started = True
        return self

    def __exit__(self, *_: object) -> None:
        self.started = False

    def run(self, script: str, timeout: float) -> StepResult:
        assert self.started, "a step was run in a container that is gone"
        answer = Box.answers.pop(0)
        if answer.timed_out or answer.exit_code == 137:
            self.started = False
        return answer

    def read_file(self, path: str) -> bytes:
        assert path == validation.REPORT
        test = {"title": "pdf.merge.add", "status": "passed"}
        file = {"name": "/w/repo/tests/validation/pdf-toolkit/merge.test.ts"}
        return json.dumps({"testResults": [file | {"assertionResults": [test]}]}).encode()


FILES = ["tests/validation/pdf-toolkit/merge.test.ts"]
KEY = (FILES[0], "pdf.merge.add", CODE)


def validated(run: Evaluation, tmp_path: Path, answers: list[StepResult]) -> CodeResult:
    Box.answers, Box.made = answers, []
    assert run.project and run.scoring and run.spec
    tree = Tree("repo", tmp_path / "tree", tmp_path / "node_modules", 64)
    found = validation.run_validation(
        tree, "image", run.scoring.limits, run.project, run.spec, FILES, owner="mine"
    )
    assert [box.owner for box in Box.made] == ["mine"]
    assert json.loads((tmp_path / "tree" / validation.SETTINGS).read_text()) == {}
    return found


@pytest.fixture(autouse=True)
def boxes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(validation, "Container", Box)


OK = StepResult(0, "")


def test_a_validation_run_gives_each_tests_outcome_by_repository_path(
    run: Evaluation, tmp_path: Path
) -> None:
    found = validated(run, tmp_path, [OK, OK, StepResult(0, "the log"), OK])
    assert found.ran and found.outcomes == {KEY: "passed"} and found.log == "the log"


def test_a_validation_run_without_a_report_did_not_run(run: Evaluation, tmp_path: Path) -> None:
    over = validated(run, tmp_path, [OK, StepResult(124, "Stopped", True)])
    assert (over.ran, over.timed_out, over.fault) == (False, True, None)
    killed = validated(run, tmp_path, [OK, StepResult(137, "Killed")])
    assert (killed.ran, killed.timed_out, killed.fault) == (False, False, "ran out of memory")
    empty = validated(run, tmp_path, [OK, OK, StepResult(0, "no tests"), StepResult(1, "")])
    assert (empty.ran, empty.fault, empty.log) == (False, None, "no tests")


def test_a_workspace_that_cannot_be_copied_is_a_fault_of_docker(
    run: Evaluation, tmp_path: Path
) -> None:
    with pytest.raises(HarnessError) as error:
        validated(run, tmp_path, [StepResult(1, "no space")])
    assert error.value.code is ErrorCode.VALIDATOR_DOCKER


class Session:
    """A benchmark session whose first benchmark runs over its time on `side`."""

    def __init__(self, side: str) -> None:
        self.side = side
        self.ended = False
        self.ran: list[str] = []

    def run(self, benchmark: Benchmark, inputs: list[str]) -> list[Any]:
        assert not self.ended, "a benchmark was run in a container that is gone"
        self.ran.append(benchmark.name)
        self.ended = True
        raise BenchmarkError(self.side, "Stopped after 1800 seconds")


def benchmarks(run: Evaluation, session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    @contextmanager
    def bench_session(*_: object, owner: str, **__: object) -> Iterator[Session]:
        assert owner == owner_of(run.config.work)
        yield session

    monkeypatch.setattr(pipeline, "bench_session", bench_session)
    (run.config.work / "trees/candidate").mkdir(parents=True)
    artifacts = run.config.work / "artifacts/repo"
    artifacts.mkdir(parents=True)
    run.build = BuildOutput(artifacts, {})
    pipeline._benchmarks(run)


def test_no_benchmark_runs_after_one_that_took_the_container_with_it(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_main = Session("base")
    benchmarks(run, on_main, monkeypatch)
    assert on_main.ran == ["first"]
    assert run.gates.entries[-1] == {
        "name": "benchmarks",
        "status": "passed",
        "seconds": run.gates.entries[-1]["seconds"],
    }


def test_a_benchmark_the_candidate_runs_over_is_a_regression(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    on_candidate = Session("candidate")
    with pytest.raises(HarnessError, match=r"first\.yaml") as error:
        benchmarks(run, on_candidate, monkeypatch)
    assert error.value.code is ErrorCode.MINER_REGRESSION and on_candidate.ran == ["first"]


def test_an_evaluation_first_removes_what_a_killed_one_left_in_its_work_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    removed: list[str] = []
    monkeypatch.setattr(pipeline, "remove_owned", removed.append)
    config = HarnessConfig(
        repo=ROOT, work=tmp_path / "work", cache=tmp_path / "cache", main_ref="no-such-ref"
    )
    report = evaluate(config, Submission("", {}, CONTEXT))
    assert report["error"]["code"] == "VALIDATOR_REPO"
    assert removed == [owner_of(tmp_path / "work")]

    scripted = HarnessConfig(
        repo=ROOT, work=tmp_path / "work", cache=tmp_path / "cache", main_ref="no-such-ref",
        evidence_script=tmp_path / "evidence.json",
    )  # fmt: skip
    evaluate(scripted, Submission("", {}, CONTEXT))
    assert len(removed) == 1, "a scripted run starts no containers"


def test_an_evaluation_that_cannot_read_a_bare_repository_still_reports_why(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pipeline, "remove_owned", lambda _owner: None)
    bare = tmp_path / "mirror.git"
    subprocess.run(["git", "init", "--quiet", "--bare", str(bare)], check=True)
    config = HarnessConfig(repo=bare, work=tmp_path / "work", cache=tmp_path / "cache")
    report = evaluate(config, Submission("", {"project": "pdf-toolkit"}, CONTEXT))
    assert (report["status"], report["error"]["code"]) == ("error", "VALIDATOR_REPO")
    assert report["submission"]["main_commit"] == "0000000"


def test_only_a_run_of_mains_validation_tests_that_reached_its_end_is_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    directory = tmp_path / ("c" * 40)
    directory.mkdir()
    cache = directory / "validation-pdf-toolkit.json"
    answers: list[CodeResult] = []

    def outcomes(image: str = "image", files: list[str] = FILES) -> dict[Any, str]:
        return validation.base_outcomes(
            directory, "pdf-toolkit", image, files, 1200, lambda: answers.pop(0)
        ).outcomes

    answers.append(CodeResult({}, {}, ran=False, timed_out=True))
    with pytest.raises(HarnessError, match="ran over 1200 seconds") as error:
        outcomes()
    assert error.value.code is ErrorCode.VALIDATOR_BASE_BROKEN and not cache.exists()
    with pytest.raises(HarnessError, match="ran over 1200 seconds") as error:
        outcomes()
    assert error.value.code is ErrorCode.VALIDATOR_BASE_BROKEN and not answers, "not run again"
    monkeypatch.setattr(validation, "BROKEN_SECONDS", 0)

    answers.append(CodeResult({}, {}, ran=False, log="Killed"))
    with pytest.raises(HarnessError, match="left no report") as error:
        outcomes()
    assert error.value.code is ErrorCode.VALIDATOR_BASE_BROKEN and not cache.exists()

    answers.append(CodeResult({KEY: "failed"}, {}))
    assert outcomes() == {KEY: "failed"}, "a test that fails on main is a result"
    assert outcomes() == {KEY: "failed"} and not answers, "kept, so not run again"
    assert [path.name for path in directory.glob(".validation*")] == []

    answers.append(CodeResult({KEY: "passed"}, {}))
    assert outcomes(image="newer") == {KEY: "passed"}, "another image runs them again"
    cache.write_text('{"files": ')
    answers.append(CodeResult({KEY: "passed"}, {}))
    assert outcomes(image="newer") == {KEY: "passed"}, "a file cut short is made again"
    assert json.loads(cache.read_text())["files"] == FILES

    answers.append(CodeResult({}, {}, ran=False))
    assert outcomes(files=[]) == {}, "a project without validation tests has nothing to run"


def built_steps(
    run: Evaluation, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> dict[str, Step]:
    """The steps a screen or a winner check of `run` builds its candidate with, by name."""
    built: list[list[Step]] = []

    def build_candidate_tree(_tree: object, _image: str, _limits: object, steps: list[Step],
                             *_: object, **__: object) -> BuildOutput:  # fmt: skip
        built.append(steps)
        return BuildOutput(tmp_path / "artifacts", {})

    monkeypatch.setattr(pipeline, "ensure_image", lambda _root: "image")
    monkeypatch.setattr(pipeline, "ensure_built", lambda *_: None)
    monkeypatch.setattr(pipeline, "build_candidate_tree", build_candidate_tree)
    monkeypatch.setattr(pipeline, "check_ratchet", lambda *_: None)
    monkeypatch.setattr(pipeline, "tool_metrics", lambda *_: {})
    monkeypatch.setattr(BaseWorkspace, "metrics", lambda _self: {})
    monkeypatch.setattr(pipeline, "_validation", lambda _run: None)
    monkeypatch.setattr(pipeline, "_speed", lambda _run: None)
    monkeypatch.setattr(pipeline, "_benchmarks", lambda _run: None)
    pipeline._sandbox_gates(run)
    return {step.name: step for step in built[0]}


def test_a_submissions_build_leaves_out_the_shell_it_cannot_change(
    run: Evaluation, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    run.config = replace(run.config, screen_only=True)
    build = built_steps(run, tmp_path, monkeypatch)["build"]
    assert build.commands == (("pnpm", "--filter", "@tools/pdf-toolkit", "build"),)


@pytest.mark.parametrize(
    ("options", "runs"),
    [
        ({"unit_tests": True}, True),
        ({}, False),
        ({"merge_check": True}, False),
    ],
)
def test_only_a_miners_check_runs_the_submissions_own_unit_tests(
    run: Evaluation,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    options: dict[str, bool],
    runs: bool,
) -> None:
    run.config = replace(run.config, **options)
    steps = built_steps(run, tmp_path, monkeypatch)
    assert ("unit-tests" in steps) is runs
    assert {"lint", "security", "typecheck", "build", "unused-code"} <= set(steps)
    assert run.budget is not None and run.scoring is not None
    assert run.budget.seconds == run.scoring.limits.submission_seconds


def test_only_the_winner_checks_rerun_gives_the_validation_tests_a_seed(
    run: Evaluation, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    scripts: list[str] = []

    class Seen(Box):
        def run(self, script: str, timeout: float) -> StepResult:
            scripts.append(script)
            return super().run(script, timeout)

    monkeypatch.setattr(validation, "Container", Seen)
    assert run.project and run.scoring and run.spec
    tree = Tree("repo", tmp_path / "tree", tmp_path / "node_modules", 64)
    for seed in (None, "beef"):
        Box.answers = [OK, OK, OK, OK]
        validation.run_validation(
            tree, "image", run.scoring.limits, run.project, run.spec, FILES, seed=seed
        )
    validated, seeded = (script for script in scripts if "vitest" in script)
    assert "unset OPENWARE_SEED\n" in validated and "OPENWARE_SEED=" not in validated
    assert "OPENWARE_SEED=beef" in seeded and "unset" not in seeded


def winner_checked(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch, interface: Verdict, made: list[Any]
) -> None:
    """Runs the winner check on a winner that newly passes one validation test, which fails when
    it runs again with any seed, after an interface check that ends as `interface`. Adds the files
    and seed of each validation run the check makes to `made`."""
    run.base_tests = {KEY: "failed", ("tests/validation/x.test.ts", "kept", CODE): "passed"}
    run.code = CodeResult({**run.base_tests, KEY: "passed"}, {})

    def again(*args: Any, **kwargs: Any) -> CodeResult:
        made.append((args[5], args[7] if len(args) > 7 else kwargs.get("seed")))
        return CodeResult({KEY: "failed"}, {KEY: "AssertionError: expected 4 pages"})

    monkeypatch.setattr(pipeline, "_interface_verdict", lambda _run: interface)
    monkeypatch.setattr(pipeline, "_built_candidate", lambda *_: Path("candidate-tree"))
    monkeypatch.setattr(pipeline, "run_validation", again)
    pipeline._winner_check(run)


def test_a_winner_whose_new_tests_fail_with_another_seed_fails_the_winner_check(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    made: list[tuple[list[str], str | None]] = []
    with pytest.raises(HarnessError, match=r"unpredictable values: pdf\.merge\.add") as error:
        winner_checked(run, monkeypatch, Verdict("passed"), made)
    assert error.value.code is ErrorCode.MINER_WINNER_CHECK
    [(files, seed), (again, same)] = made
    assert files == again == FILES, "only the newly passing test's file runs, twice when it fails"
    assert seed is not None and seed == same
    [issue] = run.report["winner_check"]["issues"]
    assert issue["severity"] == "medium" and "passes with the public seed" in issue["detail"]


def test_a_winner_that_failed_its_interface_check_runs_no_test_again(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    made: list[tuple[list[str], str | None]] = []
    broken = Verdict("failed", [Issue("medium", "stopped working", "Undo")], "medium", 0.5)
    with pytest.raises(HarnessError, match="stopped working"):
        winner_checked(run, monkeypatch, broken, made)
    assert made == [], "the check already failed"


def test_a_winner_that_a_damaged_file_stops_fails_the_winner_check_unless_main_does_too(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    file = "tests/damaged/pdf-toolkit.test.ts"
    key = (file, "alpha.pdf damaged takes no harm", CODE)
    (run.root / "tests/damaged").mkdir(parents=True)
    (run.root / file).write_text("")
    run.code = CodeResult({}, {})
    made: list[str] = []
    outcomes = {"main": "passed", "winner": "failed"}

    def ran(tree: Path, *args: Any) -> CodeResult:
        assert args[4] == [file] and len(args) == 6, "with the tests' public seed"
        made.append(tree.name)
        return CodeResult({key: outcomes[tree.name]}, {key: "Error: alpha.pdf empty: no answer"})

    monkeypatch.setattr(pipeline, "_interface_verdict", lambda _run: Verdict("passed"))
    monkeypatch.setattr(pipeline, "_built_candidate", lambda *_: Path("winner"))
    monkeypatch.setattr(pipeline, "copy_tree", lambda *_: Path("main"))
    monkeypatch.setattr(pipeline, "_tree", lambda _run, _name, source: source)
    monkeypatch.setattr(pipeline, "run_validation", ran)
    with pytest.raises(HarnessError, match=r"damaged files: alpha\.pdf damaged") as error:
        pipeline._winner_check(run)
    assert error.value.code is ErrorCode.MINER_WINNER_CHECK
    assert made == ["winner", "main", "winner"]

    made.clear()
    outcomes["main"] = "failed"
    kept_damaged(run.config.cache, run.need()[4].commit, "pdf-toolkit").unlink()
    pipeline._winner_check(run)
    assert made == ["winner", "main"] and run.report["winner_check"]["status"] == "passed"


SPEEDS = {
    "slow": {KEY: {"save": (1, 800.0, 800.0)}},
    "quick": {KEY: {"save": (1, 200.0, 200.0)}},
}


def speed_checked(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch, before: str, after: str, count: int
) -> list[Any]:
    """The speed gate on a change whose save goes from `before` to `after`, confirmed by `count`
    runs on each side. Gives the tests that were run again."""
    asked: list[Any] = []

    def again(*args: Any) -> Any:
        asked.append(args[5])
        took = [SPEEDS[side][KEY]["save"][1] for side in (before, after)]
        return tuple([{"save": ms + n} for n in range(count)] for ms in took)

    monkeypatch.setattr(pipeline, "measure_again", again)
    monkeypatch.setattr(pipeline, "copy_tree", lambda _base, target, _without: target)
    monkeypatch.setattr(pipeline, "_built_candidate", lambda _run, name: Path(name))
    run.base_code = CodeResult({KEY: "passed"}, {}, speeds=SPEEDS[before])
    run.code = CodeResult({KEY: "passed"}, {}, speeds=SPEEDS[after])
    pipeline._speed(run)
    return asked


def test_a_command_that_looks_faster_is_measured_again_before_it_counts(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert speed_checked(run, monkeypatch, "slow", "quick", 8) == [[KEY]]
    assert [(c.command, c.faster) for c in run.speed] == [("save", True)]
    [row] = pipeline._speed_rows(run)
    assert (row["benchmark"], row["significant"]) == ("save", True) and row["ratio"] > 3
    assert speed_checked(run, monkeypatch, "slow", "quick", 5) == [[KEY]]
    assert run.speed == [], "too few runs confirm nothing"
    assert speed_checked(run, monkeypatch, "slow", "slow", 8) == [], "nothing to confirm"


def test_a_command_that_got_much_slower_is_reported_and_fails_nothing(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert speed_checked(run, monkeypatch, "quick", "slow", 8) == [], "it changes no score"
    run.config = replace(run.config, unit_tests=True)
    assert speed_checked(run, monkeypatch, "quick", "slow", 8) == [[KEY]]
    [row] = pipeline._speed_rows(run)
    assert row["benchmark"] == "save" and row["significant"] and row["ratio"] < 0.5
    assert run.scoring is not None and run.spec is not None
    assert pipeline.speedup_values(run.speed, run.spec, run.scoring) == []


@pytest.mark.parametrize(
    ("winner", "main", "status", "runs"),
    [
        (["passed"], "passed", "passed", ["winner"]),
        (["failed"], "failed", "passed", ["winner", "main"]),
        (["failed", "failed"], "passed", "failed", ["winner", "main", "winner"]),
        (["failed", "passed"], "passed", "passed", ["winner", "main", "winner"]),
    ],
)
def test_mains_interface_runs_only_to_compare_what_failed_on_the_winner(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch, winner: list[str], main: str,
    status: str, runs: list[str],
) -> None:  # fmt: skip
    ran: list[str] = []
    outcomes = list(winner)

    def interface(outcome: str, name: str) -> InterfaceRun:
        ran.append(name)
        return InterfaceRun({("check.spec.ts", "edit.undo: Ctrl+Z", "webkit"): outcome}, {}, [], [])

    monkeypatch.setattr(pipeline, "serving_tree", lambda *_args, **_options: Path("tree"))
    monkeypatch.setattr(pipeline, "interface_run", lambda *_: interface(outcomes.pop(0), "winner"))
    monkeypatch.setattr(pipeline, "_main_interface_run", lambda *_: interface(main, "main"))
    monkeypatch.setattr(pipeline, "changed_by", lambda *_: Changed(frozenset(), True))
    run.code = CodeResult({KEY: "passed"}, {})
    run.build = BuildOutput(Path("artifacts"), {})
    assert pipeline._interface_verdict(run).status == status
    assert ran == runs


def test_main_runs_only_what_has_a_problem_on_the_winner() -> None:
    failed, passed = ("check.spec.ts", "a: A", "webkit"), ("check.spec.ts", "b: B", "phone")
    accessible = (ACCESSIBILITY_SPEC, "demo opens accessibly", "chromium")
    outcomes = {failed: "failed", passed: "passed", accessible: "passed"}
    clean = {"violations": []}
    assert pipeline._to_compare(InterfaceRun(outcomes, {}, [clean], [])) == {failed}
    found = {"test": "b: B", "findings": [{"kind": "request", "detail": "https://x.example"}]}
    assert pipeline._to_compare(InterfaceRun(outcomes, {}, [], [found])) == {failed, passed}
    violation = {"violations": [{"id": "label", "targets": ["input"]}]}
    unclear = pipeline._to_compare(InterfaceRun(outcomes, {}, [violation], []))
    assert unclear == {failed, accessible}


def test_a_security_finding_is_new_only_when_main_ran_everything_the_winner_did() -> None:
    key = ("check.spec.ts", "a: A", "webkit")
    entry = {"test": "a: A", "findings": [{"kind": "policy", "detail": "Refused to connect"}]}
    noted, clean = (InterfaceRun({key: "passed"}, {}, [], noted) for noted in ([entry], []))
    asked: list[frozenset[Any] | None] = []

    def problems(whole: InterfaceRun) -> list[str]:
        def main(only: frozenset[Any] | None) -> InterfaceRun:
            asked.append(only)
            return whole if only is None else clean

        found = pipeline._new_problems(noted, lambda _: noted, main, needs_session=False, limit=1)
        return [issue.kind for issue in found]

    assert problems(noted) == [], "main does it too, in another test"
    assert problems(clean) == ["security"]
    assert asked == [frozenset({key}), None] * 2


@pytest.mark.parametrize(
    ("moved", "scores", "status", "measured", "evaluated"),
    [
        (False, [0.5], "scored", 0.5, 1),
        (False, [0.9], "scored", 0.9, 1),
        (False, [0.1, 0.5], "scored", 0.5, 2),
        (False, [0.1, 0.1], "failed", 0.1, 2),
        (False, [None, None], "failed", 0.0, 2),
        (True, [0.1, 0.5], "scored", 0.5, 2),
        (True, [0.1, 0.2], "failed", 0.2, 2),
    ],
)
def test_a_claim_is_only_false_when_a_second_evaluation_says_so_too(
    run: Evaluation, monkeypatch: pytest.MonkeyPatch, moved: bool, scores: list[float | None],
    status: str, measured: float, evaluated: int,
) -> None:  # fmt: skip
    claim, left, mains = 0.5, list(scores), []

    def evaluation(config: HarnessConfig, submission: Submission) -> tuple[Evaluation, Any]:
        mains.append(config.main_ref)
        found = left.pop(0)
        report: dict[str, Any] = {"status": "scored", "error": None, "submission_score": found}
        if found is None:
            report |= {"status": "failed", "error": {"code": "MINER_TESTS"}}
        return run, report | {"claim": {"measured": found}}

    assert run.candidate is not None
    run.submission = replace(run.submission, manifest={"score": claim})
    run.main_commit = "main"
    run.candidate = replace(run.candidate, base_commit="base")
    monkeypatch.setattr(pipeline, "_evaluated", evaluation)
    monkeypatch.setattr(pipeline, "changed_files", lambda *_: [])
    monkeypatch.setattr(pipeline, "load_projects", lambda _root: {})
    monkeypatch.setattr(pipeline, "affected", lambda *_: moved)
    report = evaluate(run.config, run.submission)
    assert (report["status"], report["claim"]["measured"]) == (status, measured)
    assert report["claim"]["judged"] and len(mains) == evaluated
    assert mains[1:] == (["base"] if moved else ["main"])[: evaluated - 1]
    if moved and status == "scored":
        assert report["submission_score"] == 0.1, "it earns what it is worth on main now"


def test_an_accessibility_finding_counts_only_when_it_is_there_twice() -> None:
    key = (ACCESSIBILITY_SPEC, "demo opens accessibly", "webkit")

    def seen(*targets: str) -> InterfaceRun:
        violations = [{"id": "target-size", "targets": list(targets)}]
        return InterfaceRun({key: "passed"}, {}, [{"violations": violations}], [])

    def problems(first: InterfaceRun, again: InterfaceRun, main: InterfaceRun) -> list[str]:
        found = pipeline._new_problems(
            first, lambda _: again, lambda _: main, needs_session=False, limit=1
        )
        return [issue.kind for issue in found]

    clean = InterfaceRun({key: "passed"}, {}, [], [])
    assert problems(seen(".start-overlay"), clean, clean) == [], "the app was still starting"
    assert problems(seen("button"), seen("button"), clean) == ["accessibility"]
    first, later = seen('button[aria-describedby="cl-17"]'), seen('button[aria-describedby="cl-4"]')
    assert problems(first, first, later) == [], "the same button, drawn in another order"
