"""The shared check on the miner's clone: the validator's `run_check` with the validator's commands.

The base's results come from the sim server when it has them; otherwise they are computed here
with the validator's `prepare_base`. The built base for the added-tests run is cached per commit.
"""

import hashlib
import json
import os
import shutil
import sys
import threading
import time
from collections.abc import Callable, Collection
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_agent_miner.client import SimClient
from suite_agent_miner.config import Config
from suite_agent_miner.repo import WORK_DIR
from suite_harness.gates.build import native_build
from suite_harness.local.base import (
    BaseResults,
    built_tree,
    load_base,
    prepare_base,
    save_results,
)
from suite_harness.local.browser import (
    ALL_BROWSERS,
    acceptance_dir,
    first_browsers,
    is_acceptance,
    native_run,
    run_suite,
    suite_files,
)
from suite_harness.local.check import CheckInputs, CheckReport, run_check
from suite_harness.local.commands import build_command, install_command
from suite_harness.local.run import command_env, command_of, run_command, stop_process
from suite_harness.locking import exclusive
from suite_shared.devsim import DevsimSettings, load_devsim
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project, load_project, load_projects
from suite_shared.scoring import Scoring, load_scoring
from suite_shared.spec import Spec, load_spec

DEFAULT_CHECK_SECONDS = 600
KEEP_BASES = 2
REPORT_KEY = "report.key"
INSTALLED = f"{WORK_DIR}/installed"
"""The lockfile's hash when the copy last installed its dependencies."""


@dataclass(frozen=True, slots=True)
class WorkTree:
    """Where a project is worked on: the clone, or the project's own copy when the miner works on
    several at once, with the two ports its browser tests serve on."""

    path: Path
    ports: tuple[int, int]


@dataclass(frozen=True, slots=True)
class Prepared:
    """A round's base for one project: its results and the owner's files at that commit."""

    commit: str
    results: BaseResults
    project: Project
    spec: Spec
    scoring: Scoring
    devsim: DevsimSettings
    acceptance_dir: str

    @property
    def acceptance(self) -> dict[str, str]:
        run = self.results.projects.get(self.project.id)
        return run.acceptance(self.project.id) if run else {}


def prepared_at(root: Path, project: str, results: BaseResults) -> Prepared:
    """Owner files are protected, so the ones at the base equal the server's."""
    return Prepared(
        results.commit,
        results,
        load_project(root, project),
        load_spec(root, project),
        load_scoring(root),
        load_devsim(root),
        acceptance_dir(root, project),
    )


def read_state(cache: Path) -> dict[str, Any]:
    path = cache / "state.json"
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return data


def write_state(cache: Path, **values: Any) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "state.json").write_text(json.dumps(read_state(cache) | values), encoding="utf-8")


class LocalChecker:
    def __init__(self, config: Config, client: SimClient) -> None:
        self.config, self.client = config, client
        self.repo, self.cache = config.repo, config.cache
        self._syncing = threading.Lock()

    @property
    def check_seconds(self) -> float:
        return float(read_state(self.cache).get("check_seconds", DEFAULT_CHECK_SECONDS))

    def _run(self, argv: tuple[str, ...], name: str, timeout: int, tree: Path) -> None:
        log = self.cache / "logs" / f"{name}.log"
        log.parent.mkdir(parents=True, exist_ok=True)
        log.write_bytes(b"")
        result = run_command(argv, tree, command_env(), timeout, log)
        if not result.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_CONFIG, f"{' '.join(argv[:3])} failed (log: {log}):\n"
                f"{result.output[-3000:]}"
            )  # fmt: skip

    def sync(self, tree: Path, projects: tuple[str, ...]) -> None:
        """Installs dependencies in the clone or a copy when its lockfile changed, and builds what
        the check serves (cached). One sync at a time, as each keeps the CPU busy."""
        with self._syncing:
            lock = hashlib.sha256((tree / "pnpm-lock.yaml").read_bytes()).hexdigest()
            marker = tree / INSTALLED
            installed = marker.read_text(encoding="utf-8") if marker.is_file() else ""
            if installed != lock or not (tree / "node_modules").is_dir():
                self._run(install_command(self.cache / "pnpm-store"), "install", 1800, tree)
                marker.parent.mkdir(exist_ok=True)
                marker.write_text(lock, encoding="utf-8")
            self._run(build_command(tree, self.cache / "turbo"), "build", 3600, tree)
            for project in self._native_projects(tree, projects):
                for command in native_build(project.tool_dir.removeprefix("tools/")):
                    self._run(command, "native-build", 3600, tree)

    def _native_projects(self, tree: Path, projects: tuple[str, ...]) -> list[Project]:
        """The projects that are native tools, which build with Cargo and run their tests in a
        Linux desktop session."""
        known = load_projects(tree)
        natives = [known[n] for n in projects if n in known and known[n].native]
        if natives and sys.platform == "win32":
            raise HarnessError(
                ErrorCode.VALIDATOR_CONFIG,
                f"{', '.join(p.id for p in natives)}: native tools are checked in a Linux desktop "
                "session, so they need Linux or WSL 2. Take them out of projects in the miner "
                "config on Windows.",
            )
        return natives

    def install_browser(self) -> None:
        """Chromium runs every check; Firefox and WebKit run acceptance tests that fail only there."""
        argv = ("pnpm", "exec", "playwright", "install", *ALL_BROWSERS)
        self._run(argv, "playwright", 1800, self.repo)

    def results(self, project: str, commit: str, ports: tuple[int, int]) -> BaseResults:
        """The server's results for the base, or the validator's preparation run here."""
        ready = load_base(self.cache, commit)
        if ready is not None and project in ready.results.projects:
            return ready.results
        data = self.client.base_results(commit)
        found = BaseResults.from_dict(data) if data else None
        if found is None or project not in found.projects:
            return prepare_base(self.repo, commit, self.cache, ports, (project,)).results
        return found

    def base_tree(self, commit: str, project: str, results: BaseResults) -> Path:
        """The built base, with the project's native tool if it is one; the project's results are
        saved beside it so a later call finds both."""
        tree = built_tree(self.repo, commit, self.cache, (project,))
        ready = load_base(self.cache, commit)
        if ready is None or project not in ready.results.projects:
            mine = BaseResults(commit, results.metrics, {project: results.projects[project]})
            save_results(self.cache, mine, load_projects(tree))
        return tree

    def cached(self, prepared: Prepared, patch: str) -> CheckReport | None:
        """The last check's report when it checked exactly this patch on this base, such as the
        check a CLI agent ran itself, so the same check does not run twice."""
        work = self.cache / "work" / prepared.project.id
        try:
            key = (work / REPORT_KEY).read_text(encoding="utf-8")
            data = json.loads((work / "report.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if key != report_key(prepared.commit, patch) or data.get("status") == "error":
            return None
        return CheckReport(data)

    def check(
        self,
        prepared: Prepared,
        base_tree: Path,
        patch: str,
        tree: WorkTree,
        waiting: Callable[[], None] | None = None,
        abandon: Callable[[], bool] | None = None,
    ) -> CheckReport:
        """Checks `patch` in `tree`. Checks take turns across projects, so none is slowed by
        another; `waiting` is called when this one has to wait for its turn, and the wait raises
        AbandonedError as soon as `abandon` returns true."""
        work = self.cache / "work" / prepared.project.id
        work.mkdir(parents=True, exist_ok=True)
        stop_earlier_check(work / "check.pid")
        with exclusive(work / "check.lock"):
            (work / "check.pid").write_text(str(os.getpid()))
            try:
                with exclusive(self.cache / "checks.lock", waiting, abandon):
                    return self._check(prepared, base_tree, patch, work, tree)
            finally:
                (work / "check.pid").unlink(missing_ok=True)

    def _check(
        self, prepared: Prepared, base_tree: Path, patch: str, work: Path, tree: WorkTree
    ) -> CheckReport:
        inputs = CheckInputs(
            tree=tree.path, patch=patch, base=prepared.results, base_tree=base_tree,
            project=prepared.project, spec=prepared.spec, scoring=prepared.scoring,
            devsim=prepared.devsim, ports=tree.ports, work=work, jobs=self.config.jobs,
        )  # fmt: skip
        started = time.monotonic()
        (work / REPORT_KEY).unlink(missing_ok=True)
        report = run_check(inputs)
        (work / "report.json").write_text(json.dumps(report.data, indent=1), encoding="utf-8")
        (work / REPORT_KEY).write_text(report_key(prepared.commit, patch), encoding="utf-8")
        if report.data["tests"]:
            # Only a run that reached the browser tests says how long a whole check takes.
            write_state(self.cache, check_seconds=round(time.monotonic() - started))
        return report

    def prune(self, keep: Collection[str]) -> None:
        """Keeps the newest built bases and the ones projects work on now; each takes hundreds of
        megabytes."""
        bases = self.cache / "bases"
        if not bases.is_dir():
            return
        found = sorted(bases.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in [p for p in found if p.name not in keep][KEEP_BASES:]:
            shutil.rmtree(old, ignore_errors=True)


def stop_earlier_check(pid_file: Path) -> None:
    """Stops a check still running in this work folder, such as one a CLI agent started before it
    was stopped at its deadline, so two checks never share the folder or the ports."""
    try:
        pid = int(pid_file.read_text().strip())
    except (OSError, ValueError):
        return
    command = command_of(pid)
    if pid != os.getpid() and ("agent-miner" in command or "suite_agent_miner" in command):
        stop_process(pid)


def report_key(base: str, patch: str) -> str:
    return hashlib.sha256(f"{base}\n{patch}".encode()).hexdigest()


def _outcome_lines(outcomes: dict[tuple[str, str, str], str], errors: dict[Any, str]) -> list[str]:
    lines = []
    for key, outcome in sorted(outcomes.items()):
        lines.append(f"{outcome:7} {key[1]} ({key[0]}, {key[2]})")
        if key in errors:
            lines.append("        " + errors[key][:1200].replace("\n", "\n        "))
    return lines


def run_files(config: Config, tree: WorkTree, tool_dir: str, files: list[str]) -> str:
    """Builds the tool in the clone or copy and runs only `files` against it: a quick look at a few
    tests while working. It decides nothing; the full check does."""
    repo = tree.path
    project = next(p for p in load_projects(repo).values() if p.tool_dir == tool_dir)
    known = set(suite_files(repo, project.id, tool_dir, native=project.native))
    unknown = [f for f in files if f not in known]
    if unknown:
        raise HarnessError(
            ErrorCode.VALIDATOR_CONFIG,
            f"Not a browser test of {project.id}: {', '.join(unknown)}. Give acceptance test files "
            f"or files under {tool_dir}/tests/e2e/ as repository paths.",
        )
    scoring = load_scoring(repo)
    work = config.cache / "work" / f"{project.id}-files"
    tool = tool_dir.removeprefix("tools/")
    builds = (
        native_build(tool) if project.native else (("pnpm", "--filter", f"@tools/{tool}", "build"),)
    )
    log = work / "build.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    log.write_bytes(b"")
    for build in builds:
        built = run_command(build, repo, command_env(), scoring.limits.step_seconds["build"], log)
        if not built.ok:
            return f"The build failed:\n{built.output[-6000:]}"
    native = native_run(repo, project)
    result = run_suite(
        repo, repo, files, tree.ports, work, tool=tool,
        timeout=scoring.limits.step_seconds["e2e"], workers=config.jobs,
        browsers=first_browsers(native), native=native,
    )  # fmt: skip
    if not result.ran:
        return f"The tests did not run:\n{result.log}"
    lines = _outcome_lines(result.outcomes, result.errors)
    acceptance = sum(
        1 for k, o in result.outcomes.items() if is_acceptance(k[0], project.id) and o == "passed"
    )
    head = f"{sum(o == 'passed' for o in result.outcomes.values())} of {len(result.outcomes)} tests passed"
    timed = " (stopped at the time limit)" if result.timed_out else ""
    return f"{head}{timed}, {acceptance} of them acceptance tests.\n" + "\n".join(lines)
