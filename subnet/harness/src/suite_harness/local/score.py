"""Deterministic scoring: newly completed features weighted by priority and newly fixed bugs by
severity, times measurable quality."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

from suite_harness.patch import Patch
from suite_harness.quality import quality_factor
from suite_harness.scoring import submission_score, submission_value
from suite_shared.devsim import DevsimSettings
from suite_shared.scoring import QualitySettings, Scoring
from suite_shared.spec import Spec


@dataclass(frozen=True, slots=True)
class Evidence:
    """What the check measured, base against candidate."""

    base_acceptance: dict[str, str]
    candidate_acceptance: dict[str, str]
    base_metrics: dict[str, float]
    candidate_metrics: dict[str, float]
    new_axe: list[tuple[str, str]]
    proving_tests: list[str]
    tool_dir: str
    changed_lines: int
    functions: list[dict[str, Any]] = field(default_factory=list)
    """The functions the change adds or modifies, with their cognitive complexity."""


@dataclass(frozen=True, slots=True)
class ScoreBreakdown:
    features: list[dict[str, Any]]
    bugs: list[dict[str, Any]]
    raw_value: float
    components: dict[str, float]
    details: dict[str, Any]
    quality: float
    value: float
    score: float
    changed_lines: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "features": self.features,
            "bugs": self.bugs,
            "raw_value": self.raw_value,
            "components": self.components,
            "details": self.details,
            "quality": self.quality,
            "value": self.value,
            "score": self.score,
            "changed_lines": self.changed_lines,
        }


def newly_passing(base: dict[str, str], candidate: dict[str, str]) -> list[str]:
    """Ids that did not pass on the base and pass on the candidate."""
    return sorted(
        i for i, outcome in candidate.items() if outcome == "passed" and base.get(i) != "passed"
    )


def changed_functions(functions: list[dict[str, Any]], patch: Patch) -> list[dict[str, Any]]:
    """The candidate's functions that hold a line the patch adds: new and modified functions."""
    added = {path: [number for number, _ in lines] for path, lines in patch.added_by_file().items()}
    return [
        function
        for function in functions
        if any(
            function["line"] <= n <= function["end_line"] for n in added.get(function["file"], [])
        )
    ]


def complexity_component(
    functions: list[dict[str, Any]], limit: float
) -> tuple[float, list[dict[str, Any]]]:
    """1 less the share of changed functions whose cognitive complexity is over `limit`, and those
    functions. It depends only on the change, not on the size or history of the base."""
    over = [f for f in functions if f["complexity"] > limit]
    return (round(1 - len(over) / len(functions), 4) if functions else 1.0), over


def _passed(outcomes: dict[str, str]) -> set[str]:
    return {i for i, outcome in outcomes.items() if outcome == "passed"}


def _values(
    spec: Spec, evidence: Evidence, scoring: Scoring
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Features whose criteria all pass on the candidate but not all on the base, with every feature
    they depend on complete, and bugs whose test newly passes. A feature with only some of its
    criteria met, or completed before a feature it depends on, is worth nothing."""
    met, before = _passed(evidence.candidate_acceptance), _passed(evidence.base_acceptance)
    features = [
        {
            "id": feature.id,
            "priority": feature.priority,
            "value": round(feature.value(scoring.value.feature_base), 4),
            "criteria": sorted(c.id for c in feature.criteria if c.id not in before),
        }
        for feature in spec.features
        if spec.counts(feature, met, before)
    ]
    bugs = []
    for item in newly_passing(evidence.base_acceptance, evidence.candidate_acceptance):
        bug = spec.bug(item)
        if bug is not None:
            value = scoring.value.bug_severity[bug.severity]
            bugs.append(
                {
                    "id": item,
                    "feature": bug.feature,
                    "severity": bug.severity,
                    "value": round(value, 4),
                }
            )
    return features, bugs


def incomplete_features(spec: Spec, evidence: Evidence) -> list[dict[str, Any]]:
    """Features with a newly passing criterion that are still not complete, so worth nothing yet."""
    met, before = _passed(evidence.candidate_acceptance), _passed(evidence.base_acceptance)
    return [
        {
            "id": feature.id,
            "passing": sum(1 for c in feature.criteria if c.id in met),
            "total": len(feature.criteria),
            "failing": [c.id for c in feature.criteria if c.id not in met],
        }
        for feature in spec.features
        if any(c.id in met and c.id not in before for c in feature.criteria)
        and not all(c.id in met for c in feature.criteria)
    ]


def waiting_features(spec: Spec, evidence: Evidence) -> list[dict[str, Any]]:
    """Features newly complete whose dependencies are not, so worth nothing."""
    met, before = _passed(evidence.candidate_acceptance), _passed(evidence.base_acceptance)
    return [
        {"id": feature.id, "waiting_on": waiting}
        for feature in spec.features
        if feature.completed(met, before) and (waiting := spec.waiting_on(feature, met))
    ]


def _tests_component(
    spec: Spec, rewarded: list[dict[str, Any]], proving: list[str], tool_dir: str
) -> tuple[float, dict[str, list[str]]]:
    """Share of the completed features and fixed bugs that a miner's own new browser test, failing
    on the base and passing on the candidate, proves."""
    targets: dict[str, str] = {}
    for item in rewarded:
        feature = spec.feature(item["feature"] if "severity" in item else item["id"])
        if feature is not None:
            targets[item["id"]] = feature.directory
    proof = {
        target: [t for t in proving if t.startswith(f"{tool_dir}/tests/e2e/{directory}/")]
        for target, directory in targets.items()
    }
    if not proof:
        return 1.0, proof
    return round(sum(1 for tests in proof.values() if tests) / len(proof), 4), proof


def score(
    spec: Spec, scoring: Scoring, devsim: DevsimSettings, evidence: Evidence
) -> ScoreBreakdown:
    features, bugs = _values(spec, evidence, scoring)
    raw = sum(item["value"] for item in features) + sum(item["value"] for item in bugs)
    parts: dict[str, float] = {}
    parts["complexity"], over = complexity_component(evidence.functions, devsim.complexity_limit)
    parts["accessibility"] = round(
        max(0.0, 1 - len(evidence.new_axe) / devsim.accessibility_scale), 4
    )
    parts["tests"], proof = _tests_component(
        spec, features + bugs, evidence.proving_tests, evidence.tool_dir
    )
    settings = QualitySettings(
        min=scoring.quality.min, review_runs=0, weights=devsim.quality_weights
    )
    quality = quality_factor(parts, settings)
    value = submission_value(raw, quality, 1.0)
    details = {
        "complexity": {
            "limit": devsim.complexity_limit,
            "changed_functions": len(evidence.functions),
            "over_limit": [
                f"{f['file']}:{f['line']} {f['name']} ({f['complexity']})" for f in over
            ],
        },
        "duplicated_lines": [
            evidence.base_metrics.get("duplicated_lines", 0),
            evidence.candidate_metrics.get("duplicated_lines", 0),
        ],
        "new_axe": [list(pair) for pair in evidence.new_axe],
        "proving_tests": proof,
        "incomplete_features": incomplete_features(spec, evidence),
        "waiting_features": waiting_features(spec, evidence),
    }
    return ScoreBreakdown(
        features, bugs, round(raw, 4), parts, details, quality, round(value, 4),
        round(submission_score(value, scoring), 4), evidence.changed_lines,
    )  # fmt: skip


@dataclass(frozen=True, slots=True)
class RankEntry:
    key: str
    value: float
    changed_lines: int
    pushed_at: str
    miner: str


def rank(entries: Sequence[RankEntry]) -> list[RankEntry]:
    """Highest value first; ties (to 4 decimals) go to the smaller change, the earlier push, then
    the miner name, so the order is always defined."""
    return sorted(
        entries, key=lambda e: (-round(e.value, 4), e.changed_lines, e.pushed_at, e.miner)
    )
