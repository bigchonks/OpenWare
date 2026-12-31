import hashlib
import json
import logging
import os
import shutil
import threading
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from openware_harness.gates.build import native_package, window_package, window_runtime
from openware_harness.gates.playwright_report import TestKey
from openware_harness.gates.record import GateLog
from openware_harness.git import run_git
from openware_harness.local import sandbox
from openware_harness.local.commands import (
    METRICS,
    build_command,
    install_command,
    local_steps,
    native_build_commands,
    native_projects,
    static_jobs,
    step_paths,
)
from openware_harness.local.run import command_env, machine_fault, run_command, run_static
from openware_harness.local.tree import OWN_STATE
from openware_harness.local.validation import CODE, run_validation, validation_files
from openware_harness.locking import exclusive, try_exclusive
from openware_harness.sandbox.docker import StepResult
from openware_harness.sandbox.packaging import run_packaging as packaging_step
from openware_harness.workspace import clone
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project, load_projects
from openware_shared.scoring import load_scoring

INSTALL_SECONDS = 1800
logger = logging.getLogger("openware.harness")
BUILD_SECONDS = 3600
LOG_NATIVE = "native-build.log"
VENDOR = "target/native-vendor"
"""The native tools' vendored crates in a tree (scripts/native-vendor.sh)."""
PACKAGED = ("windows: ", "linux: ", "browser: ")
"""How a packaging script begins what it says about each thing it makes."""
UNREAD_BY_CHECKS = ("subnet/", "docs/")
"""Python and documents that no check reads: the validator's own code runs them."""
PACKAGE_INPUTS = (
    "packages/tool-sdk/styles/theme.json",
    "packages/native-sdk/",
    "rust-toolchain.toml",
    "scripts/native-",
    "packages/tool-sdk/src/",
    "packages/tool-build/src/native-page.ts",
    "product/devsim.yaml",
)
"""Path prefixes outside a native tool's folder that decide its downloads: what they are built
from, and the systems the sim packages for. A change to one is a new version of the tool."""
WINDOW_RUNTIME_INPUTS = (
    "apps/window",
    "packages/native-sdk",
    "rust-toolchain.toml",
    "scripts/window-runtime.sh",
    "scripts/window-vendor.sh",
)
"""What the desktop window is built from: the program every browser tool's desktop version holds."""
WINDOW_SCRIPT = "scripts/window-package.sh"
WINDOW_INPUTS = (
    "apps/shell/",
    "apps/window/",
    "packages/native-sdk/",
    "packages/tool-sdk/",
    "packages/tool-build/src/headers.ts",
    "services/platform/src/content-types.ts",
    "rust-toolchain.toml",
    "scripts/window-",
    "product/devsim.yaml",
)
"""Path prefixes outside a browser tool's folder that decide its desktop downloads: the shell and
the desktop window they hold, what both are built from, and the systems the sim packages for. A
change to one is a new version of the tool."""
RUNTIMES = "window-runtime"
"""The cache folder of the built desktop windows, one folder per key."""
NO_RUNTIME = "not built"
COMPILER_KILLED = "(signal: 9, SIGKILL"
"""In Cargo's output when a process it started was ended with SIGKILL, as the kernel ends a
compiler when memory runs out."""
RESULTS = "code"
"""What a base's results come from. Results from before validation ran code tests are ignored."""


def acceptance_outcomes(tests: dict[TestKey, str], project: str) -> dict[str, str]:
    """passed or failed per validation test title, which is a criterion or bug id of `project`."""
    del project  # a run holds only its own project's validation tests
    return {title: outcome for (_, title, kind), outcome in tests.items() if kind == CODE}


def tests_to_rows(tests: dict[TestKey, str]) -> list[dict[str, str]]:
    return [
        {"file": file, "title": title, "project": kind, "outcome": outcome}
        for (file, title, kind), outcome in sorted(tests.items())
    ]


def tests_from_rows(rows: list[dict[str, str]]) -> dict[TestKey, str]:
    return {(row["file"], row["title"], row["project"]): row["outcome"] for row in rows}


@dataclass(frozen=True, slots=True)
class ProjectRun:
    """One project's validation tests on a base: the outcome per test. `axe` is kept empty: the
    accessibility spec runs only in the winner check."""

    tests: dict[TestKey, str]
    axe: list[dict[str, Any]]

    def acceptance(self, project: str) -> dict[str, str]:
        return acceptance_outcomes(self.tests, project)


@dataclass(frozen=True, slots=True)
class BaseResults:
    commit: str
    metrics: dict[str, Any]
    projects: dict[str, ProjectRun]

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_version": 2,
            "commit": self.commit,
            "metrics": self.metrics,
            "projects": {
                name: {
                    "tests": tests_to_rows(run.tests),
                    "axe": run.axe,
                    "acceptance": run.acceptance(name),
                }
                for name, run in self.projects.items()
            },
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "BaseResults":
        return cls(
            commit=data["commit"],
            metrics=data["metrics"],
            projects={
                name: ProjectRun(tests_from_rows(run["tests"]), run["axe"])
                for name, run in data["projects"].items()
            },
        )


@dataclass(frozen=True, slots=True)
class BaseTree:
    """A built checkout of one commit and its results."""

    commit: str
    repo: Path
    results: BaseResults


def owned_paths(project: Project) -> tuple[str, ...]:
    """The files that belong to one project: its tool, its validation tests, its speed tests, its
    damaged-file tests and its spec."""
    return (
        f"{project.tool_dir}/",
        *(f"{folder}/" for folder in project.validation),
        f"tests/speed/{project.id}.test.ts",
        f"tests/damaged/{project.id}.test.ts",
        f"product/spec/{project.id}.yaml",
    )


def affected(known: Mapping[str, Project], project: str, paths: Iterable[str]) -> bool:
    """Whether changing `paths` can change `project`'s base results. Only files that belong to
    other projects alone, and files no check reads, leave them as they were."""
    own = owned_paths(known[project]) if project in known else ()
    others = tuple(
        path
        for name, p in known.items()
        if name != project
        for path in owned_paths(p)
        if path not in own
    )
    return any(not path.startswith((*others, *UNREAD_BY_CHECKS)) for path in paths)


def _write_json(path: Path, data: Any) -> None:
    """Written whole, then moved into place, so a reader never sees half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}")
    temporary.write_text(json.dumps(data, indent=1), encoding="utf-8")
    temporary.replace(path)


def _project_file(cache: Path, commit: str, project: str) -> Path:
    return cache / "bases" / commit / "projects" / f"{project}.json"


def save_project(
    cache: Path, commit: str, project: str, tool: str, run: ProjectRun, metrics: dict[str, Any]
) -> None:
    """One project's results on a base, with its tool's metrics, beside the other projects'."""
    _write_json(
        _project_file(cache, commit, project),
        {
            "schema_version": 2,
            "results": RESULTS,
            "commit": commit,
            "project": project,
            "tool": tool,
            "tests": tests_to_rows(run.tests),
            "axe": run.axe,
            "metrics": {
                key: {tool: value[tool]}
                for key, value in metrics.items()
                if isinstance(value, dict) and tool in value
            },
        },
    )


def save_results(cache: Path, results: BaseResults, known: Mapping[str, Project]) -> None:
    """Each known project's results, as `load_base` reads them back."""
    for project, run in results.projects.items():
        if project in known:
            tool = known[project].tool_dir.removeprefix("tools/")
            save_project(cache, results.commit, project, tool, run, results.metrics)


def reuse_project(cache: Path, project: str, tool: str, source: str, commit: str) -> bool:
    """Copies `project`'s results on base `source` to `commit`, for a change between them that
    leaves them as they were. False when `source` has none."""
    found = load_base(cache, source)
    run = found.results.projects.get(project) if found else None
    if found is None or run is None:
        return False
    save_project(cache, commit, project, tool, run, found.results.metrics)
    return True


def commands_file(tool_dir: str) -> str:
    """The description of a tool's commands, which its build carries for AI apps."""
    return f"product/agents/{tool_dir.rsplit('/', 1)[-1]}.json"


def package_affected(
    tool_dir: str, paths: Iterable[str], inputs: tuple[str, ...] = PACKAGE_INPUTS
) -> bool:
    """Whether changing `paths` can change a tool's downloads: its own files, the description of its
    commands or one of `inputs`,
    which for a native tool are the theme it takes at build time, the toolchain, the packaging
    scripts and the sim's settings."""
    return any(
        path.startswith((f"{tool_dir}/", commands_file(tool_dir), *inputs)) for path in paths
    )


def _package_marker(cache: Path, commit: str, project: str) -> Path:
    return cache / "bases" / commit / f"package-{project}"


def package_outcome(cache: Path, commit: str, project: str) -> str | None:
    """What packaging `project` on the base gave, one line per system; None when it has not run."""
    marker = _package_marker(cache, commit, project)
    return marker.read_text(encoding="utf-8") if marker.is_file() else None


def forget_package(cache: Path, commit: str, project: str) -> None:
    """Drops the outcome of packaging `project` on the base, so it is packaged again: for a run
    that was stopped, whose outcome says nothing about the tool."""
    _package_marker(cache, commit, project).unlink(missing_ok=True)
    _settings_marker(cache, commit, project).unlink(missing_ok=True)
    _inputs_marker(cache, commit, project).unlink(missing_ok=True)


def _settings_marker(cache: Path, commit: str, project: str) -> Path:
    return cache / "bases" / commit / f"package-{project}.settings"


def _inputs_marker(cache: Path, commit: str, project: str) -> Path:
    return cache / "bases" / commit / f"package-{project}.inputs"


def package_settings(cache: Path, commit: str, project: str) -> str:
    """The fingerprint of the update settings `project`'s downloads on the base were built with;
    empty for downloads built with none."""
    marker = _settings_marker(cache, commit, project)
    return marker.read_text(encoding="utf-8") if marker.is_file() else ""


Signer = Callable[[str, str, str, str], str]
"""Signs one download: its tool, version, system and SHA-256 to the signature, 128 hex digits.
The release service holds the key (services/releases/src/signing.ts); packaging never does."""


@dataclass(frozen=True, slots=True)
class PackageSettings:
    """What packaging compiles into a native tool besides its source."""

    version: str = ""
    sites: tuple[tuple[str, str], ...] = ()
    """The shell origin of each update channel, such as ("stable", "https://openware.example")."""
    public_key: str = ""
    """The public half of the key the release service signs downloads with, as 64 hex digits,
    which every program checks its updates against."""

    @property
    def fingerprint(self) -> str:
        """Names the sites and key, which no commit records, so a change to them is noticed."""
        if not self.sites and not self.public_key:
            return ""
        text = json.dumps([list(self.sites), self.public_key])
        return hashlib.sha256(text.encode()).hexdigest()[:16]

    def env(self) -> dict[str, str]:
        found = {f"OPENWARE_UPDATE_{channel.upper()}": origin for channel, origin in self.sites}
        if self.version:
            found["OPENWARE_APP_VERSION"] = self.version
        if self.public_key:
            found["OPENWARE_UPDATE_PUBLIC_KEY"] = self.public_key
        return found


def package_native(
    cache: Path,
    commit: str,
    project: str,
    systems: tuple[str, ...] = (),
    settings: PackageSettings | None = None,
    signer: Signer | None = None,
) -> str:
    """Packages a native project of the built base for download, once: the tool's dist folder gets
    its release build for each of `systems`, or for every system this machine can build for, with
    the version, update sites and public key `settings` gives, compiled in the packaging sandbox.
    `signer` then signs each download. Returns the outcome per system. A failure is an outcome
    too, and is not tried again on this commit, unless it says nothing about the tool
    (`inconclusive`), or signing failed: that one is not kept, so packaging runs again."""
    done = package_outcome(cache, commit, project)
    if done is not None:
        return done
    settings = settings or PackageSettings()
    directory = cache / "bases" / commit
    repo = directory / "repo"
    tool_dir = load_projects(repo)[project].tool_dir
    tool = tool_dir.removeprefix("tools/")
    logged = directory / "logs" / f"native-package-{project}.log"
    command = native_package(tool, systems)
    result, lines = _run_packaging(command, repo, settings.env(), logged, (repo / tool_dir,))
    outcome = "\n".join(lines if result.ok else [*lines, "not packaged"])
    if inconclusive(result):
        return outcome
    if result.ok and signer is not None and not _signed(repo / tool_dir / "dist", tool, signer):
        return f"{outcome}\nnot signed"
    return _record_package(cache, commit, project, settings, outcome)


def inconclusive(result: StepResult) -> bool:
    """Whether a failed packaging or desktop window build says nothing about what it built: it ran
    over its time, or this machine stopped or killed it or a compiler in it, could not start it
    or left it without disk."""
    return not result.ok and (
        result.timed_out or machine_fault(result) is not None or COMPILER_KILLED in result.output
    )


def _run_packaging(
    command: tuple[str, ...],
    repo: Path,
    env: dict[str, str],
    logged: Path,
    writes: tuple[Path, ...] = (),
    reads: tuple[Path, ...] = (),
) -> tuple[StepResult, list[str]]:
    """Runs a packaging script in the packaging sandbox, with `env` as its only settings, and
    gives what it said about each system. A sandbox this machine could not build or start says
    nothing about the tool, so it counts as not started. The tree's dependencies stay read-only."""
    logged.unlink(missing_ok=True)
    seal_dependencies(repo)
    try:
        result = packaging_step(command, repo, env, logged, BUILD_SECONDS, writes, reads)
    except HarnessError as error:
        result = StepResult(1, error.message, not_started=True)
        logged.parent.mkdir(parents=True, exist_ok=True)
        logged.write_text(error.message, encoding="utf-8")
    written = logged.read_text(encoding="utf-8", errors="replace") if logged.is_file() else ""
    lines = [line for line in written.splitlines() if line.startswith(PACKAGED)]
    return result, lines


def sign_downloads(dist: Path, tool: str, signer: Signer) -> None:
    """Has `signer` sign each download that packaging listed in `dist` without a signature, after
    checking that the file is the one listed, and writes the signatures into downloads.json."""
    listing = dist / "downloads.json"
    downloads = json.loads(listing.read_text(encoding="utf-8"))
    version = (dist / "version.txt").read_text(encoding="utf-8").strip()
    for download in downloads:
        if "signature" in download:
            continue
        digest = hashlib.sha256((dist / download["file"]).read_bytes()).hexdigest()
        if digest != download["sha256"]:
            raise ValueError(f"{download['file']} is not the file downloads.json lists")
        download["signature"] = signer(tool, version, download["os"], digest)
    listing.write_text(json.dumps(downloads) + "\n", encoding="utf-8")


def _signed(dist: Path, tool: str, signer: Signer) -> bool:
    """Signs the downloads in `dist`; False, after logging why, when they could not be."""
    try:
        sign_downloads(dist, tool, signer)
    except Exception as error:
        logger.warning("The downloads of %s could not be signed: %s", tool, error)
        return False
    return True


def _record_package(
    cache: Path,
    commit: str,
    project: str,
    settings: PackageSettings,
    outcome: str,
    inputs: str = "",
) -> str:
    """Writes what packaging `project` on the base gave. The outcome goes last: it says the
    packaging is done."""
    _settings_marker(cache, commit, project).write_text(settings.fingerprint, encoding="utf-8")
    if inputs:
        _inputs_marker(cache, commit, project).write_text(inputs, encoding="utf-8")
    _package_marker(cache, commit, project).write_text(outcome, encoding="utf-8")
    return outcome


def window_key(
    source: Path, commit: str, systems: tuple[str, ...], settings: PackageSettings
) -> str | None:
    """Names the desktop window that `commit` builds for `systems` with the update settings: the
    git ids of what it is built from, so that commits which change none of it share one build.
    None for a commit without the desktop window or the script that packages with it."""
    ids = []
    for path in (*WINDOW_RUNTIME_INPUTS, WINDOW_SCRIPT):
        found = run_git(source, "rev-parse", "--verify", "--quiet", f"{commit}:{path}", check=False)
        if not found.strip():
            return None
        ids.append(found.strip())
    text = json.dumps([ids[: len(WINDOW_RUNTIME_INPUTS)], settings.fingerprint, list(systems)])
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def runtime_folder(cache: Path, key: str) -> Path:
    return cache / RUNTIMES / key


def runtime_outcome(cache: Path, key: str) -> str | None:
    """What building the desktop window `key` gave, one line per system; None when it has not
    been built, or when the build said nothing about the program and is to run again."""
    marker = runtime_folder(cache, key) / "outcome"
    return marker.read_text(encoding="utf-8") if marker.is_file() else None


def has_runtime(outcome: str | None) -> bool:
    """Whether the build ran to its end and gave the program for at least one system."""
    lines = (outcome or "").splitlines()
    return NO_RUNTIME not in lines and any(": built " in line for line in lines)


def build_runtime(
    cache: Path,
    commit: str,
    key: str,
    systems: tuple[str, ...] = (),
    settings: PackageSettings | None = None,
) -> str:
    """Builds the desktop window `key` in the built base `commit`, once: the cache gets a folder
    with the program for each of `systems` and the update sites and key of `settings` compiled
    in. Returns the outcome per system. A build that fails is an outcome too, kept with the key,
    so it runs again only when what the program is built from changes, unless it says nothing
    about the program (`inconclusive`): that one is not kept."""
    done = runtime_outcome(cache, key)
    if done is not None:
        return done
    directory = cache / "bases" / commit
    folder = runtime_folder(cache, key)
    scratch = folder.with_name(f"{key}.new")
    shutil.rmtree(scratch, ignore_errors=True)
    scratch.mkdir(parents=True)
    env = replace(settings or PackageSettings(), version="").env()
    command = window_runtime(str(scratch), systems)
    logged = directory / "logs" / "window-runtime.log"
    result, lines = _run_packaging(command, directory / "repo", env, logged, (scratch,))
    outcome = "\n".join(lines if result.ok else [*lines, NO_RUNTIME])
    if inconclusive(result):
        shutil.rmtree(scratch, ignore_errors=True)
        return outcome
    (scratch / "outcome").write_text(outcome, encoding="utf-8")
    shutil.rmtree(folder, ignore_errors=True)
    scratch.rename(folder)
    sandbox.seal(folder)
    return outcome


def drop_runtimes(cache: Path, kept: Iterable[str], before: float) -> list[str]:
    """Removes the built desktop windows that are not among `kept` and were built before the
    time `before`, and what a stopped build left. Returns the keys removed."""
    folder, kept = cache / RUNTIMES, set(kept)
    removed = []
    for entry in sorted(folder.iterdir()) if folder.is_dir() else []:
        key = entry.name.removesuffix(".new")
        if key not in kept and entry.stat().st_mtime < before:
            shutil.rmtree(entry, ignore_errors=True)
            removed.append(entry.name)
    return removed


def window_outputs(tool: str) -> tuple[str, ...]:
    """The files packaging a browser tool's desktop version writes into its dist folder."""
    return (
        f"{tool}-windows-x86_64.exe",
        f"{tool}-linux-x86_64.tar.gz",
        "downloads.json",
        "version.txt",
    )


def _hash_tree(digest: Any, label: str, folder: Path, skipped: tuple[str, ...] = ()) -> None:
    files = sorted(path for path in folder.rglob("*") if path.is_file()) if folder.is_dir() else []
    for path in files:
        name = path.relative_to(folder).as_posix()
        if name not in skipped:
            content = hashlib.sha256(path.read_bytes()).hexdigest()
            digest.update(f"{label} {name} {content}\n".encode())


def window_inputs(cache: Path, commit: str, tool_dir: str, key: str, version: str) -> str:
    """Names what a browser tool's desktop downloads on the built base are made from: the files
    of its browser build and of the shell's, the desktop window and the version. Two bases with
    the same name give the same downloads."""
    repo = cache / "bases" / commit / "repo"
    digest = hashlib.sha256(f"{key} {version}\n".encode())
    outputs = window_outputs(tool_dir.removeprefix("tools/"))
    _hash_tree(digest, "tool", repo / tool_dir / "dist", outputs)
    _hash_tree(digest, "shell", repo / "apps/shell/dist")
    return digest.hexdigest()[:32]


def package_window(
    cache: Path,
    commit: str,
    project: str,
    systems: tuple[str, ...],
    settings: PackageSettings,
    runtime: Path,
    inputs: str = "",
    signer: Signer | None = None,
) -> str:
    """Packages a browser project of the built base as a desktop app for download, once: its dist
    folder gets, beside the browser build, the desktop window from `runtime` holding the built
    tool and shell, for each of `systems`, with the version `settings` gives, which `signer` then
    signs. Returns the outcome per system, and keeps it, as `package_native` does. `inputs` names
    what the downloads are made from (`window_inputs`), for a later base to take them over."""
    done = package_outcome(cache, commit, project)
    if done is not None:
        return done
    directory = cache / "bases" / commit
    repo = directory / "repo"
    tool_dir = load_projects(repo)[project].tool_dir
    tool = tool_dir.removeprefix("tools/")
    logged = directory / "logs" / f"window-package-{project}.log"
    env = {**settings.env(), "OPENWARE_WINDOW_RUNTIME": str(runtime)}
    command = window_package(tool, systems)
    result, lines = _run_packaging(command, repo, env, logged, (repo / tool_dir,), (runtime,))
    outcome = "\n".join(lines if result.ok else [*lines, "not packaged"])
    if inconclusive(result):
        return outcome
    if result.ok and signer is not None and not _signed(repo / tool_dir / "dist", tool, signer):
        return f"{outcome}\nnot signed"
    return _record_package(cache, commit, project, settings, outcome, inputs)


def unpackaged(
    cache: Path, commit: str, project: str, settings: PackageSettings, runtime: str
) -> str:
    """Records that a browser project of the base has no desktop downloads, because building the
    desktop window gave `runtime` and no program. It is not tried again on this commit."""
    lines = [line for line in runtime.splitlines() if line != NO_RUNTIME]
    return _record_package(cache, commit, project, settings, "\n".join([*lines, "not packaged"]))


def reuse_window_package(
    cache: Path, project: str, tool_dir: str, source: str, commit: str, inputs: str
) -> bool:
    """Copies the desktop downloads of a browser project on base `source` into the dist folder of
    the built base `commit`, when they were made from what `inputs` names. The browser build of
    `commit` stays its own. False when `source` has no such downloads."""
    outcome = package_outcome(cache, source, project)
    marker = _inputs_marker(cache, source, project)
    made_from = marker.read_text(encoding="utf-8") if marker.is_file() else ""
    dist = cache / "bases" / source / "repo" / tool_dir / "dist"
    if not has_downloads(outcome) or made_from != inputs or not (dist / "downloads.json").is_file():
        return False
    assert outcome is not None
    target = cache / "bases" / commit / "repo" / tool_dir / "dist"
    for name in window_outputs(tool_dir.removeprefix("tools/")):
        (target / name).unlink(missing_ok=True)
        if (dist / name).is_file():
            shutil.copy2(dist / name, target / name)
    _settings_marker(cache, commit, project).write_text(
        package_settings(cache, source, project), encoding="utf-8"
    )
    _inputs_marker(cache, commit, project).write_text(inputs, encoding="utf-8")
    _package_marker(cache, commit, project).write_text(outcome, encoding="utf-8")
    return True


def has_downloads(outcome: str | None) -> bool:
    """Whether packaging ran to its end and gave a download for at least one system. Only then
    does the tool have a dist folder that packaging wrote: a run removes the folder it finds
    before it builds, so one that failed leaves none. Downloads that could not be signed are
    none either."""
    lines = (outcome or "").splitlines()
    unfinished = "not packaged" in lines or "not signed" in lines
    return not unfinished and any(": packaged " in line for line in lines)


def reuse_package(cache: Path, project: str, tool_dir: str, source: str, commit: str) -> bool:
    """Copies `project`'s downloads on base `source` to the built base `commit`, for a change between
    them that leaves the downloads as they were. False when `source` has none, which is also so
    when its packaging failed: `commit` is then packaged itself."""
    outcome = package_outcome(cache, source, project)
    dist = cache / "bases" / source / "repo" / tool_dir / "dist"
    if not has_downloads(outcome) or not dist.is_dir():
        return False
    assert outcome is not None
    target = cache / "bases" / commit / "repo" / tool_dir / "dist"
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(dist, target)
    settings = package_settings(cache, source, project)
    _settings_marker(cache, commit, project).write_text(settings, encoding="utf-8")
    _package_marker(cache, commit, project).write_text(outcome, encoding="utf-8")
    return True


def _failure(what: str, result: StepResult, commit: str, kept: int = 6000) -> HarnessError:
    """Why a command of a base's preparation failed. VALIDATOR_BASE_BROKEN is the commit's own
    fault, and whoever prepares bases does not try such a commit again. A command this machine
    could not start, killed or left without disk (`machine_fault`) says nothing about the commit:
    it fails with VALIDATOR_INTERNAL, so that the base is prepared again."""
    fault = machine_fault(result)
    if fault is not None:
        return HarnessError(
            ErrorCode.VALIDATOR_INTERNAL,
            f"{what} {fault} on this machine while {commit[:9]} was prepared:\n"
            f"{result.output[-kept:]}",
        )
    return HarnessError(
        ErrorCode.VALIDATOR_BASE_BROKEN, f"{what} failed on {commit[:9]}:\n{result.output[-kept:]}"
    )


def _run_or_fail(
    argv: tuple[str, ...],
    repo: Path,
    timeout: int,
    log: Path,
    commit: str,
    writes: tuple[Path, ...] = (),
) -> None:
    result = run_command(argv, repo, command_env(), timeout, log, writes=writes)
    if not result.ok:
        raise _failure(" ".join(argv[:3]), result, commit)


def seal_dependencies(repo: Path) -> None:
    """With the sim's sandbox, makes a tree's installed dependencies read-only to every command
    once the install is done: the tree's own steps, its candidates and their checks read them,
    and none may change them. The caches that tools keep beside them stay writable. The tree's
    folder becomes the sandbox user's, so packaging leaves the dependencies as they are."""
    sandbox.seal(repo / "node_modules", OWN_STATE)
    sandbox.hand_over(repo)


def build_tree(
    repo: Path,
    cache: Path,
    log_dir: Path,
    commit: str,
    *,
    force: bool = False,
    projects: tuple[str, ...] | None = None,
) -> None:
    """Installs dependencies from the shared store and builds with the shared turbo cache, then
    builds the native tools among `projects`, by default the sim's. Only the install writes the
    store, and only the build the turbo cache. With the sim's sandbox the install copies packages
    out of the store, and what each adds is sealed when it is done, so no later command changes
    it."""
    log_dir.mkdir(parents=True, exist_ok=True)
    store = cache / "pnpm-store"
    install = install_command(store, copy=sandbox.active() is not None)
    _run_or_fail(install, repo, INSTALL_SECONDS, log_dir / "install.log", commit, (store,))
    seal_dependencies(repo)
    turbo = None if force else cache / "turbo"
    build = build_command(repo, turbo, force=force)
    try:
        writes = () if turbo is None else (turbo,)
        _run_or_fail(build, repo, BUILD_SECONDS, log_dir / "build.log", commit, writes)
    finally:
        if turbo is not None:
            sandbox.seal_entries(turbo)
    build_native(repo, log_dir, commit, projects)


def build_native(
    repo: Path, log_dir: Path, commit: str, projects: tuple[str, ...] | None = None
) -> None:
    for native in native_build_commands(repo, projects):
        _run_or_fail(native, repo, BUILD_SECONDS, log_dir / LOG_NATIVE, commit)


def measure(repo: Path, log_dir: Path, commit: str) -> dict[str, Any]:
    log_dir.mkdir(parents=True, exist_ok=True)
    out = log_dir / "metrics.json"
    result = run_command(METRICS, repo, command_env(), 600, log_dir / "metrics.log", out)
    if not result.ok:
        raise _failure("Metrics", result, commit, 3000)
    data: dict[str, Any] = json.loads(out.read_text(encoding="utf-8"))
    return data


def check_static(
    repo: Path, projects: tuple[str, ...], log_dir: Path, commit: str, jobs: int = 1
) -> None:
    """The check's static steps on the base. A base that fails one would fail every submission
    with a miner's error code, so it counts as broken instead. A step this machine kept from
    running fails as it is, with the machine's code, so that the base is prepared again."""
    known = load_projects(repo)
    timeouts = load_scoring(repo).limits.step_seconds
    for name in projects:
        tool = known[name].tool_dir.removeprefix("tools/")
        work = log_dir / "static" / name
        work.mkdir(parents=True, exist_ok=True)
        (work / "changed.txt").write_text("")
        steps = [
            step
            for step in local_steps(tool, [], False, step_paths(work), native=known[name].native)
            if step.name not in ("build", "headless", "metrics")
        ]
        at_once = static_jobs(jobs, native=known[name].native)
        try:
            writes = (work / "vitest-cache",)
            logs = work / "logs"
            run_static(
                steps, repo, command_env(), timeouts, logs, GateLog(), at_once, writes=writes
            )
        except HarnessError as error:
            if not error.code.is_miner_fault:
                raise
            raise HarnessError(
                ErrorCode.VALIDATOR_BASE_BROKEN,
                f"{commit[:9]} fails the {error.gate} step for {name}, so every submission would "
                f"fail it:\n{error.message[-4000:]}",
            ) from error


def code_run(repo: Path, project: Project, out: Path, commit: str, workers: int = 1) -> ProjectRun:
    """The project's validation tests on the built base. A run that leaves no report, or runs
    over its time, makes the base broken, unless this machine kept it from running."""
    files = validation_files(repo, project)
    timeout = load_scoring(repo).limits.step_seconds.get("validation", 600)
    result = run_validation(repo, project, files, out, timeout=timeout, workers=workers)
    if files and result.fault is not None:
        raise HarnessError(
            ErrorCode.VALIDATOR_INTERNAL,
            f"The validation tests' run {result.fault} on this machine while {commit[:9]} was "
            f"prepared:\n{result.log}",
        )
    if files and (not result.ran or result.timed_out):
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"The validation tests did not run on {commit[:9]}:\n{result.log}",
        )
    return ProjectRun(result.outcomes, [])


def load_base(cache: Path, commit: str) -> BaseTree | None:
    """The base's results so far, one file per project. None when no project has results yet."""
    directory = cache / "bases" / commit
    projects: dict[str, ProjectRun] = {}
    metrics: dict[str, Any] = {}
    for path in sorted((directory / "projects").glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("results") != RESULTS:
            continue
        projects[data["project"]] = ProjectRun(tests_from_rows(data["tests"]), data["axe"])
        for key, value in data["metrics"].items():
            metrics.setdefault(key, {}).update(value)
    if not projects:
        return None
    return BaseTree(commit, directory / "repo", BaseResults(commit, metrics, projects))


def built_tree(
    source: Path, commit: str, cache: Path, projects: tuple[str, ...] | None = None
) -> Path:
    """`commit` cloned, installed and built once in bases/<commit>/repo. Each native tool among
    `projects` (by default the sim's) has its headless binary built the first time it is asked for,
    so a computer without Cargo can still check the browser projects. With the sim's sandbox, the
    installed dependencies and the native tools' vendored crates are sealed once they are there.

    A miner uses this as the base tree when the server already published the base's results.
    """
    directory = cache / "bases" / commit
    repo = directory / "repo"
    logs = directory / "logs"
    with exclusive(directory / "build.lock"):
        if not (directory / "built").is_file():
            clone(source, repo, commit)
            build_tree(repo, cache, logs, commit, projects=())
            (directory / "built").write_text(commit)
        # A base built before its dependencies were sealed is sealed now, before a check reads it.
        seal_dependencies(repo)
        for name in native_projects(repo, projects):
            marker = directory / f"headless-{name}"
            if not marker.is_file():
                marker.write_text(_headless(repo, logs, commit, name))
        # The native tools' crates, fetched by the first headless build: candidates link them.
        sandbox.seal(repo / VENDOR)
    return repo


NOT_BUILT = "not built: "


def not_built(cache: Path, commit: str, project: str) -> str | None:
    """Why a native project's headless binary does not compile on a built commit. None when it
    compiles, when it was not built yet, and for a browser project."""
    marker = cache / "bases" / commit / f"headless-{project}"
    text = marker.read_text(encoding="utf-8") if marker.is_file() else ""
    return text.removeprefix(NOT_BUILT) if text.startswith(NOT_BUILT) else None


def _headless(repo: Path, log_dir: Path, commit: str, name: str) -> str:
    """Builds one native tool's headless binary and returns what its marker says: the commit, or
    why the tool does not compile. A tool without a headless binary yet has every validation test
    failing, which is work for miners, not a broken base.

    Only the compiler refusing the tool says that. A build that was stopped or killed, that ran
    over its time or whose crates could not be fetched says nothing about the tool, and a marker
    for it would have the base's results kept with every test failing: it raises instead, so that
    no marker is written. Fetching the crates needs the network, so its failure is the machine's.
    So is a compiler the kernel killed, which Cargo itself survives and reports as a failed build.
    """
    for command in native_build_commands(repo, (name,)):
        result = run_command(command, repo, command_env(), BUILD_SECONDS, log_dir / LOG_NATIVE)
        if result.ok:
            continue
        what = " ".join(command[:3])
        if command[0] == "cargo" and COMPILER_KILLED in result.output:
            message = (
                f"{what} had a compiler killed on this machine while {commit[:9]} was "
                f"prepared:\n{result.output[-6000:]}"
            )
            raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, message)
        error = _failure(what, result, commit)
        if command[0] != "cargo" and error.code == ErrorCode.VALIDATOR_BASE_BROKEN:
            message = f"{what} could not fetch the crates of {commit[:9]}:\n{result.output[-6000:]}"
            raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, message)
        if result.timed_out or error.code != ErrorCode.VALIDATOR_BASE_BROKEN:
            raise error
        return f"{NOT_BUILT}{error.message[-2000:]}"
    return commit


@contextmanager
def _unused(directory: Path) -> Iterator[bool]:
    """Holds a base's build and preparation locks if nothing builds or checks it now, and gives
    whether it holds them."""
    locks = [directory / "build.lock", *sorted(directory.glob("prepare*.lock"))]
    with ExitStack() as stack:
        yield all(stack.enter_context(try_exclusive(lock)) for lock in locks)


def drop_tree(cache: Path, commit: str) -> bool:
    """Removes a base's built checkout and the markers that describe it: built, the headless
    binaries and the downloads. Its results stay, so later commits still take them over, and
    `built_tree` builds the checkout again when asked. False when there is nothing to remove, or
    the base is being built or checked now."""
    directory = cache / "bases" / commit
    repo = directory / "repo"
    patterns = ("built", "headless-*", "package-*")
    markers = [path for pattern in patterns for path in directory.glob(pattern)]
    if not markers and not repo.exists():
        return False
    with _unused(directory) as free:
        if not free:
            return False
        # Markers first: a base stopped half way through counts as not built.
        for marker in markers:
            marker.unlink(missing_ok=True)
        shutil.rmtree(repo, ignore_errors=True)
    return True


def drop_base(cache: Path, commit: str) -> bool:
    """Removes everything kept for a base, its results too. False when it is in use now."""
    directory = cache / "bases" / commit
    with _unused(directory) as free:
        if free:
            shutil.rmtree(directory, ignore_errors=True)
    return free


def prepare_project(
    source: Path, commit: str, cache: Path, project: str, workers: int = 1
) -> BaseTree:
    """`commit` built, put through `project`'s static steps, measured and run through its validation
    tests. The results are cached in bases/<commit>/projects/<project>.json, beside other projects';
    a second call returns them at once."""
    directory = cache / "bases" / commit
    with exclusive(directory / f"prepare-{project}.lock"):
        ready = load_base(cache, commit)
        if ready is not None and project in ready.results.projects:
            return ready
        repo = built_tree(source, commit, cache, (project,))
        logs = directory / "logs"
        check_static(repo, (project,), logs, commit, workers)
        metrics = measure(repo, logs / "metrics" / project, commit)
        known = load_projects(repo)[project]
        run = code_run(repo, known, directory / "runs" / project, commit, workers)
        save_project(cache, commit, project, known.tool_dir.removeprefix("tools/"), run, metrics)
    found = load_base(cache, commit)
    assert found is not None
    return found


def prepare_base(
    source: Path, commit: str, cache: Path, projects: tuple[str, ...], workers: int = 1
) -> BaseTree:
    """Each of `projects` prepared on `commit` with `prepare_project`, one after another."""
    for project in projects:
        prepare_project(source, commit, cache, project, workers)
    found = load_base(cache, commit)
    if found is None:
        found = BaseTree(commit, cache / "bases" / commit / "repo", BaseResults(commit, {}, {}))
    return found
