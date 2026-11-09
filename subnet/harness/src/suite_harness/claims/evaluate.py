from dataclasses import dataclass, field
from typing import Any

from suite_harness.bench.stats import geometric_mean
from suite_harness.claims.agent_job import majority
from suite_harness.scoring import maintenance_value, perf_value
from suite_shared.context import EvaluationContext
from suite_shared.manifest import (
    BugClaim,
    Claim,
    FeatureClaim,
    MaintenanceClaim,
    Manifest,
    PerfClaim,
)
from suite_shared.scoring import Scoring
from suite_shared.spec import Spec


@dataclass
class Evidence:
    """What the harness measured, gathered before claims are valued."""

    tests: dict[str, dict[str, str]] = field(default_factory=dict)
    agent: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    benchmarks: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    base_metrics: dict[str, float] = field(default_factory=dict)
    candidate_metrics: dict[str, float] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class ClaimResult:
    report: dict[str, Any]

    @property
    def claimed(self) -> float:
        return float(self.report["claimed_value"])

    @property
    def value(self) -> float:
        return float(self.report["value"])


def tests_prove_change(paths: tuple[str, ...], evidence: Evidence) -> bool:
    """Every linked test fails on the base commit and passes on the candidate."""
    outcomes = [evidence.tests.get(p, {}) for p in paths]
    return bool(outcomes) and all(
        o.get("base") == "failed" and o.get("candidate") == "passed" for o in outcomes
    )


def _status(verified: int, total: int) -> str:
    if verified == total and total > 0:
        return "verified"
    return "partly_verified" if verified else "rejected"


def _test_rows(paths: tuple[str, ...], evidence: Evidence) -> list[dict[str, str]]:
    return [
        {"path": p, **evidence.tests.get(p, {"base": "failed", "candidate": "failed"})}
        for p in paths
    ]


def _criterion_reason(runs: list[dict[str, Any]], tests_ok: bool, met: bool) -> str:
    if met:
        return "Already met by a merged contribution"
    if not tests_ok:
        return "The linked tests do not fail on the base commit and pass on the candidate"
    return f"Browser agent majority: {majority(runs)}" if runs else "The browser agent did not run"


@dataclass(frozen=True, slots=True)
class _Submission:
    """Criteria met on main or by any feature claim of the submission, which a claimed feature's
    dependencies can rely on."""

    claimed: set[str]
    verified: set[str]


def _criteria(
    claim: FeatureClaim, met: set[str], evidence: Evidence
) -> tuple[list[dict[str, Any]], set[str]]:
    tests_ok = tests_prove_change(claim.tests, evidence)
    rows, verified_ids = [], set()
    for criterion_id in claim.criteria:
        runs = evidence.agent.get(criterion_id, [])
        verified = tests_ok and criterion_id not in met and bool(runs) and majority(runs) == "pass"
        if verified:
            verified_ids.add(criterion_id)
        rows.append(
            {
                "id": criterion_id,
                "verified": verified,
                "reason": _criterion_reason(runs, tests_ok, criterion_id in met),
                "runs": [
                    {
                        k: r[k]
                        for k in ("verdict", "reason", "seconds", "steps", "trace", "screenshot")
                        if k in r
                    }
                    for r in runs
                ],
            }
        )
    return rows, verified_ids


def _feature(
    claim: FeatureClaim,
    spec: Spec,
    met: set[str],
    submission: _Submission,
    scoring: Scoring,
    evidence: Evidence,
) -> ClaimResult:
    """A feature is worth its value once all its criteria are verified or already met, and every
    feature it depends on is complete; otherwise it is worth nothing."""
    rows, verified_ids = _criteria(claim, met, evidence)
    features, claimed, value = [], 0.0, 0.0
    for feature in dict.fromkeys(f for c in claim.criteria if (f := spec.feature_of(c))):
        worth = feature.value(scoring.value.feature_base)
        complete = feature.completed(verified_ids | met, met)
        waiting = spec.waiting_on(feature, submission.verified)
        counts = complete and not waiting
        if feature.completed(set(claim.criteria) | met, met):
            claimed += 0.0 if spec.waiting_on(feature, submission.claimed) else worth
        value += worth if counts else 0.0
        features.append(
            {
                "id": feature.id,
                "complete": complete,
                "value": round(worth if counts else 0.0, 4),
                "missing": [c.id for c in feature.criteria if c.id not in verified_ids | met],
                "waiting_on": waiting,
            }
        )
    report = {
        "type": "feature",
        "status": _status(len(verified_ids), len(rows)),
        "claimed_value": round(claimed, 4),
        "value": round(value, 4),
        "tests": _test_rows(claim.tests, evidence),
        "criteria": rows,
        "features": features,
    }
    return ClaimResult(report)


def _bug(claim: BugClaim, spec: Spec, scoring: Scoring, evidence: Evidence) -> ClaimResult:
    bug = spec.bug(claim.bug)
    worth = scoring.value.bug_severity.get(bug.severity, 0.0) if bug else 0.0
    ok = tests_prove_change(claim.tests, evidence)
    reason = (
        "The regression test fails on the base commit and passes with the fix"
        if ok
        else ("The regression test does not fail on the base commit and pass on the candidate")
    )
    report = {
        "type": "bug",
        "status": "verified" if ok else "rejected",
        "claimed_value": worth,
        "value": worth if ok else 0.0,
        "reason": reason,
        "tests": _test_rows(claim.tests, evidence),
        "details": {"bug": claim.bug},
    }
    return ClaimResult(report)


def _speed(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    speed = ("seconds", "fuel")
    return [r for r in rows if r["metric"] in speed or r["metric"].endswith(" ms")]


def _perf(claim: PerfClaim, spec: Spec, scoring: Scoring, evidence: Evidence) -> ClaimResult:
    target = spec.perf_target(claim.benchmark)
    weight = target.usage_weight if target else 0.0
    speed = _speed(evidence.benchmarks.get(claim.benchmark, []))
    speedup = geometric_mean([r["ratio"] for r in speed]) if speed else 1.0
    significant = bool(speed) and all(r["significant"] for r in speed)
    ok = significant and speedup >= scoring.perf.min_speedup
    report = {
        "type": "perf",
        "status": "verified" if ok else "rejected",
        "claimed_value": round(perf_value(claim.claimed_speedup, weight, scoring), 4),
        "value": round(perf_value(speedup, weight, scoring), 4) if ok else 0.0,
        "reason": f"Measured speedup {speedup:.3f}" + ("" if significant else ", not significant"),
        "details": {
            "benchmark": claim.benchmark,
            "speedup": round(speedup, 4),
            "claimed_speedup": claim.claimed_speedup,
        },
    }
    return ClaimResult(report)


def _maintenance(claim: MaintenanceClaim, scoring: Scoring, evidence: Evidence) -> ClaimResult:
    base, cand = evidence.base_metrics, evidence.candidate_metrics
    removed = base.get("duplicated_lines", 0) - cand.get("duplicated_lines", 0)
    cleared = base.get("baseline_entries", 0) - cand.get("baseline_entries", 0)
    value = maintenance_value(removed, cleared, scoring)
    report = {
        "type": "maintenance",
        "status": "verified" if value > 0 else "rejected",
        "claimed_value": round(
            maintenance_value(
                claim.duplicated_lines_removed, claim.baseline_entries_cleared, scoring
            ),
            4,
        ),
        "value": round(value, 4),
        "details": {
            "duplicated_lines_removed": max(0, removed),
            "baseline_entries_cleared": max(0, cleared),
        },
    }
    return ClaimResult(report)


def evaluate_claim(
    claim: Claim,
    spec: Spec,
    context: EvaluationContext,
    scoring: Scoring,
    evidence: Evidence,
    submission: _Submission,
) -> ClaimResult:
    if isinstance(claim, FeatureClaim):
        return _feature(claim, spec, set(context.met_criteria), submission, scoring, evidence)
    if isinstance(claim, BugClaim):
        return _bug(claim, spec, scoring, evidence)
    if isinstance(claim, PerfClaim):
        return _perf(claim, spec, scoring, evidence)
    return _maintenance(claim, scoring, evidence)


def evaluate_claims(
    manifest: Manifest, spec: Spec, context: EvaluationContext, scoring: Scoring, evidence: Evidence
) -> list[ClaimResult]:
    met = set(context.met_criteria)
    features = [c for c in manifest.claims if isinstance(c, FeatureClaim)]
    submission = _Submission(
        claimed=met.union(*(c.criteria for c in features)),
        verified=met.union(*(_criteria(c, met, evidence)[1] for c in features)),
    )
    return [
        evaluate_claim(claim, spec, context, scoring, evidence, submission)
        for claim in manifest.claims
    ]
