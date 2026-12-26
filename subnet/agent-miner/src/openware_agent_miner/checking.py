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

from openware_agent_miner.client import SimClient
from openware_agent_miner.config import Config
from openware_agent_miner.files import write_whole
from openware_agent_miner.repo import WORK_DIR
from openware_harness.gates.build import native_build, native_headless
from openware_harness.local.base import (
    BaseResults,
    built_tree,
    load_base,
    prepare_base,
    save_results,
)
from openware_harness.local.browser import ALL_BROWSERS, first_browsers, native_run, run_openware
from openware_harness.local.check import CheckInputs, CheckReport, run_check
from openware_harness.local.commands import build_command, install_command
from openware_harness.local.run import command_env, command_of, run_command, stop_process
from openware_harness.local.validation import (
    damaged_file_tests,
    run_validation,
    test_files,
    validation_files,
)
from openware_harness.locking import exclusive
from openware_shared.devsim import DevsimSettings, load_devsim
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project, load_project, load_projects
from openware_shared.scoring import Scoring, load_scoring
from openware_shared.spec import Spec, load_spec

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
    test_files: dict[str, str]
    """The validation test file of each criterion and bug id."""

    @property
    def validation(self) -> tuple[str, ...]:
        return self.project.validation

    @property
    def acceptance(self) -> dict[str, str]:
        run = self.results.projects.get(self.project.id)
        return run.acceptance(self.project.id) if run else {}


def prepared_at(root: Path, project: str, results: BaseResults) -> Prepared:
    """Owner files are protected, so the ones at the base equal the server's."""
    known = load_project(root, project)
    return Prepared(
        results.commit,
        results,
        known,
        load_spec(root, project),
        load_scoring(root),
        load_devsim(root),
        test_files(root, known),
    )


def read_state(cache: Path) -> dict[str, Any]:
    """What the miner remembers between runs. A file that is missing or cannot be read holds
    nothing, so the next write makes it whole again."""
    try:
        data = json.loads((cache / "state.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_state(cache: Path, **values: Any) -> None:
    write_whole(cache / "state.json", json.dumps(read_state(cache) | values))


MINERS_OWN = "miner"
"""Marks a check.pid entry as the miner's own check, which no other check may stop."""


class LocalChecker:
    def __init__(self, config: Config, client: SimClient, *, standalone: bool = False) -> None:
        """`standalone` is the `agent-miner check` command: a check a later one may stop."""
        self.config, self.client = config, client
        self.repo, self.cache = config.repo, config.cache
        self.standalone = standalone
        self._syncing = threading.Lock()

    def check_seconds(self, project: str) -> float:
        """How long the project's last whole check took; each project's tests take their own time."""
        found = read_state(self.cache).get("check_seconds")
        seconds = found.get(project) if isinstance(found, dict) else None
        return float(seconds) if isinstance(seconds, int | float) else float(DEFAULT_CHECK_SECONDS)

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
        """Installs dependencies in the clone or a copy when its lockfile changed and builds the
        packages the check uses (cached). One sync at a time, as each keeps the CPU busy."""
        with self._syncing:
            lock = hashlib.sha256((tree / "pnpm-lock.yaml").read_bytes()).hexdigest()
            marker = tree / INSTALLED
            installed = marker.read_text(encoding="utf-8") if marker.is_file() else ""
            if installed != lock or not (tree / "node_modules").is_dir():
                self._run(install_command(self.cache / "pnpm-store"), "install", 1800, tree)
                marker.parent.mkdir(exist_ok=True)
                marker.write_text(lock, encoding="utf-8")
            self._run(build_command(tree, self.cache / "turbo"), "build", 3600, tree)
            # A native tool's headless binary is built by the check's own step.
            self._native_projects(tree, projects)

    def _native_projects(self, tree: Path, projects: tuple[str, ...]) -> list[Project]:
        """The projects that are native tools, which build with Cargo and the native vendor
        script, on Linux."""
        known = load_projects(tree)
        natives = [known[n] for n in projects if n in known and known[n].native]
        if natives and sys.platform == "win32":
            raise HarnessError(
                ErrorCode.VALIDATOR_CONFIG,
                f"{', '.join(p.id for p in natives)}: native tools build on Linux, so they need "
                "Linux or WSL 2. Take them out of projects in the miner config on Windows.",
            )
        return natives

    def install_browser(self) -> None:
        """For the tool's own browser tests and the owner's interface check; validation runs none."""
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
            return prepare_base(self.repo, commit, self.cache, (project,), self.config.jobs).results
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
        """Checks `patch` in `tree`. Checks take turns, across projects and within one, so none
        is slowed by another; `waiting` is called when this one has to wait for its turn, and the
        wait raises AbandonedError as soon as `abandon` returns true."""
        work = self.cache / "work" / prepared.project.id
        work.mkdir(parents=True, exist_ok=True)
        stop_earlier_check(work / "check.pid")
        with exclusive(work / "check.lock", waiting, abandon):
            owner = "" if self.standalone else f" {MINERS_OWN}"
            (work / "check.pid").write_text(f"{os.getpid()}{owner}")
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
            # Only a run that reached the validation tests says how long a whole check takes.
            found = read_state(self.cache).get("check_seconds")
            times = found if isinstance(found, dict) else {}
            times[prepared.project.id] = round(time.monotonic() - started)
            write_state(self.cache, check_seconds=times)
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
    """Stops an `agent-miner check` command still running in this work folder, such as one a CLI
    agent started before it was stopped at its deadline, so two checks never share the folder or
    the ports. The miner's own check is never stopped: a check that finds it running waits for it,
    and the file a stopped miner left behind may by now name the running miner."""
    try:
        pid, *owner = pid_file.read_text().split()
        earlier = int(pid)
    except (OSError, ValueError):
        return
    if earlier != os.getpid() and owner != [MINERS_OWN] and _is_check(command_of(earlier)):
        stop_process(earlier)


def _is_check(command: str) -> bool:
    """Whether a command line is the miner's `check` command, however it was launched."""
    words = [word.strip("\"'") for word in command.split()]
    return ("agent-miner" in command or "openware_agent_miner" in command) and "check" in words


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
    """Runs only `files`: validation tests or the damaged-file tests against the tool's headless
    session, or the tool's own browser tests against its build. A quick look while working; it
    decides nothing, the full check does."""
    repo = tree.path
    project = next(p for p in load_projects(repo).values() if p.tool_dir == tool_dir)
    code = {*validation_files(repo, project), *damaged_file_tests(repo, project)}
    browser = {
        p.relative_to(repo).as_posix() for p in (repo / tool_dir / "tests/e2e").rglob("*.spec.ts")
    }
    unknown = [f for f in files if f not in code | browser]
    if unknown:
        raise HarnessError(
            ErrorCode.VALIDATOR_CONFIG,
            f"Not a test of {project.id}: {', '.join(unknown)}. Give validation test files in "
            f"{' or '.join(project.validation)}, tests/damaged/{project.id}.test.ts or browser "
            f"tests under {tool_dir}/tests/e2e/, as repository paths.",
        )
    scoring = load_scoring(repo)
    work = config.cache / "work" / f"{project.id}-files"
    parts = []
    picked = [f for f in files if f in code]
    if picked:
        parts.append(
            _run_validation_files(repo, project, picked, work, scoring.limits.step_seconds)
        )
    picked = [f for f in files if f in browser]
    if picked:
        parts.append(
            _run_browser_files(config, tree, project, picked, work, scoring.limits.step_seconds)
        )
    return "\n\n".join(parts)


def _run_validation_files(
    repo: Path, project: Project, files: list[str], work: Path, seconds: dict[str, int]
) -> str:
    if project.native:
        log = work / "headless.log"
        log.parent.mkdir(parents=True, exist_ok=True)
        log.write_bytes(b"")
        for build in native_headless(project.tool_dir.removeprefix("tools/")):
            built = run_command(build, repo, command_env(), seconds["build"], log)
            if not built.ok:
                return f"The headless build failed:\n{built.output[-6000:]}"
    result = run_validation(
        repo, project, files, work / "validation", timeout=seconds.get("validation", 600)
    )
    if not result.ran:
        return f"The tests did not run:\n{result.log}"
    passed = sum(o == "passed" for o in result.outcomes.values())
    lines = _outcome_lines(result.outcomes, result.errors)
    return f"{passed} of {len(result.outcomes)} tests passed.\n" + "\n".join(lines)


def _run_browser_files(
    config: Config, tree: WorkTree, project: Project, files: list[str], work: Path,
    seconds: dict[str, int],
) -> str:  # fmt: skip
    repo, tool = tree.path, project.tool_dir.removeprefix("tools/")
    builds = (
        native_build(tool) if project.native else (("pnpm", "--filter", f"@tools/{tool}", "build"),)
    )
    log = work / "build.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    log.write_bytes(b"")
    for build in builds:
        built = run_command(build, repo, command_env(), seconds["build"], log)
        if not built.ok:
            return f"The build failed:\n{built.output[-6000:]}"
    native = native_run(repo, project)
    result = run_openware(
        repo, repo, files, tree.ports, work / "browser", tool=tool, timeout=seconds["interface"],
        workers=config.jobs, browsers=first_browsers(native), native=native,
    )  # fmt: skip
    if not result.ran:
        return f"The browser tests did not run:\n{result.log}"
    lines = _outcome_lines(result.outcomes, result.errors)
    head = f"{sum(o == 'passed' for o in result.outcomes.values())} of {len(result.outcomes)} browser tests passed"
    timed = " (stopped at the time limit)" if result.timed_out else ""
    return f"{head}{timed}.\n" + "\n".join(lines)
