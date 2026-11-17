"""What the pipeline does around its containers when one is lost to a time limit or to a killed
harness, with stand-ins for the containers themselves."""

import json
import re
import shutil
import subprocess
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, ClassVar

import pytest

from suite_harness import pipeline
from suite_harness.bench.runner import BenchmarkError
from suite_harness.config import HarnessConfig
from suite_harness.gates.build import BuildOutput, Step
from suite_harness.gates.verify import BrowserRun
from suite_harness.patch import Patch
from suite_harness.pipeline import Evaluation, Submission, evaluate
from suite_harness.sandbox.base import BaseWorkspace
from suite_harness.sandbox.docker import StepResult, owner_of
from suite_harness.workspace import Candidate
from suite_shared.benchmark import Benchmark
from suite_shared.context import EvaluationContext
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.manifest import Manifest
from suite_shared.projects import load_project
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import Spec

ROOT = find_root(Path(__file__))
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
    found.manifest = Manifest(project="pdf-toolkit", base_commit="abcdef0", claims=())
    found.project = load_project(ROOT, "pdf-toolkit")
    found.scoring = load_scoring(ROOT)
    found.spec = Spec("pdf-toolkit", (), ())
    found.base = BaseWorkspace("c" * 40, repo)
    found.candidate = Candidate(tmp_path / "candidate", "c" * 40, "c" * 40, "d" * 40, "")
    found.patch = Patch([])
    return found


class Box:
    """A container whose unit test runs hang or fail by the name of the file."""

    made: ClassVar[list["Box"]] = []

    def __init__(self, *_: object, owner: str = "", **__: object) -> None:
        self.owner = owner
        self.started = False
        self.scripts: list[str] = []
        Box.made.append(self)

    def __enter__(self) -> "Box":
        self.started = True
        return self

    def __exit__(self, *_: object) -> None:
        self.started = False

    def run(self, script: str, timeout: float) -> StepResult:
        assert self.started, "a step was run in a container that is gone"
        test = re.search(r"[\w-]+\.test\.ts", script)
        self.scripts.append(test.group(0) if test else "copy")
        if "hangs" in script:
            self.started = False
            return StepResult(124, "Stopped", True)
        return StepResult(1 if "fails" in script or "cannot-copy" in script else 0, "")


@pytest.fixture
def boxes(monkeypatch: pytest.MonkeyPatch) -> list[Box]:
    Box.made = []
    monkeypatch.setattr(pipeline, "Container", Box)
    return Box.made


def unit_tests(run: Evaluation, tmp_path: Path, names: list[str]) -> dict[str, str]:
    paths = [f"{TOOL}/src/features/merge/{name}.test.ts" for name in names]
    files = {}
    for path in paths:
        files[path] = tmp_path / "candidate" / path
        files[path].parent.mkdir(parents=True, exist_ok=True)
        files[path].write_text("test")
    outcomes = pipeline._unit_tests_on_base(run, paths, files, 60)
    return {Path(path).name.removesuffix(".test.ts"): outcome for path, outcome in outcomes.items()}


def test_unit_tests_after_one_that_hangs_on_main_get_a_fresh_container(
    run: Evaluation, boxes: list[Box], tmp_path: Path
) -> None:
    outcomes = unit_tests(run, tmp_path, ["passes", "hangs", "fails", "passes-too"])
    assert outcomes == {
        "passes": "passed",
        "hangs": "failed",
        "fails": "failed",
        "passes-too": "passed",
    }
    assert [box.scripts[1:] for box in boxes] == [
        ["passes.test.ts", "hangs.test.ts"],
        ["fails.test.ts", "passes-too.test.ts"],
    ]
    assert all(box.scripts[0] == "copy" for box in boxes), "each container gets the workspace"
    assert {box.owner for box in boxes} == {owner_of(run.config.work)}


def test_a_workspace_that_cannot_be_copied_is_a_fault_of_docker(
    run: Evaluation, boxes: list[Box], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pipeline.Tree, "copy_script", lambda _tree: "cannot-copy /")
    with pytest.raises(HarnessError) as error:
        unit_tests(run, tmp_path, ["passes"])
    assert error.value.code is ErrorCode.VALIDATOR_DOCKER and len(boxes) == 1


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
    def bench_session(*_: object, owner: str) -> Iterator[Session]:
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


SPEC_FILE = f"{TOOL}/tests/e2e/merge/merge.spec.ts"
REPORT = json.dumps(
    {"suites": [{"specs": [{"file": SPEC_FILE, "title": "merges", "tests": [
        {"projectName": "chromium", "results": [{"status": "passed"}]}
    ]}]}]}
)  # fmt: skip


def test_only_a_run_of_mains_browser_tests_that_reached_its_end_is_kept(
    run: Evaluation, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    files = [SPEC_FILE]
    answers: list[BrowserRun] = []
    monkeypatch.setattr(pipeline, "serving_tree", lambda *_: tmp_path / "serve")
    monkeypatch.setattr(pipeline, "run_browser_tests", lambda *_, **__: answers.pop(0))
    assert run.base is not None
    cache = run.base.directory / "browser-pdf-toolkit.json"

    answers.append(BrowserRun({SPEC_FILE: "failed"}, [], None, StepResult(124, "", True)))
    with pytest.raises(HarnessError, match="ran over") as error:
        pipeline._base_browser_run(run, files)
    assert error.value.code is ErrorCode.VALIDATOR_BASE_BROKEN and not cache.exists()

    answers.append(BrowserRun({SPEC_FILE: "failed"}, [], "", StepResult(0, ""), "Killed"))
    with pytest.raises(HarnessError, match="left no results") as error:
        pipeline._base_browser_run(run, files)
    assert error.value.code is ErrorCode.VALIDATOR_DOCKER and not cache.exists()

    failing = BrowserRun({SPEC_FILE: "failed"}, [{"test": "a"}], REPORT, StepResult(0, ""))
    answers.append(failing)
    assert pipeline._base_browser_run(run, files) is failing, (
        "a test that fails on main is a result"
    )
    kept = pipeline._base_browser_run(run, files)
    assert (kept.outcomes, kept.axe, kept.step.output) == (failing.outcomes, failing.axe, "cached")
    assert [path.name for path in run.base.directory.glob(".browser*")] == []

    cache.write_text('{"files": ')
    answers.append(failing)
    assert pipeline._base_browser_run(run, files) is failing, "a file cut short is made again"
    assert json.loads(cache.read_text())["files"] == files


def test_a_submissions_build_leaves_out_the_shell_it_cannot_change(
    run: Evaluation, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    built: list[list[Step]] = []

    def build_candidate_tree(_tree: object, _image: str, _limits: object, steps: list[Step],
                             *_: object, **__: object) -> BuildOutput:  # fmt: skip
        built.append(steps)
        return BuildOutput(tmp_path / "artifacts", {})

    monkeypatch.setattr(pipeline, "ensure_image", lambda _root: "image")
    monkeypatch.setattr(pipeline, "ensure_built", lambda *_: None)
    monkeypatch.setattr(pipeline, "build_candidate_tree", build_candidate_tree)
    run.config = replace(run.config, screen_only=True)
    pipeline._sandbox_gates(run)
    commands = next(step.commands for step in built[0] if step.name == "build")
    assert commands == (("pnpm", "--filter", "@tools/pdf-toolkit", "build"),)
