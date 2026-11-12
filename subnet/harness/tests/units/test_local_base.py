import json
import shutil
from pathlib import Path
from typing import Any

import pytest

from suite_harness.gates.build import native_build
from suite_harness.local import base, browser
from suite_harness.local.base import ProjectRun, _project_run, _Suite
from suite_harness.local.browser import SuiteResult, title_filter
from suite_shared.projects import Project

ACCEPTANCE = "tests/acceptance/p/a.spec.ts"
TOOL = "tools/p/tests/e2e/a/t.spec.ts"
SCHEMAS = Path(__file__).resolve().parents[4] / "schemas"
PROJECTS = """projects:
  - {id: web, paths: [tools/web/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: [], bundle_budget_kb: 100}
  - {id: app, kind: native, paths: [tools/app/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: [], bundle_budget_kb: 100}
"""


def test_the_title_filter_matches_whole_titles_at_the_end() -> None:
    assert title_filter({"p.a.one", "p.a-two"}) == ("--grep", r"(?:^|\s)(?:p\.a\-two|p\.a\.one)$")


def test_a_base_runs_met_criteria_in_every_browser_and_confirms_expected_failures(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[list[str], tuple[str, ...], Any]] = []
    answers = {
        ("chromium",): {
            (ACCEPTANCE, "p.a.one", "chromium"): "passed",
            (ACCEPTANCE, "p.a.two", "chromium"): "failed",
            (ACCEPTANCE, "p.a.three", "chromium"): "failed",
            (TOOL, "works", "chromium"): "passed",
        },
        ("firefox", "webkit"): {
            (TOOL, "works", "firefox"): "passed",
            (TOOL, "works", "webkit"): "passed",
            (ACCEPTANCE, "p.a.one", "firefox"): "passed",
            (ACCEPTANCE, "p.a.one", "webkit"): "failed",
        },
    }

    def fake(
        *args: Any, browsers: tuple[str, ...] = ("chromium",), titles: Any = None, **_: Any
    ) -> SuiteResult:
        files = list(args[2])
        calls.append((files, browsers, titles))
        found = answers.get(
            browsers, answers[("firefox", "webkit")] if "webkit" in browsers else {}
        )
        outcomes = {
            k: o for k, o in found.items() if k[0] in files and (titles is None or k[1] in titles)
        }
        if titles == {"p.a.two"}:
            outcomes = {(ACCEPTANCE, "p.a.two", "chromium"): "passed"}
        return SuiteResult(outcomes, [], {})

    monkeypatch.setattr(base, "run_suite", fake)
    monkeypatch.setattr(browser, "run_suite", fake)
    suite = _Suite(tmp_path, "p", [ACCEPTANCE, TOOL], (4177, 4178), tmp_path, "p", 60, 1, "c" * 40)
    previous = ProjectRun({(ACCEPTANCE, "p.a.two", "chromium"): "passed"}, [])
    run = _project_run(suite, previous)
    assert run.acceptance("p") == {"p.a.one": "failed", "p.a.two": "passed", "p.a.three": "failed"}
    assert ([TOOL], ("firefox", "webkit"), None) in calls
    assert ([ACCEPTANCE], ("firefox", "webkit"), {"p.a.one", "p.a.two"}) in calls
    assert ([ACCEPTANCE], ("chromium",), {"p.a.two"}) in calls, "met before, so confirmed"
    assert ([ACCEPTANCE], ("webkit",), {"p.a.one"}) in calls, "other browsers are confirmed"
    assert not any(titles and "p.a.three" in titles for _, _, titles in calls)


def test_a_base_builds_a_native_tool_only_for_a_project_that_is_one_and_only_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[tuple[str, ...]] = []

    def clone(_source: Path, target: Path, _commit: str) -> Path:
        (target / "product").mkdir(parents=True)
        (target / "product/projects.yaml").write_text(PROJECTS)
        shutil.copytree(SCHEMAS, target / "schemas")
        return target

    monkeypatch.setattr(base, "clone", clone)
    monkeypatch.setattr(base, "build_command", lambda *_, **__: ("turbo", "build"))
    monkeypatch.setattr(base, "_run_or_fail", lambda argv, *_: ran.append(argv))
    commit, cache = "c" * 40, tmp_path / "cache"

    base.built_tree(tmp_path, commit, cache, ("web",))
    assert ran[-1] == ("turbo", "build")
    before = len(ran)
    base.built_tree(tmp_path, commit, cache, ("app",))
    base.built_tree(tmp_path, commit, cache, ("app",))
    assert ran[before:] == list(native_build("app"))


def _project(name: str) -> Project:
    return Project(name, (f"tools/{name}/**",), 0, (), (), 100)


def test_only_another_projects_files_and_unread_files_leave_a_projects_results_standing() -> None:
    known = {n: _project(n) for n in ("pdf-toolkit", "audio-editor", "audio-editor-native")}
    for path in (
        "tools/audio-editor-native/src/main.rs",
        "tests/acceptance/audio-editor-native/a.spec.ts",
        "product/spec/audio-editor-native.yaml",
        "tools/pdf-toolkit/src/a.ts",
        "docs/guide.md",
        "subnet/agent-miner/src/x.py",
    ):
        assert not base.affected(known, "audio-editor", [path]), path
    for path in (
        "tools/audio-editor/src/a.ts",
        "tests/acceptance/audio-editor/a.spec.ts",
        "product/spec/audio-editor.yaml",
        "product/projects.yaml",
        "packages/sdk/src/a.ts",
        "tests/harness/playwright.config.ts",
        "pnpm-lock.yaml",
    ):
        assert base.affected(known, "audio-editor", [path]), path
    assert not base.affected(known, "audio-editor-native", ["tools/audio-editor/src/a.ts"])


def test_each_projects_file_lies_over_the_one_file_earlier_versions_wrote(tmp_path: Path) -> None:
    commit = "c" * 40
    old_tests = {(ACCEPTANCE, "p.a.one", "chromium"): "failed"}
    whole = base.BaseResults(
        commit,
        {"tools": {"p": {"lines": 1}, "q": {"lines": 2}}},
        {"p": base.ProjectRun(old_tests, []), "q": base.ProjectRun(old_tests, [])},
    )
    folder = tmp_path / "bases" / commit
    folder.mkdir(parents=True)
    (folder / "results.json").write_text(json.dumps(whole.to_dict()))
    new_tests = {(ACCEPTANCE, "p.a.one", "chromium"): "passed"}
    metrics = {"tools": {"p": {"lines": 5}, "q": {"lines": 99}}}
    base.save_project(tmp_path, commit, "p", "p", base.ProjectRun(new_tests, []), metrics)
    found = base.load_base(tmp_path, commit)
    assert found is not None
    assert found.results.projects["p"].tests == new_tests
    assert found.results.projects["q"].tests == old_tests
    assert found.results.metrics["tools"] == {"p": {"lines": 5}, "q": {"lines": 2}}
    assert base.load_base(tmp_path, "d" * 40) is None
    assert base.reuse_project(tmp_path, "q", "q", commit, "d" * 40)
    moved = base.load_base(tmp_path, "d" * 40)
    assert moved is not None and moved.results.metrics == {"tools": {"q": {"lines": 2}}}
    assert not base.reuse_project(tmp_path, "r", "r", commit, "e" * 40)


def test_the_merging_checks_first_run_takes_the_first_runs_place(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[list[str], tuple[str, ...]]] = []

    def fake(*args: Any, browsers: tuple[str, ...] = ("chromium",), **_: Any) -> SuiteResult:
        calls.append((list(args[2]), browsers))
        return SuiteResult({}, [], {})

    monkeypatch.setattr(base, "run_suite", fake)
    monkeypatch.setattr(browser, "run_suite", fake)
    checked = SuiteResult(
        {
            (ACCEPTANCE, "p.a.one", "chromium"): "passed",
            (ACCEPTANCE, "p.a.one", "firefox"): "passed",
        },
        [{"id": "label"}],
        {},
        files=[TOOL, ACCEPTANCE],
    )
    base.save_seed(tmp_path / "seed.json", checked)
    seed = base.load_seed(tmp_path / "seed.json")
    assert seed is not None and set(seed.outcomes) == {(ACCEPTANCE, "p.a.one", "chromium")}
    suite = _Suite(tmp_path, "p", [ACCEPTANCE, TOOL], (4177, 4178), tmp_path, "p", 60, 1, "c" * 40)
    run = _project_run(suite, None, seed)
    assert ([ACCEPTANCE, TOOL], ("chromium",)) not in calls
    assert run.tests[(ACCEPTANCE, "p.a.one", "chromium")] == "passed" and run.axe == [
        {"id": "label"}
    ]
    calls.clear()
    other = SuiteResult(seed.outcomes, [], {}, files=[ACCEPTANCE])
    _project_run(suite, None, other)
    assert ([ACCEPTANCE, TOOL], ("chromium",)) in calls, "a seed of other files is not used"
