"""The value a change gets from outside the validation tests: measured speedups and tidying."""

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from openware_harness import pipeline
from openware_harness.config import HarnessConfig
from openware_harness.patch import Patch
from openware_harness.pipeline import Evaluation, Submission
from openware_harness.sandbox.base import BaseWorkspace
from openware_harness.workspace import Candidate
from openware_shared.context import EvaluationContext
from openware_shared.manifest import Manifest
from openware_shared.projects import load_project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import PerfTarget, Spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
BENCH = "tools/pdf-toolkit/bench/merge.yaml"


@pytest.fixture
def run(tmp_path: Path) -> Evaluation:
    config = HarnessConfig(repo=tmp_path / "r", work=tmp_path / "work", cache=tmp_path / "cache")
    context = EvaluationContext("s", "c", datetime.now(UTC))
    found = Evaluation(config, Submission("", {}, context))
    found.manifest = Manifest(project="pdf-toolkit", base_commit="abcdef0")
    found.project = load_project(ROOT, "pdf-toolkit")
    found.scoring = SCORING
    found.spec = Spec("pdf-toolkit", (), (PerfTarget(BENCH, 0.5),))
    found.base = BaseWorkspace("c" * 40, tmp_path / "repo")
    found.candidate = Candidate(tmp_path / "candidate", "c" * 40, "c" * 40, "d" * 40, "")
    found.patch = Patch([])
    return found


def row(metric: str, ratio: float, significant: bool = True) -> dict[str, Any]:
    return {"metric": metric, "ratio": ratio, "significant": significant, "input": "a"}


@pytest.mark.parametrize("metric", ["merge ms", "seconds", "fuel"])
def test_a_significant_speedup_of_a_performance_target_has_value(
    run: Evaluation, metric: str
) -> None:
    run.measured = {BENCH: [row(metric, 2.0), row("output bytes", 0.5)]}
    assert pipeline._speedups(run) == [
        {"benchmark": BENCH, "speedup": 2.0, "value": SCORING.value.perf_rate * 0.5}
    ]


@pytest.mark.parametrize(
    "rows",
    [
        [row("fuel", 2.0, significant=False)],
        [row("fuel", 4.0), row("fuel", 1.5, significant=False)],
        [row("fuel", 1.01)],
        [row("output bytes", 3.0)],
    ],
)
def test_other_measurements_are_worth_nothing(run: Evaluation, rows: list[dict[str, Any]]) -> None:
    run.measured = {BENCH: rows}
    assert pipeline._speedups(run) == []


def test_a_benchmark_the_spec_does_not_target_is_worth_nothing(run: Evaluation) -> None:
    run.measured = {"tools/pdf-toolkit/bench/other.yaml": [row("fuel", 2.0)]}
    assert pipeline._speedups(run) == []


def test_tidying_is_read_from_the_metrics(run: Evaluation) -> None:
    rates = SCORING.value
    run.base_metrics = {"duplicated_lines": 100, "baseline_entries": 3}
    run.candidate_metrics = {"duplicated_lines": 40, "baseline_entries": 1}
    assert pipeline._maintenance(run) == {
        "duplicated_lines_removed": 60,
        "baseline_entries_cleared": 2,
        "value": pytest.approx(
            60 * rates.maintenance_per_line + 2 * rates.maintenance_per_baseline_fix
        ),
    }
    run.candidate_metrics = {"duplicated_lines": 100, "baseline_entries": 3}
    assert pipeline._maintenance(run) is None
    run.candidate_metrics = {"duplicated_lines": 130, "baseline_entries": 0}
    tidied = pipeline._maintenance(run)
    assert tidied is not None and tidied["duplicated_lines_removed"] == 0
    assert tidied["value"] == pytest.approx(3 * rates.maintenance_per_baseline_fix)
