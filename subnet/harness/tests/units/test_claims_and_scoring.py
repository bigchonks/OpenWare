import math
from datetime import UTC, datetime
from pathlib import Path

import pytest

from suite_harness.claims.agent_job import majority
from suite_harness.claims.evaluate import Evidence, evaluate_claims
from suite_harness.scoring import inflated, perf_value, submission_score, submission_value
from suite_shared.context import EvaluationContext, Issue
from suite_shared.manifest import BugClaim, FeatureClaim, MaintenanceClaim, Manifest, PerfClaim
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import PerfTarget, Spec, load_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
LOADED = load_spec(ROOT, "pdf-toolkit")
BENCH = "tools/pdf-toolkit/bench/merge.yaml"
SPEC = Spec(LOADED.project, LOADED.features, (PerfTarget(BENCH, 0.5),))
TEST = "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts"
PASS = [{"verdict": "pass", "reason": "", "seconds": 1, "steps": 3}]
FAIL = [{"verdict": "fail", "reason": "", "seconds": 1, "steps": 3}]


def context(met: frozenset[str] = frozenset()) -> EvaluationContext:
    issue = Issue(
        id=7, project="pdf-toolkit", feature="pdf.split", severity="high", status="triaged"
    )
    return EvaluationContext("s", "c", datetime.now(UTC), met_criteria=met, issues=(issue,))


def run(claim: object, evidence: Evidence, met: frozenset[str] = frozenset()) -> dict[str, object]:
    manifest = Manifest("pdf-toolkit", "abcdef0", (claim,))  # type: ignore[arg-type]
    return evaluate_claims(manifest, SPEC, context(met), SCORING, evidence)[0].report


def proven() -> dict[str, dict[str, str]]:
    return {TEST: {"base": "failed", "candidate": "passed"}}


def test_feature_criteria_need_tests_and_the_agent() -> None:
    claim = FeatureClaim(("pdf.merge.output", "pdf.merge.reorder"), (TEST,))
    worth = 100 / math.sqrt(1) / 6
    report = run(
        claim, Evidence(tests=proven(), agent={"pdf.merge.output": PASS, "pdf.merge.reorder": FAIL})
    )
    assert report["status"] == "partly_verified"
    assert report["value"] == pytest.approx(worth, abs=1e-3)
    assert report["claimed_value"] == pytest.approx(2 * worth, abs=1e-3)


def test_tests_that_pass_on_the_base_prove_nothing() -> None:
    claim = FeatureClaim(("pdf.merge.output",), (TEST,))
    evidence = Evidence(
        tests={TEST: {"base": "passed", "candidate": "passed"}}, agent={"pdf.merge.output": PASS}
    )
    report = run(claim, evidence)
    assert report["status"] == "rejected" and report["value"] == 0


def test_met_criteria_are_worth_nothing_and_not_claimed() -> None:
    claim = FeatureClaim(("pdf.merge.output",), (TEST,))
    report = run(
        claim,
        Evidence(tests=proven(), agent={"pdf.merge.output": PASS}),
        frozenset({"pdf.merge.output"}),
    )
    assert (report["value"], report["claimed_value"]) == (0.0, 0.0)


def test_bug_value_follows_severity() -> None:
    report = run(BugClaim(7, (TEST,)), Evidence(tests=proven()))
    assert (report["status"], report["value"]) == ("verified", 15)


def test_perf_counts_only_significant_speedups() -> None:
    rows = [{"metric": "merge ms", "ratio": 2.0, "significant": True, "input": "a"}]
    report = run(PerfClaim(BENCH, 2.0), Evidence(benchmarks={BENCH: rows}))
    assert report["value"] == pytest.approx(100 * 1 * 0.5)
    rows[0]["significant"] = False
    assert run(PerfClaim(BENCH, 2.0), Evidence(benchmarks={BENCH: rows}))["value"] == 0


def test_maintenance_from_metrics_with_cap() -> None:
    evidence = Evidence(
        base_metrics={"duplicated_lines": 100, "baseline_entries": 3},
        candidate_metrics={"duplicated_lines": 40, "baseline_entries": 1},
    )
    report = run(MaintenanceClaim(60, 2), evidence)
    assert report["value"] == pytest.approx(60 * 0.05 + 2)
    big = Evidence(base_metrics={"baseline_entries": 30}, candidate_metrics={"baseline_entries": 0})
    assert run(MaintenanceClaim(), big)["value"] == SCORING.value.maintenance_cap


def test_score_mapping_and_inflation() -> None:
    assert submission_score(20, SCORING) == pytest.approx(0.5)
    assert submission_score(180, SCORING) == pytest.approx(0.9)
    assert submission_score(0, SCORING) == 0
    assert submission_value(40, 0.75, 0.5) == pytest.approx(15)
    assert inflated(4.9, 10, SCORING) and not inflated(5, 10, SCORING)
    assert perf_value(1.0, 1, SCORING) == 0


@pytest.mark.parametrize(
    ("verdicts", "expected"),
    [
        (["pass", "pass", "fail"], "pass"),
        (["pass", "fail", "fail"], "fail"),
        (["error", "error", "pass"], "error"),
        (["pass", "error", "fail"], "fail"),
    ],
)
def test_majority(verdicts: list[str], expected: str) -> None:
    assert majority([{"verdict": v} for v in verdicts]) == expected
