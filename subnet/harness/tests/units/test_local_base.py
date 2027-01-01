import hashlib
import json
import re
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from openware_harness.gates.build import Step, native_headless
from openware_harness.local import base
from openware_harness.local.browser import exact_tests, title_filter
from openware_harness.local.run import run_command
from openware_harness.local.validation import CODE, CodeResult
from openware_harness.sandbox.docker import KILLED, StepResult
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project

VALIDATION = "tests/validation/p/a.test.ts"
SCHEMAS = Path(__file__).resolve().parents[4] / "schemas"
PROJECTS = """projects:
  - {id: web, paths: [tools/web/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: []}
  - {id: app, kind: native, paths: [tools/app/**], emission_share: 0, allowed_capabilities: [],
     allowed_packages: []}
"""
RUSTC_KILLED = """error: could not compile `app` (bin "headless")

Caused by:
  process didn't exit successfully: `rustc --crate-name headless` (signal: 9, SIGKILL: kill)
"""


@pytest.fixture(autouse=True)
def packaging_on_this_machine(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, str]]:
    """The packaging scripts here are stand-ins, run on this machine instead of in the packaging
    sandbox, which needs Docker. Each run's settings are noted: they are all it gets."""
    given: list[dict[str, str]] = []

    def step(command, repo, env, log, timeout, writes=(), reads=()):  # type: ignore[no-untyped-def]
        given.append(env)
        return run_command(command, repo, {"PATH": "/usr/bin:/bin", **env}, timeout, log)

    monkeypatch.setattr(base, "packaging_step", step)
    return given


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

    def run_command(argv: tuple[str, ...], *_: object, **__: object) -> StepResult:
        ran.append(argv)
        return StepResult(0, "")

    monkeypatch.setattr(base, "clone", clone)
    monkeypatch.setattr(base, "build_command", lambda *_, **__: ("turbo", "build"))
    monkeypatch.setattr(base, "run_command", run_command)
    commit, cache = "c" * 40, tmp_path / "cache"

    base.built_tree(tmp_path, commit, cache, ("web",))
    assert ran[-1] == ("turbo", "build")
    before = len(ran)
    base.built_tree(tmp_path, commit, cache, ("app",))
    base.built_tree(tmp_path, commit, cache, ("app",))
    assert ran[before:] == list(native_headless("app"))


def test_with_the_sandbox_an_install_copies_and_is_sealed_and_only_the_build_writes_turbo(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[tuple[str, tuple[Path, ...]]] = []
    sealed: list[tuple[str, Path]] = []

    def run_command(argv: tuple[str, ...], *_: object, writes: tuple[Path, ...] = ()) -> StepResult:
        ran.append((" ".join(argv[:3]), writes))
        return StepResult(0 if argv[1] == "install" else 1, "")

    monkeypatch.setattr(base, "run_command", run_command)
    monkeypatch.setattr(base, "build_command", lambda *_, **__: ("pnpm", "turbo", "build"))
    monkeypatch.setattr(base.sandbox, "active", object)
    monkeypatch.setattr(base.sandbox, "seal", lambda path, keep=(): sealed.append(("seal", path)))
    monkeypatch.setattr(base.sandbox, "hand_over", lambda path: sealed.append(("hand over", path)))
    monkeypatch.setattr(base.sandbox, "seal_entries", lambda path: sealed.append(("entries", path)))
    repo, cache = tmp_path / "repo", tmp_path / "cache"
    with pytest.raises(HarnessError):
        base.build_tree(repo, cache, tmp_path / "logs", "c" * 40, projects=())
    install = base.install_command(cache / "pnpm-store", copy=True)
    assert "--package-import-method=copy" in install
    assert ran == [
        (" ".join(install[:3]), (cache / "pnpm-store",)),
        ("pnpm turbo build", (cache / "turbo",)),
    ]
    assert sealed == [
        ("seal", repo / "node_modules"),
        ("hand over", repo),
        ("entries", cache / "turbo"),
    ], "a build that fails still has what it added to the cache sealed"


def test_a_built_base_has_its_dependencies_and_vendored_crates_sealed_before_it_is_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    commit, cache = "c" * 40, tmp_path / "cache"
    repo = cache / "bases" / commit / "repo"
    (repo / "product").mkdir(parents=True)
    (repo / "product/projects.yaml").write_text(PROJECTS)
    shutil.copytree(SCHEMAS, repo / "schemas")
    (repo.parent / "built").write_text(commit)
    (repo.parent / "headless-app").write_text(commit)
    sealed: list[Path] = []
    monkeypatch.setattr(base.sandbox, "seal", lambda path, keep=(): sealed.append(path))
    base.built_tree(tmp_path, commit, cache, ("app",))
    assert sealed == [repo / "node_modules", repo / "target/native-vendor"]


def test_only_a_tool_that_does_not_compile_is_recorded_as_having_no_headless_binary(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    commit, cache = "c" * 40, tmp_path / "cache"
    directory = cache / "bases" / commit
    (directory / "repo/product").mkdir(parents=True)
    (directory / "repo/product/projects.yaml").write_text(PROJECTS)
    shutil.copytree(SCHEMAS, directory / "repo/schemas")
    (directory / "built").write_text(commit)
    marker = directory / "headless-app"
    results: dict[str, StepResult] = {}

    def run_command(argv: tuple[str, ...], *_: object, **__: object) -> StepResult:
        return results.get(argv[0], StepResult(0, ""))

    monkeypatch.setattr(base, "run_command", run_command)
    cases = [
        ("bash", StepResult(1, "could not resolve host"), ErrorCode.VALIDATOR_INTERNAL),
        ("bash", StepResult(124, "", timed_out=True), ErrorCode.VALIDATOR_INTERNAL),
        ("cargo", StepResult(-15, "Compiling app"), ErrorCode.VALIDATOR_INTERNAL),
        ("cargo", StepResult(KILLED, "Compiling app"), ErrorCode.VALIDATOR_INTERNAL),
        ("cargo", StepResult(101, "No space left on device"), ErrorCode.VALIDATOR_INTERNAL),
        ("cargo", StepResult(101, RUSTC_KILLED), ErrorCode.VALIDATOR_INTERNAL),
        ("cargo", StepResult(124, "", timed_out=True), ErrorCode.VALIDATOR_BASE_BROKEN),
    ]
    for program, result, code in cases:
        results = {program: result}
        with pytest.raises(HarnessError) as error:
            base.built_tree(tmp_path, commit, cache, ("app",))
        assert error.value.code == code, result
        assert not marker.exists(), "nothing says the tool does not compile"

    results = {"cargo": StepResult(101, "error[E0425]: cannot find value")}
    base.built_tree(tmp_path, commit, cache, ("app",))
    assert marker.read_text().startswith("not built: ") and "E0425" in marker.read_text()


def _project(name: str, validation: tuple[str, ...] = ()) -> Project:
    return Project(name, (f"tools/{name}/**",), 0, (), (), validation_dirs=validation)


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
    killed = CodeResult({}, {}, ran=False, fault="was killed")
    monkeypatch.setattr(base, "run_validation", lambda *_, **__: killed)
    with pytest.raises(HarnessError, match="was killed on this machine") as error:
        base.code_run(tmp_path, project, tmp_path / "out", "c" * 40)
    assert error.value.code == ErrorCode.VALIDATOR_INTERNAL, "the base is prepared again"


def test_a_bases_static_steps_fail_it_only_by_its_own_fault_and_a_native_tools_run_in_turn(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "product").mkdir()
    (tmp_path / "product/projects.yaml").write_text(PROJECTS)
    shutil.copytree(SCHEMAS, tmp_path / "schemas")
    (tmp_path / "product/scoring.yaml").write_text(
        (SCHEMAS.parent / "product/scoring.yaml").read_text()
    )
    jobs: list[int] = []
    errors: list[HarnessError] = []

    def run_static(steps: list[Step], *args: object, **_: object) -> None:
        jobs.append(args[-1])  # type: ignore[arg-type]
        assert "rust-lint" not in [step.name for step in steps] or args[-1] == 1
        if errors:
            raise errors[0]

    monkeypatch.setattr(base, "run_static", run_static)
    base.check_static(tmp_path, ("web", "app"), tmp_path / "logs", "c" * 40, 3)
    assert jobs == [3, 1], "Cargo locks the build directory a native tool's steps share"

    errors.append(HarnessError(ErrorCode.MINER_LINT, "lint failed", "lint"))
    with pytest.raises(HarnessError, match="fails the lint step for web") as error:
        base.check_static(tmp_path, ("web",), tmp_path / "logs", "c" * 40)
    assert error.value.code == ErrorCode.VALIDATOR_BASE_BROKEN
    errors[0] = HarnessError(ErrorCode.VALIDATOR_INTERNAL, "lint was killed", "lint")
    with pytest.raises(HarnessError) as error:
        base.check_static(tmp_path, ("web",), tmp_path / "logs", "c" * 40)
    assert error.value is errors[0], "the machine's fault does not mark the base as broken"


PACKAGE_SCRIPT = """#!/usr/bin/env bash
echo "run${2:+ $2}" >>"$(dirname "$0")/../runs.txt"
[ -f "$(dirname "$0")/../stopped" ] && kill -TERM $$
[ -f "$(dirname "$0")/../compiler-killed" ] && { echo "rustc (signal: 9, SIGKILL: kill)"; exit 101; }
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


SIGNED = "ab" * 64


def _signer(calls: list[tuple[str, str, str, str]], fails: bool = False) -> base.Signer:
    def sign(tool: str, version: str, system: str, sha256: str) -> str:
        calls.append((tool, version, system, sha256))
        if fails:
            raise ConnectionError("the release service is unreachable")
        return SIGNED

    return sign


def test_packaging_gets_only_its_settings_and_the_service_signs_each_download(
    tmp_path: Path, packaging_on_this_machine: list[dict[str, str]]
) -> None:
    repo = _built_base(tmp_path, "c1")
    (repo / "scripts/native-package.sh").write_text(
        PACKAGE_SCRIPT
        + 'sha=$(sha256sum "tools/$1/dist/$1-linux-x86_64.tar.gz" | cut -d" " -f1)\n'
        + 'echo "[{\\"os\\":\\"linux\\",\\"arch\\":\\"x86_64\\",\\"file\\":\\"$1-linux-x86_64.tar.gz\\",'
        + '\\"size\\":4,\\"sha256\\":\\"$sha\\"}]" >"tools/$1/dist/downloads.json"\n'
        + 'echo "$OPENWARE_APP_VERSION" >"tools/$1/dist/version.txt"\n'
    )
    settings = base.PackageSettings("0.1.4", (("stable", "https://o.example"),), "cd" * 32)
    calls: list[tuple[str, str, str, str]] = []
    outcome = base.package_native(tmp_path, "c1", "app", ("linux",), settings, _signer(calls))
    assert base.has_downloads(outcome)
    assert packaging_on_this_machine == [
        {
            "OPENWARE_UPDATE_STABLE": "https://o.example",
            "OPENWARE_APP_VERSION": "0.1.4",
            "OPENWARE_UPDATE_PUBLIC_KEY": "cd" * 32,
        }
    ], "no key, token or other setting of this machine reaches the code it compiles"
    dist = repo / "tools/app/dist"
    sha = hashlib.sha256((dist / "app-linux-x86_64.tar.gz").read_bytes()).hexdigest()
    assert calls == [("app", "0.1.4", "linux", sha)]
    assert json.loads((dist / "downloads.json").read_text())[0]["signature"] == SIGNED


def test_downloads_the_service_could_not_sign_are_not_kept(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    dist = repo / "tools/app/dist"
    script = repo / "scripts/native-package.sh"
    script.write_text(
        PACKAGE_SCRIPT
        + 'echo "[{\\"os\\":\\"linux\\",\\"file\\":\\"$1-linux-x86_64.tar.gz\\",\\"sha256\\":\\"0\\"}]"'
        + ' >"tools/$1/dist/downloads.json"\necho 0.1.4 >"tools/$1/dist/version.txt"\n'
    )
    calls: list[tuple[str, str, str, str]] = []
    outcome = base.package_native(tmp_path, "c1", "app", settings=None, signer=_signer(calls))
    assert outcome.splitlines()[-1] == "not signed", "a file other than the one listed"
    assert calls == [] and base.package_outcome(tmp_path, "c1", "app") is None
    sha = hashlib.sha256(b"app\n").hexdigest()
    script.write_text(
        script.read_text().replace('\\"sha256\\":\\"0\\"', f'\\"sha256\\":\\"{sha}\\"')
    )
    failing = base.package_native(tmp_path, "c1", "app", signer=_signer(calls, fails=True))
    assert failing.splitlines()[-1] == "not signed" and len(calls) == 1
    assert base.package_outcome(tmp_path, "c1", "app") is None, "packaged again once it can sign"
    assert "signature" not in json.loads((dist / "downloads.json").read_text())[0]


def test_a_package_that_fails_is_recorded_and_not_tried_again(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    (repo / "broken").touch()
    outcome = base.package_native(tmp_path, "c1", "app", ("windows",))
    assert outcome.splitlines()[-2:] == ["linux: the build failed", "not packaged"]
    assert base.package_native(tmp_path, "c1", "app", ("windows",)) == outcome
    assert (repo / "runs.txt").read_text().splitlines() == ["run windows"], "the systems are passed"
    assert not base.reuse_package(tmp_path, "app", "tools/app", "c1", "c2")


def test_a_package_this_machine_cut_short_is_not_kept_and_runs_again(tmp_path: Path) -> None:
    repo = _built_base(tmp_path, "c1")
    for cause in ("stopped", "compiler-killed"):
        (repo / cause).touch()
        assert base.package_native(tmp_path, "c1", "app").splitlines()[-1] == "not packaged"
        assert base.package_outcome(tmp_path, "c1", "app") is None, cause
        (repo / cause).unlink()
    assert base.has_downloads(base.package_native(tmp_path, "c1", "app"))
    assert (repo / "runs.txt").read_text().splitlines() == ["run"] * 3

    window = _window_base(tmp_path, "c2")
    base.build_runtime(tmp_path, "c2", "k1")
    runtime = base.runtime_folder(tmp_path, "k1")
    (window / "stopped").touch()
    base.package_window(tmp_path, "c2", "web", (), base.PackageSettings(), runtime, "made-from")
    assert base.package_outcome(tmp_path, "c2", "web") is None
    assert not (tmp_path / "bases/c2/package-web.settings").exists()


def test_a_failed_package_is_not_carried_over_though_an_older_download_is_still_there(
    tmp_path: Path,
) -> None:
    repo = _built_base(tmp_path, "c1")
    base.package_native(tmp_path, "c1", "app")
    stale = (repo / "tools/app/dist/app-linux-x86_64.tar.gz").read_text()
    base.forget_package(tmp_path, "c1", "app")
    (repo / "broken").touch()
    failed = base.package_native(tmp_path, "c1", "app")
    assert failed.splitlines()[-1] == "not packaged"
    assert (repo / "tools/app/dist/app-linux-x86_64.tar.gz").read_text() == stale
    later = _built_base(tmp_path, "c2")
    assert not base.reuse_package(tmp_path, "app", "tools/app", "c1", "c2")
    assert not (later / "tools/app/dist").exists(), "the earlier settings' download stays behind"
    assert base.package_outcome(tmp_path, "c2", "app") is None, "so c2 is packaged itself"

    partly = "windows: the build failed\nlinux: packaged app-linux-x86_64.tar.gz, 4 bytes"
    assert base.has_downloads(partly) and not base.has_downloads(failed)
    assert not base.has_downloads("windows: skipped, the MinGW compiler is not installed")
    (tmp_path / "bases/c1/package-app").write_text(partly)
    assert base.reuse_package(tmp_path, "app", "tools/app", "c1", "c2"), "one system is enough"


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
        "product/agents/app.json",
    ):
        assert base.package_affected("tools/app", [path])
    assert not base.package_affected("tools/app", ["product/agents/other.json"])
    for path in ("apps/shell/src/app.tsx", "apps/window/src/main.rs", "scripts/window-package.sh"):
        assert not base.package_affected("tools/app", [path]), "a native tool holds no window"


def test_a_browser_tools_downloads_stand_until_the_shell_or_the_window_changes() -> None:
    inputs = base.WINDOW_INPUTS
    for path in (
        "tools/app/src/main.rs",
        "tests/validation/web/a.test.ts",
        "scripts/native-package.sh",
        "packages/tool-build/src/index.ts",
        "apps/desktop/src/main.rs",
    ):
        assert not base.package_affected("tools/web", [path], inputs)
    for path in (
        "tools/web/src/main.ts",
        "apps/shell/src/app.tsx",
        "apps/window/src/main.rs",
        "packages/native-sdk/src/lib.rs",
        "packages/tool-sdk/src/client.ts",
        "packages/tool-build/src/headers.ts",
        "services/platform/src/content-types.ts",
        "rust-toolchain.toml",
        "scripts/window-package.sh",
        "scripts/window-runtime.sh",
        "product/devsim.yaml",
    ):
        assert base.package_affected("tools/web", [path], inputs)


def _git(repo: Path, *args: str) -> str:
    command = ["git", "-c", "user.name=t", "-c", "user.email=t@localhost", *args]
    return subprocess.run(command, cwd=repo, capture_output=True, text=True, check=True).stdout


def _commit(repo: Path, files: dict[str, str]) -> str:
    for path, text in files.items():
        (repo / path).parent.mkdir(parents=True, exist_ok=True)
        (repo / path).write_text(text)
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", "change")
    return _git(repo, "rev-parse", "HEAD").strip()


def test_the_desktop_window_is_named_by_what_it_is_built_from(tmp_path: Path) -> None:
    _git(tmp_path, "init", "-q", "-b", "main")
    without = _commit(tmp_path, {"tools/web/index.html": "a"})
    settings = base.PackageSettings()
    assert base.window_key(tmp_path, without, (), settings) is None, "no window, no desktop version"
    sources = {
        "apps/window/src/main.rs": "a",
        "packages/native-sdk/src/lib.rs": "a",
        "rust-toolchain.toml": "a",
        "scripts/window-runtime.sh": "a",
        "scripts/window-vendor.sh": "a",
    }
    unpackaged = _commit(tmp_path, sources)
    assert base.window_key(tmp_path, unpackaged, (), settings) is None, "nothing packages with it"
    first = _commit(tmp_path, {"scripts/window-package.sh": "a"})
    key = base.window_key(tmp_path, first, ("windows",), settings)
    assert key is not None and len(key) == 16
    elsewhere = _commit(
        tmp_path,
        {"tools/web/index.html": "b", "apps/shell/a.ts": "a", "scripts/window-package.sh": "b"},
    )
    assert base.window_key(tmp_path, elsewhere, ("windows",), settings) == key
    assert base.window_key(tmp_path, elsewhere, ("windows", "linux"), settings) != key
    sites = base.PackageSettings("", (("stable", "https://openware.example"),))
    assert base.window_key(tmp_path, elsewhere, ("windows",), sites) != key
    versioned = base.PackageSettings("0.1.2")
    assert base.window_key(tmp_path, elsewhere, ("windows",), versioned) == key, (
        "it holds no version"
    )
    for path in sources:
        changed = _commit(tmp_path, {path: path})
        assert base.window_key(tmp_path, changed, ("windows",), settings) != key
        key = base.window_key(tmp_path, changed, ("windows",), settings)


RUNTIME_SCRIPT = """#!/usr/bin/env bash
root="$(dirname "$0")/.."
echo "run $* stable=${OPENWARE_UPDATE_STABLE:-} version=${OPENWARE_APP_VERSION:-}" >>"$root/runs.txt"
[ -f "$root/killed" ] && exit 137
echo "windows: skipped, the MinGW compiler is not installed"
[ -f "$root/broken" ] && { echo "linux: the build failed"; exit 1; }
echo program >"$2/openware-window-linux-x86_64"
echo "linux: built openware-window-linux-x86_64"
"""
WINDOW_SCRIPT = """#!/usr/bin/env bash
set -eu
tool="${1:?}"
root="$(dirname "$0")/.."
echo "run $* runtime=$OPENWARE_WINDOW_RUNTIME version=${OPENWARE_APP_VERSION:-}" >>"$root/packaged.txt"
dist="tools/$tool/dist"
for written in "$tool-linux-x86_64.tar.gz" downloads.json version.txt; do
	rm -f "${dist:?}/${written:?}"
done
[ -f "$root/stopped" ] && kill -TERM $$
echo "windows: skipped, the runtime has no program for it"
[ -f "$root/unpackable" ] && { echo "linux: the build failed"; exit 1; }
cat "$OPENWARE_WINDOW_RUNTIME/openware-window-linux-x86_64" "$dist/index.html" >"$dist/$tool-linux-x86_64.tar.gz"
echo "[]" >"$dist/downloads.json"
echo "${OPENWARE_APP_VERSION:-}" >"$dist/version.txt"
echo "linux: packaged $tool-linux-x86_64.tar.gz, 9 bytes"
"""


def _window_base(cache: Path, commit: str, page: str = "page") -> Path:
    repo = _built_base(cache, commit)
    (repo / "scripts/window-runtime.sh").write_text(RUNTIME_SCRIPT)
    (repo / "scripts/window-package.sh").write_text(WINDOW_SCRIPT)
    (repo / "tools/web/dist").mkdir(parents=True)
    (repo / "tools/web/dist/index.html").write_text(page)
    (repo / "apps/shell/dist").mkdir(parents=True)
    (repo / "apps/shell/dist/index.html").write_text("shell")
    return repo


def test_the_desktop_window_is_built_once_for_a_key_and_a_failure_is_kept(tmp_path: Path) -> None:
    repo = _window_base(tmp_path, "c1")
    sites = base.PackageSettings("0.1.2", (("stable", "https://openware.example"),))
    assert base.runtime_outcome(tmp_path, "k1") is None
    outcome = base.build_runtime(tmp_path, "c1", "k1", ("linux",), sites)
    assert outcome.splitlines() == [
        "windows: skipped, the MinGW compiler is not installed",
        "linux: built openware-window-linux-x86_64",
    ]
    folder = base.runtime_folder(tmp_path, "k1")
    assert base.has_runtime(outcome) and base.runtime_outcome(tmp_path, "k1") == outcome
    assert (folder / "openware-window-linux-x86_64").read_text() == "program\n"
    later = _window_base(tmp_path, "c2")
    assert base.build_runtime(tmp_path, "c2", "k1") == outcome
    scratch = folder.with_name("k1.new")
    assert (repo / "runs.txt").read_text().splitlines() == [
        f"run --out {scratch} linux stable=https://openware.example version="
    ], "built once, with the sites and without a version"
    assert not scratch.exists() and not (later / "runs.txt").exists()

    (repo / "killed").touch()
    killed = base.build_runtime(tmp_path, "c1", "k2")
    assert killed == base.NO_RUNTIME and not base.has_runtime(killed)
    assert base.runtime_outcome(tmp_path, "k2") is None, "the machine's fault is tried again"
    assert not base.runtime_folder(tmp_path, "k2").with_name("k2.new").exists()
    (repo / "killed").unlink()
    (repo / "broken").touch()
    failed = base.build_runtime(tmp_path, "c1", "k2")
    assert failed.splitlines()[-2:] == ["linux: the build failed", base.NO_RUNTIME]
    assert not base.has_runtime(failed)
    (repo / "broken").unlink()
    assert base.build_runtime(tmp_path, "c1", "k2") == failed, "kept until the key changes"
    assert not base.has_runtime("windows: skipped, the MinGW compiler is not installed")

    then = time.time() + 60
    assert base.drop_runtimes(tmp_path, ["k1"], time.time() - 60) == [], "too new to remove"
    assert base.drop_runtimes(tmp_path, ["k1"], then) == ["k2"]
    assert folder.is_dir() and base.drop_runtimes(tmp_path, [], then) == ["k1"]


def test_a_browser_tools_desktop_version_is_packaged_beside_its_browser_build(
    tmp_path: Path,
) -> None:
    repo = _window_base(tmp_path, "c1")
    base.build_runtime(tmp_path, "c1", "k1")
    runtime = base.runtime_folder(tmp_path, "k1")
    settings = base.PackageSettings("0.1.2")
    inputs = base.window_inputs(tmp_path, "c1", "tools/web", "k1", "0.1.2")
    outcome = base.package_window(tmp_path, "c1", "web", ("linux",), settings, runtime, inputs)
    assert outcome.splitlines() == [
        "windows: skipped, the runtime has no program for it",
        "linux: packaged web-linux-x86_64.tar.gz, 9 bytes",
    ]
    dist = repo / "tools/web/dist"
    assert (dist / "index.html").read_text() == "page", "the browser build stays"
    assert (dist / "web-linux-x86_64.tar.gz").read_text() == "program\npage"
    assert (dist / "version.txt").read_text() == "0.1.2\n"
    assert base.package_window(tmp_path, "c1", "web", ("linux",), settings, runtime) == outcome
    assert (repo / "packaged.txt").read_text().splitlines() == [
        f"run web linux runtime={runtime} version=0.1.2"
    ]
    assert base.window_inputs(tmp_path, "c1", "tools/web", "k1", "0.1.2") == inputs, (
        "the downloads are not among what they are made from"
    )

    same = _window_base(tmp_path, "c2")
    assert base.reuse_window_package(tmp_path, "web", "tools/web", "c1", "c2", inputs)
    assert (same / "tools/web/dist/web-linux-x86_64.tar.gz").read_text() == "program\npage"
    assert (same / "tools/web/dist/downloads.json").is_file()
    assert base.package_outcome(tmp_path, "c2", "web") == outcome
    assert base.window_inputs(tmp_path, "c2", "tools/web", "k1", "0.1.2") == inputs

    for commit, page, key, version in (
        ("c3", "another page", "k1", "0.1.2"),
        ("c4", "page", "k2", "0.1.2"),
        ("c5", "page", "k1", "0.1.3"),
    ):
        folder = _window_base(tmp_path, commit, page)
        other = base.window_inputs(tmp_path, commit, "tools/web", key, version)
        assert other != inputs
        assert not base.reuse_window_package(tmp_path, "web", "tools/web", "c1", commit, other)
        assert base.package_outcome(tmp_path, commit, "web") is None
        assert not (folder / "tools/web/dist/downloads.json").exists()
    shell = _window_base(tmp_path, "c6")
    (shell / "apps/shell/dist/index.html").write_text("another shell")
    assert base.window_inputs(tmp_path, "c6", "tools/web", "k1", "0.1.2") != inputs


def test_a_desktop_version_that_cannot_be_packaged_leaves_the_browser_build_alone(
    tmp_path: Path,
) -> None:
    repo = _window_base(tmp_path, "c1")
    base.build_runtime(tmp_path, "c1", "k1")
    runtime = base.runtime_folder(tmp_path, "k1")
    settings = base.PackageSettings("0.1.2")
    (repo / "tools/web/dist/downloads.json").write_text("brought along")
    (repo / "unpackable").touch()
    failed = base.package_window(tmp_path, "c1", "web", (), settings, runtime, "made-from")
    assert failed.splitlines()[-2:] == ["linux: the build failed", "not packaged"]
    assert not base.has_downloads(failed)
    assert sorted(path.name for path in (repo / "tools/web/dist").iterdir()) == ["index.html"]
    later = _window_base(tmp_path, "c2")
    assert not base.reuse_window_package(tmp_path, "web", "tools/web", "c1", "c2", "made-from")
    assert sorted(path.name for path in (later / "tools/web/dist").iterdir()) == ["index.html"]

    no_window = "windows: the build failed\n" + base.NO_RUNTIME
    recorded = base.unpackaged(tmp_path, "c2", "web", settings, no_window)
    assert recorded == "windows: the build failed\nnot packaged"
    assert base.package_outcome(tmp_path, "c2", "web") == recorded
    assert base.package_settings(tmp_path, "c2", "web") == settings.fingerprint
    base.forget_package(tmp_path, "c1", "web")
    assert base.package_outcome(tmp_path, "c1", "web") is None
    assert not (tmp_path / "bases/c1/package-web.inputs").exists()


def test_exact_tests_are_matched_each_in_its_own_browser() -> None:
    file = "tests/harness/interface-check.spec.ts"
    pattern = exact_tests([(file, "edit.undo: Ctrl+Z", "webkit"), (file, "view.zoom: +", "phone")])
    assert re.search(pattern, f"webkit {file} edit.undo: Ctrl+Z")
    assert re.search(pattern, f"phone {file} view.zoom: +")
    assert not re.search(pattern, f"phone {file} edit.undo: Ctrl+Z"), "it failed in WebKit alone"
    assert not re.search(pattern, f"webkit {file} edit.undo: Ctrl+Z twice")
