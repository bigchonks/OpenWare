import json
import shutil
from pathlib import Path

import pytest

from suite_harness.gates.build import native_headless
from suite_harness.local import base
from suite_harness.local.browser import title_filter
from suite_harness.local.validation import CODE, CodeResult
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project

VALIDATION = "tests/validation/p/a.test.ts"
SCHEMAS = Path(__file__).resolve().parents[4] / "schemas"
PROJECTS = """projects:
  - {id: web, paths: [tools/web/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: [], bundle_budget_kb: 100}
  - {id: app, kind: native, paths: [tools/app/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: [], bundle_budget_kb: 100}
"""


def test_the_title_filter_matches_whole_titles_at_the_end() -> None:
    assert title_filter({"p.a.one", "p.a-two"}) == ("--grep", r"(?:^|\s)(?:p\.a\-two|p\.a\.one)$")


def test_a_base_builds_a_native_tools_headless_binary_only_for_a_native_project_and_only_once(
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
    assert ran[before:] == list(native_headless("app"))


def _project(name: str, validation: tuple[str, ...] = ()) -> Project:
    return Project(name, (f"tools/{name}/**",), 0, (), (), 100, validation_dirs=validation)


def test_only_another_projects_files_and_unread_files_leave_a_projects_results_standing() -> None:
    shared = ("tests/validation/audio",)
    known = {
        "pdf-toolkit": _project("pdf-toolkit"),
        "audio-editor": _project("audio-editor", (*shared, "tests/validation/audio-editor")),
        "audio-editor-native": _project(
            "audio-editor-native", (*shared, "tests/validation/audio-editor-native")
        ),
    }
    for path in (
        "tools/audio-editor-native/src/main.rs",
        "tests/validation/audio-editor-native/a.test.ts",
        "product/spec/audio-editor-native.yaml",
        "tools/pdf-toolkit/src/a.ts",
        "tests/validation/pdf-toolkit/a.test.ts",
        "docs/guide.md",
        "subnet/agent-miner/src/x.py",
    ):
        assert not base.affected(known, "audio-editor", [path]), path
    for path in (
        "tools/audio-editor/src/a.ts",
        "tests/validation/audio/a.test.ts",
        "tests/validation/audio-editor/a.test.ts",
        "product/spec/audio-editor.yaml",
        "product/projects.yaml",
        "packages/tool-sdk/src/headless/audio.ts",
        "tests/harness/validation.ts",
        "pnpm-lock.yaml",
    ):
        assert base.affected(known, "audio-editor", [path]), path
    assert base.affected(known, "audio-editor-native", ["tests/validation/audio/a.test.ts"])
    assert not base.affected(known, "audio-editor-native", ["tools/audio-editor/src/a.ts"])
    assert not base.affected(known, "pdf-toolkit", ["tests/validation/audio/a.test.ts"])


def test_results_from_before_code_tests_are_ignored_and_results_carry_over(tmp_path: Path) -> None:
    commit = "c" * 40
    folder = tmp_path / "bases" / commit
    folder.mkdir(parents=True)
    browser = {("tests/acceptance/p/a.spec.ts", "p.a.one", "chromium"): "passed"}
    old = base.BaseResults(commit, {}, {"p": base.ProjectRun(browser, [])})
    (folder / "results.json").write_text(json.dumps(old.to_dict()))
    (folder / "projects").mkdir()
    (folder / "projects/q.json").write_text(
        json.dumps({"project": "q", "tests": [], "axe": [], "metrics": {}})
    )
    assert base.load_base(tmp_path, commit) is None
    tests = {(VALIDATION, "p.a.one", CODE): "passed"}
    metrics = {"tools": {"p": {"lines": 5}, "q": {"lines": 99}}}
    base.save_project(tmp_path, commit, "p", "p", base.ProjectRun(tests, []), metrics)
    found = base.load_base(tmp_path, commit)
    assert found is not None and set(found.results.projects) == {"p"}
    assert found.results.projects["p"].acceptance("p") == {"p.a.one": "passed"}
    assert found.results.metrics == {"tools": {"p": {"lines": 5}}}
    assert base.reuse_project(tmp_path, "p", "p", commit, "d" * 40)
    moved = base.load_base(tmp_path, "d" * 40)
    assert moved is not None and moved.results.projects["p"].tests == tests
    assert not base.reuse_project(tmp_path, "r", "r", commit, "e" * 40)


def test_a_base_whose_validation_tests_do_not_run_is_broken(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "tests/validation/p").mkdir(parents=True)
    (tmp_path / VALIDATION).write_text("")
    (tmp_path / "product").mkdir()
    shutil.copytree(SCHEMAS, tmp_path / "schemas")
    (tmp_path / "product/scoring.yaml").write_text(
        (SCHEMAS.parent / "product/scoring.yaml").read_text()
    )
    project = _project("p")
    found = CodeResult({(VALIDATION, "p.a.one", CODE): "failed"}, {})
    monkeypatch.setattr(base, "run_validation", lambda *_, **__: found)
    assert base.code_run(tmp_path, project, tmp_path / "out", "c" * 40).tests == found.outcomes
    monkeypatch.setattr(base, "run_validation", lambda *_, **__: CodeResult({}, {}, ran=False))
    with pytest.raises(HarnessError) as error:
        base.code_run(tmp_path, project, tmp_path / "out", "c" * 40)
    assert error.value.code == ErrorCode.VALIDATOR_BASE_BROKEN


PACKAGE_SCRIPT = """#!/usr/bin/env bash
echo "run${2:+ $2}" >>"$(dirname "$0")/../runs.txt"
echo "windows: skipped, the MinGW compiler is not installed"
[ -f "$(dirname "$0")/../broken" ] && { echo "linux: the build failed"; exit 1; }
mkdir -p "tools/$1/dist"
echo app >"tools/$1/dist/$1-linux-x86_64.tar.gz"
echo "linux: packaged $1-linux-x86_64.tar.gz, 4 bytes"
"""


def _built_base(cache: Path, commit: str) -> Path:
    repo = cache / "bases" / commit / "repo"
    (repo / "product").mkdir(parents=True)
    (repo / "product/projects.yaml").write_text(PROJECTS)
    shutil.copytree(SCHEMAS, repo / "schemas")
    (repo / "scripts").mkdir()
    (repo / "scripts/native-package.sh").write_text(PACKAGE_SCRIPT)
    return repo


def test_a_native_tool_is_packaged_once_and_its_downloads_carry_over(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    outcome = base.package_native(tmp_path, "c1", "app")
    assert outcome.splitlines() == [
        "windows: skipped, the MinGW compiler is not installed",
        "linux: packaged app-linux-x86_64.tar.gz, 4 bytes",
    ]
    assert base.package_native(tmp_path, "c1", "app") == outcome
    assert (repo / "runs.txt").read_text().splitlines() == ["run"]

    later = _built_base(tmp_path, "c2")
    assert base.package_outcome(tmp_path, "c2", "app") is None
    assert base.reuse_package(tmp_path, "app", "tools/app", "c1", "c2")
    assert (later / "tools/app/dist/app-linux-x86_64.tar.gz").read_text() == "app\n"
    assert base.package_outcome(tmp_path, "c2", "app") == outcome
    assert not base.reuse_package(tmp_path, "app", "tools/app", "c0", "c2")


def test_a_package_that_fails_is_recorded_and_not_tried_again(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    (repo / "broken").touch()
    outcome = base.package_native(tmp_path, "c1", "app", ("windows",))
    assert outcome.splitlines()[-2:] == ["linux: the build failed", "not packaged"]
    assert base.package_native(tmp_path, "c1", "app", ("windows",)) == outcome
    assert (repo / "runs.txt").read_text().splitlines() == ["run windows"], "the systems are passed"
    assert not base.reuse_package(tmp_path, "app", "tools/app", "c1", "c2")


def test_a_dropped_tree_keeps_its_results_and_is_built_again_when_asked(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    directory = repo.parent
    for marker in ("built", "headless-app", "package-app", "package-app.settings"):
        (directory / marker).write_text("c1")
    run = base.ProjectRun({(VALIDATION, "p.a", CODE): "passed"}, [])
    base.save_project(tmp_path, "c1", "app", "app", run, {})

    with base.exclusive(directory / "prepare-app.lock"):
        assert not base.drop_tree(tmp_path, "c1"), "a base being checked keeps its tree"
    assert repo.is_dir() and (directory / "built").is_file()

    assert base.drop_tree(tmp_path, "c1")
    left = sorted(path.name for path in directory.iterdir())
    assert left == ["build.lock", "prepare-app.lock", "projects"]
    found = base.load_base(tmp_path, "c1")
    assert found is not None and found.results.projects["app"] == run
    assert base.package_outcome(tmp_path, "c1", "app") is None
    assert not base.drop_tree(tmp_path, "c1"), "nothing is left to remove"

    with base.exclusive(directory / "build.lock"):
        assert not base.drop_base(tmp_path, "c1")
    assert base.drop_base(tmp_path, "c1") and not directory.exists()


def test_downloads_stand_until_what_they_are_built_from_changes() -> None:
    assert not base.package_affected("tools/app", ["tools/web/src/a.ts", "tests/validation/x.ts"])
    assert not base.package_affected("tools/app", ["tools/app-two/src/main.rs", "docs/devsim.md"])
    for path in (
        "tools/app/src/main.rs",
        "tools/app/Cargo.lock",
        "packages/tool-sdk/styles/theme.json",
        "rust-toolchain.toml",
        "scripts/native-package.sh",
        "product/devsim.yaml",
    ):
        assert base.package_affected("tools/app", [path])
