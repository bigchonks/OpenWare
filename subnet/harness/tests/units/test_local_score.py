from pathlib import Path

from suite_harness.local.score import (
    Evidence,
    RankEntry,
    changed_functions,
    newly_passing,
    rank,
    score,
)
from suite_harness.patch import parse_patch
from suite_shared.devsim import DevsimSettings
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import parse_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
DEVSIM = DevsimSettings(("demo",), 60, {"complexity": 1, "accessibility": 1, "tests": 1}, 5, 8)


def criterion(item: str) -> dict[str, str]:
    return {"id": item, "given": "g", "when": "w", "then": "t"}


SPEC = parse_spec(
    {
        "project": "demo",
        "features": [
            {"id": "demo.one", "priority": 1, "directory": "one", "summary": "One", "criteria": [criterion("demo.one.a"), criterion("demo.one.b")]},
            {"id": "demo.two", "priority": 2, "depends_on": ["demo.one"], "directory": "two", "summary": "Two", "criteria": [criterion("demo.two.a")]},
        ],
        "bugs": [{"id": "demo.one.bug-crash", "feature": "demo.one", "severity": "high", "summary": "s", "given": "g", "when": "w", "then": "t"}],
    }
)  # fmt: skip


def evidence(candidate: dict[str, str], **changes: object) -> Evidence:
    values: dict[str, object] = {
        "base_acceptance": {
            "demo.one.a": "passed",
            "demo.one.b": "failed",
            "demo.two.a": "failed",
            "demo.one.bug-crash": "failed",
        },
        "candidate_acceptance": candidate,
        "base_metrics": {"average_complexity": 2.0, "duplicated_lines": 10},
        "candidate_metrics": {"average_complexity": 2.0, "duplicated_lines": 10},
        "new_axe": [],
        "proving_tests": [],
        "tool_dir": "tools/demo",
        "changed_lines": 40,
    } | changes
    return Evidence(**values)  # type: ignore[arg-type]


def test_newly_passing_ignores_tests_that_already_passed() -> None:
    assert newly_passing(
        {"a": "passed", "b": "failed"}, {"a": "passed", "b": "passed", "c": "passed", "d": "failed"}
    ) == ["b", "c"]


def test_completed_features_count_by_priority_and_bugs_by_severity() -> None:
    result = score(
        SPEC,
        SCORING,
        DEVSIM,
        evidence(
            {
                "demo.one.a": "passed",
                "demo.one.b": "passed",
                "demo.two.a": "passed",
                "demo.one.bug-crash": "passed",
            }
        ),
    )
    base = SCORING.value.feature_base
    expected = base / 1 + base / 2 + SCORING.value.bug_severity["high"]
    assert [(f["id"], f["criteria"]) for f in result.features] == [
        ("demo.one", ["demo.one.b"]),
        ("demo.two", ["demo.two.a"]),
    ]
    assert result.raw_value == round(expected, 4)
    assert result.components == {"complexity": 1.0, "accessibility": 1.0, "tests": 0.0}
    assert result.quality == round(SCORING.quality.min + (1 - SCORING.quality.min) * 2 / 3, 4)
    assert result.value == round(expected * result.quality, 4)


def function(name: str, line: int, end: int, complexity: int) -> dict[str, object]:
    file = "tools/demo/src/features/one/logic/merge.ts"
    return {"file": file, "name": name, "line": line, "end_line": end, "complexity": complexity}


def test_quality_components_measure_changed_functions_axe_and_proving_tests() -> None:
    functions = [function("plain", 1, 5, 2), function("tangled", 7, 30, 9)]
    result = score(
        SPEC, SCORING, DEVSIM,
        evidence(
            {"demo.one.a": "passed", "demo.one.b": "passed", "demo.two.a": "passed"},
            candidate_metrics={"average_complexity": 9.0, "duplicated_lines": 10},
            new_axe=[("color-contrast", "button"), ("label", "input")],
            proving_tests=["tools/demo/tests/e2e/one/merge.spec.ts"],
            functions=functions,
        ),
    )  # fmt: skip
    assert result.components == {"complexity": 0.5, "accessibility": 0.6, "tests": 0.5}
    assert result.details["complexity"]["over_limit"] == [
        "tools/demo/src/features/one/logic/merge.ts:7 tangled (9)"
    ]
    assert result.details["proving_tests"] == {
        "demo.one": ["tools/demo/tests/e2e/one/merge.spec.ts"],
        "demo.two": [],
    }


def test_changed_functions_are_the_ones_holding_an_added_line() -> None:
    path = "tools/demo/src/features/one/logic/merge.ts"
    patch = parse_patch(
        f"diff --git a/{path} b/{path}\n--- a/{path}\n+++ b/{path}\n"
        "@@ -8,2 +8,3 @@\n context\n+added\n context\n"
    )
    functions = [
        function("before", 1, 5, 1),
        function("edited", 7, 12, 4),
        function("after", 14, 20, 0),
    ]
    assert [f["name"] for f in changed_functions(functions, patch)] == ["edited"]


def test_a_feature_with_only_some_criteria_met_is_worth_nothing() -> None:
    base = {"demo.one.a": "failed", "demo.one.b": "failed", "demo.two.a": "failed"}
    result = score(
        SPEC, SCORING, DEVSIM,
        evidence({"demo.one.a": "passed", "demo.one.b": "failed", "demo.two.a": "failed"},
                 base_acceptance=base),
    )  # fmt: skip
    assert (result.features, result.raw_value, result.value) == ([], 0, 0)
    assert result.details["incomplete_features"] == [
        {"id": "demo.one", "passing": 1, "total": 2, "failing": ["demo.one.b"]}
    ]


def test_a_feature_completed_before_what_it_depends_on_is_worth_nothing() -> None:
    result = score(
        SPEC, SCORING, DEVSIM,
        evidence({"demo.one.a": "passed", "demo.one.b": "failed", "demo.two.a": "passed"}),
    )  # fmt: skip
    assert (result.features, result.raw_value) == ([], 0)
    assert result.details["waiting_features"] == [{"id": "demo.two", "waiting_on": ["demo.one"]}]


def test_nothing_newly_passing_scores_zero() -> None:
    result = score(SPEC, SCORING, DEVSIM, evidence({"demo.one.a": "passed"}))
    assert (result.raw_value, result.value, result.score, result.components["tests"]) == (
        0,
        0,
        0,
        1.0,
    )


def test_ties_go_to_the_smaller_change_then_the_earlier_push_then_the_name() -> None:
    entries = [
        RankEntry("big", 10.00001, 300, "2026-01-01T00:00:00+00:00", "a"),
        RankEntry("late", 10.0, 100, "2026-01-01T00:05:00+00:00", "b"),
        RankEntry("early", 10.0, 100, "2026-01-01T00:01:00+00:00", "c"),
        RankEntry("best", 12.0, 900, "2026-01-01T00:09:00+00:00", "d"),
        RankEntry("twin", 10.0, 100, "2026-01-01T00:01:00+00:00", "a"),
    ]
    assert [e.key for e in rank(entries)] == ["best", "twin", "early", "late", "big"]
