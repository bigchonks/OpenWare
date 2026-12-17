import json
import shutil
from dataclasses import replace
from pathlib import Path
from typing import get_args, get_type_hints

import pytest

from openware_harness.local import browser, check
from openware_harness.local.base import BaseResults, ProjectRun, acceptance_outcomes
from openware_harness.local.browser import OpenwareResult, Rerun, confirm_failures
from openware_harness.local.check import (
    CheckInputs,
    refused_replacements,
    replaced_tests,
    run_check,
)
from openware_harness.local.validation import CODE, CodeResult, coverage_problems
from openware_harness.patch import parse_patch
from openware_shared.devsim import DevsimSettings
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import load_project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import Spec, load_spec

ROOT = find_root(Path(__file__))
EXISTING = "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts"


def test_the_report_schema_takes_every_mode_a_check_runs_in() -> None:
    schema = json.loads((ROOT / "schemas/check-report.schema.json").read_text())
    modes = get_args(get_type_hints(CheckInputs)["mode"])
    assert schema["properties"]["mode"]["enum"] == list(modes)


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
        scoring=load_scoring(ROOT), devsim=DevsimSettings(("pdf-toolkit",), 60, {"tests": 1.0}),
        ports=(4177, 4178), work=tmp_path / "work",
    )  # fmt: skip


@pytest.mark.parametrize("status", ["modified", "deleted"])
def test_rewritten_or_deleted_browser_tests_are_found(tmp_path: Path, status: str) -> None:
    (tmp_path / EXISTING).parent.mkdir(parents=True)
    (tmp_path / EXISTING).write_text("test\n")
    added = "tools/pdf-toolkit/tests/e2e/merge/new.spec.ts"
    patch = parse_patch(patch_for(EXISTING, status) + patch_for(added, "added"))
    assert replaced_tests(patch, tmp_path, "tools/pdf-toolkit") == [EXISTING]


def test_a_test_may_be_replaced_only_where_a_validation_test_of_its_feature_newly_passes() -> None:
    spec = load_spec(ROOT, "pdf-toolkit")
    loose = "tools/pdf-toolkit/tests/e2e/smoke.spec.ts"
    split = "tools/pdf-toolkit/tests/e2e/split/split.spec.ts"
    replaced = [EXISTING, split, loose]
    tool = "tools/pdf-toolkit"
    assert refused_replacements(replaced, ["pdf.merge.add"], spec, tool) == [split, loose]
    assert refused_replacements(replaced, [], spec, tool) == replaced
    assert (
        refused_replacements([EXISTING], ["pdf.merge.add", "pdf.split.extract"], spec, tool) == []
    )


def test_changes_outside_the_tool_are_refused_before_any_command_runs(inputs: CheckInputs) -> None:
    report = run_check(
        replace(inputs, patch=patch_for("tests/validation/pdf-toolkit/rotate.test.ts", "modified"))
    ).data
    assert report["error"]["code"] == "MINER_PROTECTED_FILE"
    assert report["score"] is None and report["tests"] == []


def test_outcomes_come_from_the_code_tests_by_title() -> None:
    tests = {
        ("tests/validation/p/a.test.ts", "p.a.one", CODE): "failed",
        ("tests/validation/p/a.test.ts", "p.a.two", CODE): "passed",
        ("tests/acceptance/p/a.spec.ts", "p.a.three", "chromium"): "passed",
    }
    assert acceptance_outcomes(tests, "p") == {"p.a.one": "failed", "p.a.two": "passed"}


def test_coverage_needs_one_test_per_id_and_no_unknown_titles() -> None:
    titles = [
        ("a.test.ts", "p.one"),
        ("a.test.ts", "p.two"),
        ("b.test.ts", "p.two"),
        ("b.test.ts", "p.extra"),
    ]
    assert coverage_problems(["p.one", "p.two", "p.three"], titles) == [
        "p.two has 2 validation tests: a.test.ts, b.test.ts",
        "p.three has no validation test",
        "p.extra (b.test.ts) is not a criterion or bug id",
    ]
    hostile = [("hostile.test.ts", "edit.cut takes bad input")]
    assert coverage_problems([], hostile, ["edit.cut", "edit.copy"]) == [
        "edit.copy takes bad input has no test"
    ]
    assert coverage_problems([], hostile) == [
        "edit.cut takes bad input (hostile.test.ts) is not a criterion or bug id"
    ]


def test_a_browser_failure_counts_only_when_it_fails_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    flaky = ("tests/harness/interface-check.spec.ts", "edit.undo: Ctrl+Z", "chromium")
    broken = ("tests/harness/interface-check.spec.ts", "edit.redo: Ctrl+Y", "chromium")
    open_one = ("tools/p/tests/e2e/b.spec.ts", "b", "chromium")
    first = OpenwareResult(
        {flaky: "failed", broken: "failed", open_one: "failed"}, [], {flaky: "x", broken: "y"}
    )
    calls: list[tuple[list[str], object]] = []

    def again(*args: object, **options: object) -> OpenwareResult:
        calls.append((list(args[2]), options["titles"]))  # type: ignore[call-overload]
        return OpenwareResult({flaky: "passed", broken: "failed"}, [], {broken: "y"})

    monkeypatch.setattr(browser, "run_openware", again)
    rerun = Rerun(tmp_path, tmp_path, (4177, 4178), tmp_path / "again", "p", 60)
    result = confirm_failures(first, {flaky, broken}, rerun)
    assert calls == [(["tests/harness/interface-check.spec.ts"], {flaky[1], broken[1]})]
    assert result.outcomes == {flaky: "passed", broken: "failed", open_one: "failed"}
    assert result.flaky == {flaky} and result.errors == {broken: "y"}


ROTATE = "tests/validation/pdf-toolkit/rotate.test.ts"


def _validation_inputs(inputs: CheckInputs, base: dict[tuple[str, str, str], str]) -> CheckInputs:
    for name in ("rotate", "merge"):
        path = inputs.tree / f"tests/validation/pdf-toolkit/{name}.test.ts"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("")
    return replace(
        inputs,
        base=BaseResults("a" * 40, {}, {"pdf-toolkit": ProjectRun(base, [])}),
        spec=load_spec(ROOT, "pdf-toolkit"),
    )


def test_a_validation_test_that_passed_on_the_base_must_pass_and_gets_one_more_run(
    inputs: CheckInputs, monkeypatch: pytest.MonkeyPatch
) -> None:
    flaky, kept, new = (ROTATE, "pdf.rotate.selected", CODE), (ROTATE, "pdf.rotate.all", CODE), (
        "tests/validation/pdf-toolkit/merge.test.ts", "pdf.merge.add", CODE,
    )  # fmt: skip
    checked = _validation_inputs(inputs, {flaky: "passed", kept: "passed", new: "failed"})
    runs: list[list[str]] = []

    def validation(
        tree: Path, project: object, files: list[str], out: Path, **_: object
    ) -> CodeResult:
        runs.append(files)
        if len(runs) == 1:
            return CodeResult({flaky: "failed", kept: "passed", new: "passed"}, {flaky: "timing"})
        return CodeResult({flaky: "passed", kept: "passed"}, {})

    monkeypatch.setattr(check, "run_validation", validation)
    run = check._Run(checked)
    check._validation(run)
    assert runs[1] == [ROTATE], "only the failing test's file runs again"
    assert run.flaky == {flaky} and run.newly == ["pdf.merge.add"]

    def broken(tree: Path, project: object, files: list[str], out: Path, **_: object) -> CodeResult:
        return CodeResult({flaky: "passed", kept: "failed", new: "passed"}, {kept: "no rotation"})

    monkeypatch.setattr(check, "run_validation", broken)
    with pytest.raises(HarnessError) as error:
        check._validation(check._Run(checked))
    assert error.value.code == ErrorCode.MINER_TESTS
    assert (
        f"{ROTATE} > pdf.rotate.all" in error.value.message and "no rotation" in error.value.message
    )


def test_a_test_the_owners_code_skips_fails_nothing(
    inputs: CheckInputs, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow = ("tests/validation/pdf-toolkit/hostile.test.ts", "pages.rotate takes bad input", CODE)
    gone = (ROTATE, "pdf.rotate.all", CODE)
    checked = _validation_inputs(inputs, {slow: "passed", gone: "passed"})
    runs: list[list[str]] = []

    def validation(
        tree: Path, project: object, files: list[str], out: Path, **_: object
    ) -> CodeResult:
        runs.append(files)
        return CodeResult({slow: "skipped", gone: "passed"}, {})

    monkeypatch.setattr(check, "run_validation", validation)
    check._validation(check._Run(checked))
    assert len(runs) == 1, "a skipped test is not run again"

    def missing(
        tree: Path, project: object, files: list[str], out: Path, **_: object
    ) -> CodeResult:
        return CodeResult({slow: "skipped"}, {})

    monkeypatch.setattr(check, "run_validation", missing)
    with pytest.raises(HarnessError) as error:
        check._validation(check._Run(checked))
    assert "pdf.rotate.all" in error.value.message, "a test with no outcome still fails"


def test_validation_that_leaves_no_report_runs_once_more_before_the_change_is_blamed(
    inputs: CheckInputs, monkeypatch: pytest.MonkeyPatch
) -> None:
    kept = (ROTATE, "pdf.rotate.all", CODE)
    checked = _validation_inputs(inputs, {kept: "passed"})
    answers = [CodeResult({}, {}, ran=False, log="Killed"), CodeResult({kept: "passed"}, {})]
    runs: list[Path] = []

    def validation(
        tree: Path, project: object, files: list[str], out: Path, **_: object
    ) -> CodeResult:
        runs.append(out)
        return answers[min(len(runs), len(answers)) - 1]

    monkeypatch.setattr(check, "run_validation", validation)
    run = check._Run(checked)
    check._validation(run)
    assert runs == [checked.work / "validation"] * 2
    assert run.code is not None and run.code.outcomes == {kept: "passed"}

    runs.clear()
    answers[1] = answers[0]
    with pytest.raises(HarnessError, match="did not run") as error:
        check._validation(check._Run(checked))
    assert error.value.code == ErrorCode.MINER_TESTS and len(runs) == 2

    runs.clear()
    answers[0] = CodeResult({}, {}, ran=False, timed_out=True, log="a.test.ts\nStopped after 600")
    with pytest.raises(HarnessError) as error:
        check._validation(check._Run(checked))
    assert len(runs) == 1, "a run that used up its time is not run again"
    assert error.value.code == ErrorCode.MINER_TIMEOUT, "though it left no report"
    assert "a.test.ts" in error.value.message, "the log's end names the test that hung"


def test_a_native_tools_static_steps_run_one_at_a_time(
    inputs: CheckInputs, monkeypatch: pytest.MonkeyPatch
) -> None:
    at_once: list[object] = []
    monkeypatch.setattr(check, "run_sequence", lambda *_, **__: None)
    monkeypatch.setattr(check, "run_static", lambda *args, **_: at_once.append(args[-1]))
    inputs.work.mkdir(parents=True)
    (inputs.work / "metrics.json").write_text("{}")
    native = replace(inputs.project, kind="native")
    check._static_and_build(check._Run(inputs))
    check._static_and_build(check._Run(replace(inputs, project=native)))
    assert at_once == [inputs.jobs, 1], "Cargo locks the build directory lint and tests share"
