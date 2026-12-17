"""The winner check's rerun of a winner's newly passing validation tests with a seed of its own."""

import json
from collections.abc import Sequence
from pathlib import Path

import pytest

from openware_harness.local import validation
from openware_harness.local.run import StepResult
from openware_harness.local.validation import CODE, SEED, CodeResult
from openware_harness.local.winner import (
    UNPREDICTABLE,
    fresh_seed,
    newly_passing_tests,
    seed_issues,
)
from openware_shared.errors import HarnessError
from openware_shared.projects import Project
from openware_shared.repo import find_root

ROOT = find_root(Path(__file__))

FIRST, SECOND = "tests/validation/demo/first.test.ts", "tests/validation/demo/second.test.ts"
MERGE, SPLIT, OLD = (
    (FIRST, "demo.merge", CODE),
    (SECOND, "demo.split", CODE),
    (FIRST, "demo.old", CODE),
)


class Runs:
    """Answers each run in turn and records the files each was given."""

    def __init__(self, *answers: CodeResult) -> None:
        self.answers = list(answers)
        self.files: list[list[str]] = []

    def __call__(self, files: list[str]) -> CodeResult:
        self.files.append(files)
        return self.answers.pop(0)


def test_only_tests_that_pass_on_the_winner_and_not_on_the_base_run_again() -> None:
    base = {OLD: "passed", MERGE: "failed"}
    bad_input = ("tests/validation/demo/hostile.test.ts", "pages.merge takes bad input", CODE)
    candidate = {OLD: "passed", MERGE: "passed", SPLIT: "passed", (SECOND, "x", CODE): "failed"}
    candidate[bad_input] = "passed"
    assert newly_passing_tests(base, candidate) == [MERGE, SPLIT], "no seed reaches bad input"
    assert len(fresh_seed()) == 16 and fresh_seed() != fresh_seed()


def test_a_test_that_fails_with_the_new_seed_twice_is_an_issue_naming_it_and_the_seed() -> None:
    first = CodeResult({MERGE: "failed", SPLIT: "passed"}, {MERGE: "AssertionError: 3 pages\n at"})
    runs = Runs(first, CodeResult({MERGE: "failed"}, {}))
    issues = seed_issues([MERGE, SPLIT], "beef", runs, 600)
    assert runs.files == [[FIRST, SECOND], [FIRST]], "only the failing test's file runs again"
    assert [(issue.severity, issue.kind) for issue in issues] == [("medium", UNPREDICTABLE)]
    assert issues[0].detail == (
        f"demo.merge in {FIRST} passes with the public seed and fails with seed beef: "
        "AssertionError: 3 pages"
    )


def test_a_test_that_passes_when_it_runs_once_more_is_no_issue() -> None:
    runs = Runs(
        CodeResult({MERGE: "failed", SPLIT: "skipped"}, {}), CodeResult({MERGE: "passed"}, {})
    )
    assert seed_issues([MERGE, SPLIT], "beef", runs, 600) == []
    assert seed_issues([], "beef", Runs(), 600) == [], "no newly passing test, no rerun"


def test_a_rerun_over_its_time_is_an_issue_and_one_without_a_result_could_not_run() -> None:
    over = CodeResult({}, {}, ran=False, timed_out=True)
    [issue] = seed_issues([MERGE], "beef", Runs(over), 600)
    assert issue.kind == UNPREDICTABLE and "seed beef ran over 600 seconds" in issue.detail
    with pytest.raises(HarnessError, match="did not run again with seed beef") as error:
        seed_issues([MERGE], "beef", Runs(CodeResult({}, {}, ran=False, log="no report")), 600)
    assert not error.value.code.is_miner_fault


def test_validation_takes_the_public_seed_and_only_the_rerun_gives_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[dict[str, str]] = []

    def ran(argv: Sequence[str], cwd: Path, env: dict[str, str], *rest: object) -> StepResult:
        seen.append(env)
        Path(env["OPENWARE_REPORT"]).write_text(json.dumps({"testResults": []}))
        return StepResult(0, "", False)

    monkeypatch.setattr(validation, "run_command", ran)
    monkeypatch.setenv(SEED, "set where the harness runs")
    tree = tmp_path / "tree"
    (tree / "product/spec").mkdir(parents=True)
    (tree / "schemas").symlink_to(ROOT / "schemas")
    criterion = {"id": "demo.pages.merge", "given": "g", "when": "w", "then": "t"}
    feature = {
        "id": "demo.pages",
        "priority": 1,
        "directory": "d",
        "summary": "s",
        "criteria": [criterion],
    }
    (tree / "product/spec/demo.yaml").write_text(
        json.dumps({"project": "demo", "features": [feature]})
    )
    project = Project("demo", ("tools/demo/**",), 0, (), ())
    validation.run_validation(tree, project, [FIRST], tmp_path / "a", timeout=5)
    validation.run_validation(tree, project, [FIRST], tmp_path / "b", timeout=5, seed="beef")
    assert SEED not in seen[0], "validation never passes a seed on"
    assert seen[1][SEED] == "beef"
