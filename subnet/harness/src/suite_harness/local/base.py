import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.playwright_report import TestKey
from suite_harness.gates.record import GateLog
from suite_harness.local.browser import (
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
    step_paths,
)
from suite_harness.local.run import command_env, run_command, run_static
from suite_harness.locking import exclusive
from suite_harness.workspace import clone
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import load_projects
from suite_shared.scoring import load_scoring

INSTALL_SECONDS = 1800
BUILD_SECONDS = 3600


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


def _run_or_fail(argv: tuple[str, ...], repo: Path, timeout: int, log: Path, commit: str) -> None:
    result = run_command(argv, repo, command_env(), timeout, log)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"{' '.join(argv[:3])} failed on {commit[:9]}:\n{result.output[-6000:]}",
        )


def build_tree(repo: Path, cache: Path, log_dir: Path, commit: str, *, force: bool = False) -> None:
    """Installs dependencies from the shared store and builds with the shared turbo cache."""
    log_dir.mkdir(parents=True, exist_ok=True)
    install = install_command(cache / "pnpm-store")
    _run_or_fail(install, repo, INSTALL_SECONDS, log_dir / "install.log", commit)
    build = build_command(repo, None if force else cache / "turbo", force=force)
    _run_or_fail(build, repo, BUILD_SECONDS, log_dir / "build.log", commit)
    for native in native_build_commands(repo):
        _run_or_fail(native, repo, BUILD_SECONDS, log_dir / "native-build.log", commit)


def measure(repo: Path, log_dir: Path, commit: str) -> dict[str, Any]:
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


def _project_run(suite: _Suite, previous: ProjectRun | None) -> ProjectRun:
    """Chromium runs every file. Firefox and WebKit run the tool's tests, the accessibility spec and
    the acceptance tests that pass in Chromium, so a criterion broken in one browser stays open.

    A failure is confirmed by a second run when the test is expected to pass: a tool test, the
    accessibility spec, a test met on the previous base, or any test in Firefox and WebKit.
    """
    project = suite.project
    if suite.native is not None:
        return _native_project_run(suite, previous)
    chromium = suite.run("chromium", suite.files)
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


def _native_project_run(suite: _Suite, previous: ProjectRun | None) -> ProjectRun:
    """A native tool's tests run once, in the native project, with the same confirmation of
    failures that a Chromium run has."""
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
        runs[name] = _project_run(suite, previous.projects.get(name) if previous else None)
    return runs


def load_base(cache: Path, commit: str) -> BaseTree | None:
    directory = cache / "bases" / commit
    results = directory / "results.json"
    if not results.is_file():
        return None
    return BaseTree(
        commit,
        directory / "repo",
        BaseResults.from_dict(json.loads(results.read_text(encoding="utf-8"))),
    )


def built_tree(source: Path, commit: str, cache: Path) -> Path:
    """`commit` cloned, installed and built once in bases/<commit>/repo, without the browser suite.

    A miner uses this as the base tree when the server already published the base's results.
    """
    directory = cache / "bases" / commit
    repo = directory / "repo"
    with exclusive(directory / "build.lock"):
        if not (directory / "built").is_file():
            clone(source, repo, commit)
            build_tree(repo, cache, directory / "logs", commit)
            (directory / "built").write_text(commit)
    return repo


def prepare_base(
    source: Path,
    commit: str,
    cache: Path,
    ports: tuple[int, int],
    projects: tuple[str, ...],
    workers: int = 1,
    previous: BaseResults | None = None,
) -> BaseTree:
    """`commit` built, put through the check's static steps, measured and run through each
    project's browser suite. `previous`, the last base's results, says which acceptance tests were
    met before, so a single flaky failure does not reopen them.

    The results are cached as bases/<commit>/results.json; a second call returns them at once.
    """
    directory = cache / "bases" / commit
    with exclusive(directory / "prepare.lock"):
        ready = load_base(cache, commit)
        if ready is not None:
            return ready
        repo = built_tree(source, commit, cache)
        logs = directory / "logs"
        check_static(repo, projects, logs, commit, workers)
        metrics = measure(repo, logs, commit)
        runs = browser_runs(repo, projects, ports, directory / "runs", commit, workers, previous)
        results = BaseResults(commit, metrics, runs)
        (directory / "results.json").write_text(json.dumps(results.to_dict(), indent=1))
        return BaseTree(commit, repo, results)
