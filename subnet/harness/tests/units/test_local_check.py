import shutil
from dataclasses import replace
from pathlib import Path

import pytest

from suite_harness.local import browser, check
from suite_harness.local.base import BaseResults, ProjectRun, acceptance_outcomes
from suite_harness.local.browser import Rerun, SuiteResult, confirm_failures, coverage_problems
from suite_harness.local.check import (
    CheckInputs,
    refused_replacements,
    replaced_tests,
    run_check,
)
from suite_harness.patch import parse_patch
from suite_shared.devsim import DevsimSettings
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import load_project
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import Spec, load_spec

ROOT = find_root(Path(__file__))
EXISTING = "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts"


def patch_for(path: str, status: str) -> str:
    header = {
        "added": "new file mode 100644\n--- /dev/null\n",
        "modified": f"--- a/{path}\n",
        "deleted": f"deleted file mode 100644\n--- a/{path}\n",
    }[status]
    plus = "/dev/null" if status == "deleted" else f"b/{path}"
    body = "-gone\n" if status == "deleted" else "+test\n"
    hunk = "@@ -1 +0,0 @@\n" if status == "deleted" else "@@ -0,0 +1 @@\n"
    return f"diff --git a/{path} b/{path}\n{header}+++ {plus}\n{hunk}{body}"


@pytest.fixture
def inputs(tmp_path: Path) -> CheckInputs:
    base_tree = tmp_path / "base"
    (base_tree / EXISTING).parent.mkdir(parents=True)
    (base_tree / EXISTING).write_text("test\n")
    shutil.copytree(ROOT / "schemas", base_tree / "schemas")
    return CheckInputs(
        tree=tmp_path / "tree", patch="", base=BaseResults("a" * 40, {}, {"pdf-toolkit": ProjectRun({}, [])}),
        base_tree=base_tree, project=load_project(ROOT, "pdf-toolkit"), spec=Spec("pdf-toolkit", (), ()),
        scoring=load_scoring(ROOT), devsim=DevsimSettings(("pdf-toolkit",), 60, {"tests": 1.0}, 5),
        ports=(4177, 4178), work=tmp_path / "work",
    )  # fmt: skip


@pytest.mark.parametrize("status", ["modified", "deleted"])
def test_rewritten_or_deleted_browser_tests_are_found(tmp_path: Path, status: str) -> None:
    (tmp_path / EXISTING).parent.mkdir(parents=True)
    (tmp_path / EXISTING).write_text("test\n")
    added = "tools/pdf-toolkit/tests/e2e/merge/new.spec.ts"
    patch = parse_patch(patch_for(EXISTING, status) + patch_for(added, "added"))
    assert replaced_tests(patch, tmp_path, "tools/pdf-toolkit") == [EXISTING]


def test_a_test_may_be_replaced_only_where_an_acceptance_test_of_its_feature_newly_passes() -> None:
    spec = load_spec(ROOT, "pdf-toolkit")
    loose = "tools/pdf-toolkit/tests/e2e/smoke.spec.ts"
    split = "tools/pdf-toolkit/tests/e2e/split/split.spec.ts"
    replaced = [EXISTING, split, loose]
    tool = "tools/pdf-toolkit"
    assert refused_replacements(replaced, ["pdf.merge.reorder"], spec, tool) == [split, loose]
    assert refused_replacements(replaced, [], spec, tool) == replaced
    assert (
        refused_replacements([EXISTING], ["pdf.merge.reorder", "pdf.split.ranges"], spec, tool)
        == []
    )


def test_changes_outside_the_tool_are_refused_before_any_command_runs(inputs: CheckInputs) -> None:
    report = run_check(
        _with_patch(inputs, patch_for("tests/acceptance/pdf-toolkit/merge.spec.ts", "modified"))
    ).data
    assert report["error"]["code"] == "MINER_PROTECTED_FILE"
    assert report["score"] is None and report["tests"] == []


def _with_patch(inputs: CheckInputs, patch: str) -> CheckInputs:
    return replace(inputs, patch=patch)


def test_an_acceptance_title_passes_only_when_every_browser_passes() -> None:
    tests = {
        ("tests/acceptance/p/a.spec.ts", "p.a.one", "chromium"): "passed",
        ("tests/acceptance/p/a.spec.ts", "p.a.one", "firefox"): "failed",
        ("tests/acceptance/p/a.spec.ts", "p.a.two", "chromium"): "passed",
        ("tools/p/tests/e2e/a/x.spec.ts", "p.a.three", "chromium"): "passed",
    }
    assert acceptance_outcomes(tests, "p") == {"p.a.one": "failed", "p.a.two": "passed"}


def test_coverage_needs_one_test_per_id_and_no_unknown_titles() -> None:
    titles = [
        ("a.spec.ts", "p.one"),
        ("a.spec.ts", "p.two"),
        ("b.spec.ts", "p.two"),
        ("b.spec.ts", "p.extra"),
    ]
    assert coverage_problems(["p.one", "p.two", "p.three"], titles) == [
        "p.two has 2 acceptance tests: a.spec.ts, b.spec.ts",
        "p.three has no acceptance test",
        "p.extra (b.spec.ts) is not a criterion or bug id",
    ]


def test_a_failure_counts_only_when_it_fails_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    flaky = ("tests/acceptance/p/a.spec.ts", "p.a.one", "chromium")
    broken = ("tests/acceptance/p/a.spec.ts", "p.a.two", "chromium")
    open_one = ("tests/acceptance/p/b.spec.ts", "p.b.one", "chromium")
    first = SuiteResult(
        {flaky: "failed", broken: "failed", open_one: "failed"}, [], {flaky: "x", broken: "y"}
    )
    calls: list[tuple[list[str], object]] = []

    def again(*args: object, **options: object) -> SuiteResult:
        calls.append((list(args[2]), options["titles"]))  # type: ignore[call-overload]
        return SuiteResult({flaky: "passed", broken: "failed"}, [], {broken: "y"})

    monkeypatch.setattr(browser, "run_suite", again)
    rerun = Rerun(tmp_path, tmp_path, (4177, 4178), tmp_path / "again", "p", 60)
    result = confirm_failures(first, {flaky, broken}, rerun)
    assert calls == [(["tests/acceptance/p/a.spec.ts"], {"p.a.one", "p.a.two"})]
    assert result.outcomes == {flaky: "passed", broken: "failed", open_one: "failed"}
    assert result.flaky == {flaky} and result.errors == {broken: "y"}


def test_a_criterion_broken_only_in_webkit_is_paid_and_a_rewritten_test_replaces_the_old(
    inputs: CheckInputs, monkeypatch: pytest.MonkeyPatch
) -> None:
    merge = "tests/acceptance/pdf-toolkit/merge.spec.ts"
    one, two = "pdf.merge.reorder", "pdf.merge.output"
    base_tests = {
        (merge, one, "chromium"): "passed", (merge, one, "webkit"): "failed",
        (merge, two, "chromium"): "passed", (merge, two, "webkit"): "passed",
        (EXISTING, "old", "chromium"): "passed",
    }  # fmt: skip
    checked = replace(
        inputs,
        base=BaseResults("a" * 40, {}, {"pdf-toolkit": ProjectRun(base_tests, [])}),
        spec=load_spec(ROOT, "pdf-toolkit"),
    )
    (checked.tree / EXISTING).parent.mkdir(parents=True)
    (checked.tree / EXISTING).write_text("rewritten\n")
    run = check._Run(checked, replaced=[EXISTING])
    run.patch = parse_patch(patch_for(EXISTING, "modified"))
    seen: list[object] = []

    def others(*args: object, **options: object) -> SuiteResult:
        seen.append(options["titles"])
        return SuiteResult(
            {(merge, t, b): "passed" for t in (one, two) for b in ("firefox", "webkit")}, [], {}
        )

    monkeypatch.setattr(check, "run_suite", others)
    chromium = SuiteResult(
        {(merge, one, "chromium"): "passed", (merge, two, "chromium"): "passed", (EXISTING, "new", "chromium"): "passed"},
        [], {},
    )  # fmt: skip
    suite = check._other_browsers(run, chromium)
    assert seen == [{one, two}]
    check._newly_and_replacements(run, suite)
    assert run.newly == [one]
    assert check._failing(run, suite) == []
    failing = replace(suite, outcomes=suite.outcomes | {(merge, two, "webkit"): "failed"})
    assert check._failing(run, failing) == [f"{merge} > {two} [webkit]"]
    run.newly, run.replaced = [], [EXISTING]
    with pytest.raises(HarnessError) as error:
        check._newly_and_replacements(
            run, replace(suite, outcomes={(merge, one, "chromium"): "failed"})
        )
    assert error.value.code == ErrorCode.MINER_PROTECTED_FILE
