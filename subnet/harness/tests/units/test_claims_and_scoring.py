from datetime import UTC, datetime
from pathlib import Path

import pytest

from suite_harness.claims.agent_job import majority
from suite_harness.claims.evaluate import Evidence, evaluate_claims
from suite_harness.scoring import inflated, perf_value, submission_score, submission_value
from suite_shared.context import EvaluationContext
from suite_shared.manifest import BugClaim, FeatureClaim, MaintenanceClaim, Manifest, PerfClaim
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import Bug, PerfTarget, Spec, load_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
LOADED = load_spec(ROOT, "pdf-toolkit")
BENCH = "tools/pdf-toolkit/bench/merge.yaml"
BUG = Bug("pdf.split.bug-a", "pdf.split", "high", "Pages go missing", "a", "b", "c")
SPEC = Spec(LOADED.project, LOADED.features, (PerfTarget(BENCH, 0.5),), (BUG,))
TEST = "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts"
PASS = [{"verdict": "pass", "reason": "", "seconds": 1, "steps": 3}]
FAIL = [{"verdict": "fail", "reason": "", "seconds": 1, "steps": 3}]


def context(met: frozenset[str] = frozenset()) -> EvaluationContext:
    return EvaluationContext("s", "c", datetime.now(UTC), met_criteria=met)


def run(claim: object, evidence: Evidence, met: frozenset[str] = frozenset()) -> dict[str, object]:
    """Evaluates one claim with the workspace, which every other feature depends on, on main."""
    manifest = Manifest("pdf-toolkit", "abcdef0", (claim,))  # type: ignore[arg-type]
    return evaluate_claims(manifest, SPEC, context(met | WORKSPACE), SCORING, evidence)[0].report


def proven() -> dict[str, dict[str, str]]:
    return {TEST: {"base": "failed", "candidate": "passed"}}


MERGE = tuple(c.id for c in LOADED.feature("pdf.merge").criteria)  # type: ignore[union-attr]
WORKSPACE = frozenset(c.id for c in LOADED.feature("pdf.workspace").criteria)  # type: ignore[union-attr]
WORKSPACE_TEST = "tools/pdf-toolkit/tests/e2e/workspace/open.spec.ts"


def test_a_feature_counts_only_when_every_criterion_is_verified() -> None:
    claim = FeatureClaim(MERGE, (TEST,))
    report = run(claim, Evidence(tests=proven(), agent=dict.fromkeys(MERGE, PASS)))
    assert report["status"] == "verified"
    assert report["value"] == 100
    agent = dict.fromkeys(MERGE, PASS) | {"pdf.merge.invalid": FAIL}
    report = run(claim, Evidence(tests=proven(), agent=agent))
    assert report["status"] == "partly_verified"
    assert (report["value"], report["claimed_value"]) == (0.0, 100)
    assert report["features"] == [
        {
            "id": "pdf.merge",
            "complete": False,
            "value": 0.0,
            "missing": ["pdf.merge.invalid"],
            "waiting_on": [],
        }
    ]


def test_a_feature_waiting_on_an_incomplete_dependency_is_worth_nothing() -> None:
    manifest = Manifest("pdf-toolkit", "abcdef0", (FeatureClaim(MERGE, (TEST,)),))
    evidence = Evidence(tests=proven(), agent=dict.fromkeys(MERGE, PASS))
    report = evaluate_claims(manifest, SPEC, context(), SCORING, evidence)[0].report
    assert (report["status"], report["value"], report["claimed_value"]) == ("verified", 0.0, 0.0)
    assert report["features"][0]["waiting_on"] == ["pdf.workspace"]  # type: ignore[index]


def test_a_dependency_completed_by_another_claim_of_the_submission_counts() -> None:
    claims = (FeatureClaim(tuple(WORKSPACE), (WORKSPACE_TEST,)), FeatureClaim(MERGE, (TEST,)))
    tests = proven() | {WORKSPACE_TEST: {"base": "failed", "candidate": "passed"}}
    evidence = Evidence(tests=tests, agent=dict.fromkeys((*WORKSPACE, *MERGE), PASS))
    manifest = Manifest("pdf-toolkit", "abcdef0", claims)
    reports = [r.report for r in evaluate_claims(manifest, SPEC, context(), SCORING, evidence)]
    assert [(r["value"], r["claimed_value"]) for r in reports] == [(100, 100), (100, 100)]


def test_some_criteria_of_a_feature_are_worth_nothing() -> None:
    claim = FeatureClaim(("pdf.merge.add", "pdf.merge.invalid"), (TEST,))
    agent = {"pdf.merge.add": PASS, "pdf.merge.invalid": PASS}
    report = run(claim, Evidence(tests=proven(), agent=agent))
    assert report["status"] == "verified"
    assert (report["value"], report["claimed_value"]) == (0.0, 0.0)


def test_criteria_met_earlier_count_towards_completing_a_feature() -> None:
    rest = ("pdf.merge.bookmarks", "pdf.merge.invalid")
    claim = FeatureClaim(rest, (TEST,))
    met = frozenset(c for c in MERGE if c not in rest)
    report = run(claim, Evidence(tests=proven(), agent=dict.fromkeys(rest, PASS)), met)
    assert report["value"] == 100


def test_tests_that_pass_on_the_base_prove_nothing() -> None:
    claim = FeatureClaim(("pdf.merge.add",), (TEST,))
    evidence = Evidence(
        tests={TEST: {"base": "passed", "candidate": "passed"}}, agent={"pdf.merge.add": PASS}
    )
    report = run(claim, evidence)
    assert report["status"] == "rejected" and report["value"] == 0


def test_met_criteria_are_worth_nothing_and_not_claimed() -> None:
    claim = FeatureClaim(("pdf.merge.add",), (TEST,))
    report = run(
        claim,
        Evidence(tests=proven(), agent={"pdf.merge.add": PASS}),
        frozenset({"pdf.merge.add"}),
    )
    assert (report["value"], report["claimed_value"]) == (0.0, 0.0)


def test_bug_value_follows_severity() -> None:
    report = run(BugClaim(BUG.id, (TEST,)), Evidence(tests=proven()))
    assert (report["status"], report["value"]) == ("verified", 15)


@pytest.mark.parametrize("metric", ["merge ms", "fuel"])
def test_perf_counts_only_significant_speedups(metric: str) -> None:
    rows = [{"metric": metric, "ratio": 2.0, "significant": True, "input": "a"}]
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
