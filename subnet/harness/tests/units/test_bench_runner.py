"""How a Playwright benchmark's report is read, with a stand-in for the container that ran it."""

import json
from typing import Any

import pytest

from openware_harness.bench.runner import BenchmarkError, BenchSession
from openware_harness.sandbox.docker import StepResult
from openware_shared.benchmark import Benchmark
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.scoring import PerfSettings

PERF = PerfSettings(
    min_speedup=1.05,
    max_p_value=0.01,
    warmup_runs=1,
    measured_runs=3,
    regression_tolerance=0.05,
    inputs_per_benchmark=1,
)
FLOW = Benchmark(
    path="tools/t/bench/merge.yaml",
    runner="playwright",
    inputs_set=None,
    inputs_per_run=1,
    flow="merge.spec.ts",
)
RUNS = [(run, side) for run in range(4) for side in (0, 1)]


def report(failed: tuple[int, int] | None) -> str:
    """A report of chained runs: each passes and measures 5 ms until `failed`, which fails, and
    every run after it is skipped."""
    tests: list[dict[str, Any]] = []
    for position in RUNS:
        name = f"run-{position[0]}-side-{position[1]}"
        if failed is not None and position > failed:
            tests.append({"projectName": name, "status": "skipped", "results": []})
            continue
        note = {"type": "openware-measure", "description": '{"name": "merge", "ms": 5}'}
        result = (
            {"status": "failed", "annotations": []}
            if position == failed
            else {"status": "passed", "annotations": [note]}
        )
        tests.append({"projectName": name, "status": "expected", "results": [result]})
    spec = {"title": "merge", "file": "tools/t/bench/merge.spec.ts", "tests": tests}
    return json.dumps({"suites": [{"specs": [spec]}]})


class Box:
    def __init__(self, text: str, timed_out: bool = False) -> None:
        self.text = text
        self.timed_out = timed_out
        self.started = True

    def run(self, script: str, timeout: float) -> StepResult:
        if "playwright" not in script:
            return StepResult(0, "the end of the log")
        if self.timed_out:
            self.started = False
            return StepResult(124, f"Stopped after {timeout:.0f} seconds", True, timeout)
        return StepResult(0, "")

    def read_file(self, path: str) -> bytes:
        assert self.started, "the report went with the container"
        return self.text.encode()


def session(box: Box) -> BenchSession:
    return BenchSession(box, "t", PERF, 1800)  # type: ignore[arg-type]


def test_complete_runs_are_measured_without_the_warm_up() -> None:
    found = session(Box(report(None))).run(FLOW, [])
    assert [(m.metric, m.comparison.base_median, m.comparison.candidate_median) for m in found] == [
        ("merge ms", 5.0, 5.0)
    ]


@pytest.mark.parametrize(
    ("failed", "side"),
    [
        ((0, 1), "candidate"),
        ((0, 0), "base"),
        ((1, 1), "candidate"),
        ((1, 0), "base"),
    ],
)
def test_a_benchmark_that_did_not_finish_is_laid_to_the_side_whose_run_failed(
    failed: tuple[int, int], side: str
) -> None:
    with pytest.raises(BenchmarkError, match="the end of the log") as error:
        session(Box(report(failed))).run(FLOW, [])
    assert error.value.side == side


def test_a_report_without_runs_is_laid_to_main() -> None:
    with pytest.raises(BenchmarkError) as error:
        session(Box(json.dumps({"suites": []}))).run(FLOW, [])
    assert error.value.side == "base"


def test_a_benchmark_over_its_time_limit_fails_the_submission_and_ends_the_session() -> None:
    running = session(Box(report(None), timed_out=True))
    assert not running.ended
    with pytest.raises(HarnessError, match=r"merge\.yaml ran over 1800 seconds") as error:
        running.run(FLOW, [])
    assert error.value.code is ErrorCode.MINER_TIMEOUT and running.ended
