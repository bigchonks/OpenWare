import json
import os
import threading
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.playwright_report import TestKey
from suite_harness.gates.record import GateLog
from suite_harness.local.browser import (
    ACCEPTANCE_ROOTS,
    CHROMIUM,
    FIRST_RUN,
    OTHER_BROWSERS,
    NativeRun,
    Rerun,
    SuiteResult,
    confirm_failures,
    first_browsers,
    is_acceptance,
    merged,
    native_run,
    run_suite,
    suite_files,
)
from suite_harness.local.commands import (
    METRICS,
    build_command,
    install_command,
    local_steps,
    native_build_commands,
    native_projects,
    step_paths,
)
from suite_harness.local.run import command_env, run_command, run_static
from suite_harness.locking import exclusive
from suite_harness.workspace import clone
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project, load_projects
from suite_shared.scoring import load_scoring

INSTALL_SECONDS = 1800
BUILD_SECONDS = 3600
UNREAD_BY_CHECKS = ("subnet/", "docs/")
"""Python and documents that no check or browser run reads: the validator's own code runs them."""


def acceptance_outcomes(tests: dict[TestKey, str], project: str) -> dict[str, str]:
    """passed or failed per acceptance test title. A title passes only if it passed in every browser."""
    found: dict[str, str] = {}
    for (file, title, _), outcome in tests.items():
        if is_acceptance(file, project):
            passed = outcome == "passed" and found.get(title, "passed") == "passed"
            found[title] = "passed" if passed else "failed"
    return found


def chromium_passed(tests: dict[TestKey, str], project: str) -> set[TestKey]:
    """Acceptance tests that pass in Chromium, the ones a base also runs in Firefox and WebKit, or
    for a native tool in its one native run."""
    return {
        key
        for key, outcome in tests.items()
        if is_acceptance(key[0], project) and key[2] in FIRST_RUN and outcome == "passed"
    }


def tests_to_rows(tests: dict[TestKey, str]) -> list[dict[str, str]]:
    return [
        {"file": file, "title": title, "project": browser, "outcome": outcome}
        for (file, title, browser), outcome in sorted(tests.items())
    ]


def tests_from_rows(rows: list[dict[str, str]]) -> dict[TestKey, str]:
    return {(row["file"], row["title"], row["project"]): row["outcome"] for row in rows}


@dataclass(frozen=True, slots=True)
class ProjectRun:
    """One project's browser suite on a base: outcomes per test and recorded axe violations."""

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
            "schema_version": 1,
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
    """The files that belong to one project: its tool, its acceptance tests and its spec."""
    return (
        f"{project.tool_dir}/",
        *(f"{root}/{project.id}/" for root in ACCEPTANCE_ROOTS),
        f"product/spec/{project.id}.yaml",
    )


def affected(known: Mapping[str, Project], project: str, paths: Iterable[str]) -> bool:
    """Whether changing `paths` can change `project`'s base results. Only another project's own
    files, and files no check reads, leave them as they were."""
    others = tuple(path for name, p in known.items() if name != project for path in owned_paths(p))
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
            "schema_version": 1,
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


def seed_file(cache: Path, commit: str, project: str) -> Path:
    """Where the first run of the check that merged `commit` is kept for its base."""
    return cache / "bases" / commit / "seeds" / f"{project}.json"


def save_seed(path: Path, suite: SuiteResult) -> None:
    """A check's first run, in Chromium or the native project, which the base of the commit that
    merges it takes instead of running the same tests on the same code again."""
    if not suite.ran or suite.timed_out:
        return
    first = {key: outcome for key, outcome in suite.outcomes.items() if key[2] in FIRST_RUN}
    _write_json(
        path,
        {
            "schema_version": 1,
            "tests": tests_to_rows(first),
            "axe": suite.axe,
            "files": suite.files,
        },
    )


def load_seed(path: Path) -> SuiteResult | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return SuiteResult(tests_from_rows(data["tests"]), data["axe"], {}, files=data["files"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _run_or_fail(argv: tuple[str, ...], repo: Path, timeout: int, log: Path, commit: str) -> None:
    result = run_command(argv, repo, command_env(), timeout, log)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"{' '.join(argv[:3])} failed on {commit[:9]}:\n{result.output[-6000:]}",
        )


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
    builds the native tools among `projects`, by default the sim's."""
    log_dir.mkdir(parents=True, exist_ok=True)
    install = install_command(cache / "pnpm-store")
    _run_or_fail(install, repo, INSTALL_SECONDS, log_dir / "install.log", commit)
    build = build_command(repo, None if force else cache / "turbo", force=force)
    _run_or_fail(build, repo, BUILD_SECONDS, log_dir / "build.log", commit)
    build_native(repo, log_dir, commit, projects)


def build_native(
    repo: Path, log_dir: Path, commit: str, projects: tuple[str, ...] | None = None
) -> None:
    for native in native_build_commands(repo, projects):
        _run_or_fail(native, repo, BUILD_SECONDS, log_dir / "native-build.log", commit)


def measure(repo: Path, log_dir: Path, commit: str) -> dict[str, Any]:
    log_dir.mkdir(parents=True, exist_ok=True)
    out = log_dir / "metrics.json"
    result = run_command(METRICS, repo, command_env(), 600, log_dir / "metrics.log", out)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"Metrics failed on {commit[:9]}:\n{result.output[-3000:]}",
        )
    data: dict[str, Any] = json.loads(out.read_text(encoding="utf-8"))
    return data


def check_static(
    repo: Path, projects: tuple[str, ...], log_dir: Path, commit: str, jobs: int = 1
) -> None:
    """The check's static steps on the base. A base that fails one would fail every submission
    with a miner's error code, so it counts as broken instead."""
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
            if step.name not in ("build", "metrics")
        ]
        try:
            run_static(steps, repo, command_env(), timeouts, work / "logs", GateLog(), jobs)
        except HarnessError as error:
            raise HarnessError(
                ErrorCode.VALIDATOR_BASE_BROKEN,
                f"{commit[:9]} fails the {error.gate} step for {name}, so every submission would "
                f"fail it:\n{error.message[-4000:]}",
            ) from error


@dataclass(frozen=True, slots=True)
class _Suite:
    repo: Path
    project: str
    files: list[str]
    ports: tuple[int, int]
    out: Path
    tool: str
    timeout: int
    workers: int
    commit: str
    native: NativeRun | None = None

    def run(
        self,
        folder: str,
        files: list[str],
        browsers: tuple[str, ...] = CHROMIUM,
        titles: set[str] | None = None,
    ) -> SuiteResult:
        if not files or (titles is not None and not titles):
            return SuiteResult({}, [], {}, ran=False)
        result = run_suite(
            self.repo, self.repo, files, self.ports, self.out / folder, tool=self.tool,
            timeout=self.timeout, browsers=browsers, workers=self.workers, titles=titles,
            native=self.native,
        )  # fmt: skip
        if not result.ran:
            raise HarnessError(
                ErrorCode.VALIDATOR_BASE_BROKEN,
                f"The browser suite did not run on {self.commit[:9]}:\n{result.log}",
            )
        return result

    def confirm(self, folder: str, result: SuiteResult, keys: set[TestKey]) -> SuiteResult:
        again = Rerun(
            self.repo, self.repo, self.ports, self.out / folder, self.tool, self.timeout,
            self.workers, self.native,
        )  # fmt: skip
        return confirm_failures(result, keys, again)


def _project_run(
    suite: _Suite, previous: ProjectRun | None, seed: SuiteResult | None = None
) -> ProjectRun:
    """Chromium runs every file. Firefox and WebKit run the tool's tests, the accessibility spec and
    the acceptance tests that pass in Chromium, so a criterion broken in one browser stays open.
    `seed`, the Chromium run of the check that merged this code, takes the first run's place.

    A failure is confirmed by a second run when the test is expected to pass: a tool test, the
    accessibility spec, a test met on the previous base, or any test in Firefox and WebKit.
    """
    project = suite.project
    if seed is not None and sorted(seed.files) != sorted(suite.files):
        seed = None
    if suite.native is not None:
        return _native_project_run(suite, previous, seed)
    chromium = seed if seed is not None else suite.run("chromium", suite.files)
    expected = {
        key
        for key in chromium.outcomes
        if not is_acceptance(key[0], project)
        or (previous is not None and previous.tests.get(key) == "passed")
    }
    chromium = suite.confirm("chromium-again", chromium, expected)
    met = chromium_passed(chromium.outcomes, project)
    tools = [f for f in suite.files if not is_acceptance(f, project)]
    others = suite.run("others", tools, browsers=OTHER_BROWSERS)
    accepted = suite.run(
        "others-acceptance", sorted({key[0] for key in met}), browsers=OTHER_BROWSERS,
        titles={key[1] for key in met},
    )  # fmt: skip
    others = merged(others, accepted)
    others = suite.confirm("others-again", others, set(others.outcomes))
    return ProjectRun(merged(chromium, others).outcomes, chromium.axe)


def _native_project_run(
    suite: _Suite, previous: ProjectRun | None, seed: SuiteResult | None
) -> ProjectRun:
    """A native tool's tests run once, in the native project, with the same confirmation of
    failures that a Chromium run has."""
    first = seed
    if first is None:
        first = suite.run("native", suite.files, browsers=first_browsers(suite.native))
    expected = {
        key
        for key in first.outcomes
        if not is_acceptance(key[0], suite.project)
        or (previous is not None and previous.tests.get(key) == "passed")
    }
    return ProjectRun(suite.confirm("native-again", first, expected).outcomes, [])


def browser_runs(
    repo: Path,
    projects: tuple[str, ...],
    ports: tuple[int, int],
    out: Path,
    commit: str,
    workers: int = 1,
    previous: "BaseResults | None" = None,
    seeds: Mapping[str, SuiteResult] | None = None,
) -> dict[str, ProjectRun]:
    known = load_projects(repo)
    timeout = load_scoring(repo).limits.step_seconds["e2e"]
    runs: dict[str, ProjectRun] = {}
    for name in projects:
        tool_dir = known[name].tool_dir
        suite = _Suite(
            repo, name, suite_files(repo, name, tool_dir, native=known[name].native), ports, out / name,
            tool_dir.removeprefix("tools/"), timeout, workers, commit, native_run(repo, known[name]),
        )  # fmt: skip
        before = previous.projects.get(name) if previous else None
        runs[name] = _project_run(suite, before, (seeds or {}).get(name))
    return runs


def load_base(cache: Path, commit: str) -> BaseTree | None:
    """The base's results so far: each project's own file, over the one file for every project
    that earlier versions wrote. None when no project has results yet."""
    directory = cache / "bases" / commit
    projects: dict[str, ProjectRun] = {}
    metrics: dict[str, Any] = {}
    whole = directory / "results.json"
    if whole.is_file():
        earlier = BaseResults.from_dict(json.loads(whole.read_text(encoding="utf-8")))
        projects = dict(earlier.projects)
        metrics = {k: dict(v) if isinstance(v, dict) else v for k, v in earlier.metrics.items()}
    for path in sorted((directory / "projects").glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        projects[data["project"]] = ProjectRun(tests_from_rows(data["tests"]), data["axe"])
        for key, value in data["metrics"].items():
            metrics.setdefault(key, {}).update(value)
    if not projects:
        return None
    return BaseTree(commit, directory / "repo", BaseResults(commit, metrics, projects))


def built_tree(
    source: Path, commit: str, cache: Path, projects: tuple[str, ...] | None = None
) -> Path:
    """`commit` cloned, installed and built once in bases/<commit>/repo, without the browser suite.
    Each native tool among `projects` (by default the sim's) is built the first time it is asked
    for, so a computer without Cargo can still check the browser projects.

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
        for name in native_projects(repo, projects):
            marker = directory / f"built-{name}"
            if not marker.is_file():
                build_native(repo, logs, commit, (name,))
                marker.write_text(commit)
    return repo


def prepare_project(
    source: Path,
    commit: str,
    cache: Path,
    ports: tuple[int, int],
    project: str,
    workers: int = 1,
    previous: ProjectRun | None = None,
    seed: SuiteResult | None = None,
) -> BaseTree:
    """`commit` built, put through `project`'s static steps, measured and run through its browser
    suite. `previous`, its last base's results, says which acceptance tests were met before, so a
    single flaky failure does not reopen them; `seed` is the first run of the check that merged
    this code, if there was one.

    The results are cached in bases/<commit>/projects/<project>.json, beside other projects'; a
    second call returns them at once.
    """
    directory = cache / "bases" / commit
    with exclusive(directory / f"prepare-{project}.lock"):
        ready = load_base(cache, commit)
        if ready is not None and project in ready.results.projects:
            return ready
        repo = built_tree(source, commit, cache, (project,))
        logs = directory / "logs"
        check_static(repo, (project,), logs, commit, workers)
        metrics = measure(repo, logs / "metrics" / project, commit)
        earlier = BaseResults(commit, {}, {project: previous}) if previous else None
        runs = browser_runs(
            repo, (project,), ports, directory / "runs", commit, workers, earlier,
            {project: seed} if seed else None,
        )  # fmt: skip
        tool = load_projects(repo)[project].tool_dir.removeprefix("tools/")
        save_project(cache, commit, project, tool, runs[project], metrics)
    found = load_base(cache, commit)
    assert found is not None
    return found


def prepare_base(
    source: Path,
    commit: str,
    cache: Path,
    ports: tuple[int, int],
    projects: tuple[str, ...],
    workers: int = 1,
    previous: BaseResults | None = None,
) -> BaseTree:
    """Each of `projects` prepared on `commit` with `prepare_project`, one after another."""
    for project in projects:
        before = previous.projects.get(project) if previous else None
        prepare_project(source, commit, cache, ports, project, workers, before)
    found = load_base(cache, commit)
    if found is None:
        found = BaseTree(commit, cache / "bases" / commit / "repo", BaseResults(commit, {}, {}))
    return found
