"""Each project has rounds of its own, on its own clock, and the miner works on each ticked project's
round as it opens. One project's round: start from its base, prompt the agent, check, feed failures
back, and push the best passing state to the miner's ref as soon as it exists, so a submission is
in place before the round closes. If later work does not pass in time, the last push stands.

A project's work is a series of tasks. Features and bugs picked on the miner's page come first,
one at a time and each with its own model, effort and limits; without picks, or after them if the
project says so, the agent chooses the next open feature itself after each push.

With `parallel` above 1, that many projects are worked on at once, each in its own copy of the
clone with its own ports. Checks take turns, so the project in a higher slot stops its agent a
check earlier, and its last check is done before the next project's.

The miner's page can pause the miner or a project, skip a project's round, and end the running
task: cancel throws its unpushed work away, wrap up checks it and pushes it if it adds value, and
stop ends the project for its round."""

import hashlib
import json
import math
import shutil
import threading
import time
from collections.abc import Callable, Collection
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from subprocess import CalledProcessError
from typing import Any, Protocol

from suite_agent_miner.activity import Activity, TaskRecord
from suite_agent_miner.checking import Prepared, WorkTree, prepared_at
from suite_agent_miner.client import SimError
from suite_agent_miner.config import ConfigError, ProjectSettings, TaskSettings
from suite_agent_miner.control import Control
from suite_agent_miner.loop import AgentRun
from suite_agent_miner.prompt import (
    PromptFacts,
    acceptance_ids,
    fix_prompt,
    next_prompt,
    task_prompt,
)
from suite_agent_miner.repo import (
    WORK_DIR,
    GitError,
    commit,
    discard,
    has_commit,
    push,
    start_round,
    undo_outside,
    work_copy,
)
from suite_harness.local.base import BaseResults
from suite_harness.local.changes import working_tree_patch
from suite_harness.local.check import CheckReport
from suite_harness.local.run import stop_running
from suite_harness.local.summary import summary
from suite_harness.locking import AbandonedError
from suite_shared.errors import HarnessError

MIN_AGENT_SECONDS = 60
MIN_NEXT_SECONDS = 5 * 60
"""Agent time a push must leave before the agent starts on the next task."""
CHECK_SLACK_SECONDS = 30
ROUND_FILE = f"{WORK_DIR}/round.json"
PUSHED_FILE = f"{WORK_DIR}/pushed.json"
KEEP_ROUNDS = 3
"""Rounds of each project whose task records (prompts, reports, diffs) are kept for the page."""
POLL_SECONDS = 15.0
"""How often the miner asks the server which rounds are open."""
_PUSHED = threading.Lock()


class Agent(Protocol):
    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun: ...
    def stop(self) -> None: ...


@dataclass(frozen=True, slots=True)
class AgentJob:
    """What an agent is made for: one project in one round, with the model and effort to use."""

    project: str
    tool_dir: str
    tree: WorkTree
    run_checks: Callable[[], str]
    model: str | None = None
    effort: str | None = None


class Checker(Protocol):
    @property
    def check_seconds(self) -> float: ...
    def sync(self, tree: Path, projects: tuple[str, ...]) -> None: ...
    def results(self, project: str, commit: str, ports: tuple[int, int]) -> BaseResults: ...
    def base_tree(self, commit: str, project: str, results: BaseResults) -> Path: ...
    def check(
        self,
        prepared: Prepared,
        base_tree: Path,
        patch: str,
        tree: WorkTree,
        waiting: Callable[[], None] | None = None,
        abandon: Callable[[], bool] | None = None,
    ) -> CheckReport: ...
    def cached(self, prepared: Prepared, patch: str) -> CheckReport | None: ...
    def prune(self, keep: Collection[str]) -> None: ...


AgentFactory = Callable[[AgentJob], Agent]


@dataclass(frozen=True, slots=True)
class RoundInfo:
    """One project's open round."""

    number: int
    project: str
    base: str
    closes_at: datetime
    deadline: float
    """The clock reading at which the round closes, corrected for the server's clock."""

    @classmethod
    def parse(cls, data: dict[str, Any], now: str, clock: float) -> "RoundInfo | None":
        if data.get("status") != "open":
            return None
        closes = datetime.fromisoformat(data["closes_at"])
        left = (closes - datetime.fromisoformat(now)).total_seconds()
        number, project, base = int(data["number"]), str(data["project"]), str(data["base_commit"])
        return cls(number, project, base, closes, clock + left)

    def at(self, clock: float) -> datetime:
        return self.closes_at - timedelta(seconds=self.deadline - clock)


def open_rounds(data: dict[str, Any], clock: float) -> dict[str, RoundInfo]:
    """Each project's open round, from the server's /api/rounds/current."""
    now = str(data.get("now") or datetime.now(UTC).isoformat())
    found = {}
    for project, row in (data.get("projects") or {}).items():
        info = RoundInfo.parse({**row, "project": project}, now, clock)
        if info is not None:
            found[project] = info
    return found


@dataclass(frozen=True, slots=True)
class Outcome:
    project: str
    pushed: str | None
    value: float
    note: str


@dataclass(frozen=True, slots=True)
class Task:
    """A task as the miner works on it, with its settings worked out."""

    id: str | None
    """The picked feature or bug; None when the agent chooses."""
    model: str | None
    effort: str | None
    time_limit: float | None
    """Minutes of agent time for the task; None leaves it the project's time."""
    fix_rounds: int


@dataclass(frozen=True, slots=True)
class TaskEnd:
    outcome: str
    note: str
    stop: bool = False
    """The project ends for the round."""


@dataclass(frozen=True, slots=True)
class Pushed:
    """The best submission this clone pushed in a round, so a restarted miner only improves on it."""

    commit: str
    value: float

    @staticmethod
    def read(repo: Path, info: RoundInfo, project: str) -> "Pushed | None":
        try:
            data = json.loads((repo / PUSHED_FILE).read_text(encoding="utf-8"))
            entry = data["projects"][project]
            if (entry["round"], entry["base"]) != (info.number, info.base):
                return None
            return Pushed(str(entry["commit"]), float(entry["value"]))
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def write(self, repo: Path, info: RoundInfo, project: str) -> None:
        """Kept in the clone with each project's own round, so projects worked on at once take
        turns."""
        path = repo / PUSHED_FILE
        with _PUSHED:
            try:
                found = json.loads(path.read_text(encoding="utf-8")).get("projects", {})
            except (OSError, ValueError, AttributeError):
                found = {}
            kept = {p: e for p, e in found.items() if isinstance(e, dict) and "round" in e}
            kept[project] = {
                "round": info.number, "base": info.base, "commit": self.commit, "value": self.value,
            }  # fmt: skip
            path.parent.mkdir(exist_ok=True)
            path.write_text(json.dumps({"projects": kept}), encoding="utf-8")


@dataclass
class Miner:
    repo: Path
    name: str
    projects: tuple[str, ...]
    push_margin: float
    max_fix_rounds: int
    time_budget: float | None
    checker: Checker
    make_agent: AgentFactory
    check_hint: str
    files_hint: str = ""
    clock: Callable[[], float] = time.monotonic
    say: Callable[[str], None] = print
    activity: Activity = field(default_factory=Activity)
    parallel: int = 1
    serve_ports: tuple[int, int] = (4173, 4174)
    copies: Path | None = None
    """Where each project's copy of the clone goes when parallel is above 1; None keeps all work
    in the clone."""
    default_model: str | None = None
    default_effort: str | None = None
    settings: dict[str, ProjectSettings] = field(default_factory=dict)
    """Each project's settings from the config, which the page changes while the miner runs."""
    control: Control = field(default_factory=Control)
    records: Path | None = None
    """Where each task's prompts, last check report and diff are kept for the page."""
    poll_seconds: float = POLL_SECONDS
    on_outcome: Callable[["Outcome"], None] | None = None
    """Told of each project's outcome as its round ends for the miner."""
    _slots: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    _started: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    """The round each running project works on."""
    _ended: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    """The last round each project's work ended in, so it starts once per round."""
    _bases: dict[str, str] = field(default_factory=dict, init=False, repr=False)
    """Each project's latest base, which pruning keeps."""
    _waiting: dict[str, str] = field(default_factory=dict, init=False, repr=False)
    """Why the server cannot open a project's next round yet, by project."""
    _said: str = field(default="", init=False, repr=False)
    _lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _wake: threading.Event = field(default_factory=threading.Event, init=False, repr=False)

    def __post_init__(self) -> None:
        self.control.on_change = self.wake

    def step(self, text: str, project: str | None = None, stage: str = "Working") -> None:
        """Says what the miner does now, which its page shows at the top."""
        self.activity.step(text, project, stage)
        self.say(f"{project}: {text}" if project else text)

    def wake(self) -> None:
        """Something changed on the page: the round looks again at once."""
        self._wake.set()

    def ports(self, slot: int) -> tuple[int, int]:
        """The serve ports for a slot: the configured pair for the first, then pairs above it."""
        first, second = self.serve_ports
        apart = abs(second - first) + 1
        return first + slot * apart, second + slot * apart

    def reserve(self, project: str) -> float:
        """The time an agent leaves before the round closes: the push margin, its own last check,
        and the last checks of running projects in lower slots, which come after its own."""
        with self._lock:
            slot = self._slots.get(project, 0)
            later = sum(1 for s in self._slots.values() if s < slot)
        return self.push_margin + self.checker.check_seconds * (1 + later)

    def project_settings(self, project: str) -> ProjectSettings:
        return self.settings.get(project, ProjectSettings())

    def task(self, project: str, task: str | None) -> Task:
        """A task's settings: its own, else its project's, else the miner's."""
        settings = self.project_settings(project)
        own = settings.task_settings.get(task, TaskSettings()) if task else TaskSettings()
        fixes = next(
            n for n in (own.max_fix_rounds, settings.max_fix_rounds, self.max_fix_rounds)
            if n is not None
        )  # fmt: skip
        return Task(
            task,
            own.model or settings.model or self.default_model,
            own.effort or settings.effort or self.default_effort,
            own.time_limit_minutes,
            fixes,
        )

    def _selected(self) -> tuple[str, ...]:
        """Projects are read afresh each time, so a change on the page applies to the next."""
        self.activity.selected(self.projects)
        return self.projects

    def mine(self, fetch: Callable[[], dict[str, Any]], once: bool = False) -> list[Outcome]:
        """Works on each ticked project's rounds as they open, up to `parallel` projects at once.
        Each project has rounds of its own, on its own clock, so one project's round can start
        while another's is still running. `fetch` returns the server's /api/rounds/current. With
        `once`, returns when every ticked project has had a round."""
        outcomes: list[Outcome] = []
        running: dict[str, Future[Outcome]] = {}
        rounds: dict[str, RoundInfo] = {}
        polled = -math.inf
        try:
            while True:
                self._wake.clear()
                for ended in [p for p, f in running.items() if f.done()]:
                    self._done(outcomes, running.pop(ended).result())
                if self.clock() - polled >= self.poll_seconds:
                    rounds, polled = self._poll(fetch, rounds), self.clock()
                self._fill_slots(rounds, running, outcomes)
                if once and not running and all(p in self._ended for p in self._selected()):
                    return outcomes
                self._show_waiting(running, rounds)
                self._wake.wait(timeout=max(0.05, self.poll_seconds - (self.clock() - polled)))
        except BaseException:
            stop_running()
            raise

    def _poll(
        self, fetch: Callable[[], dict[str, Any]], previous: dict[str, RoundInfo]
    ) -> dict[str, RoundInfo]:
        """The open rounds; the last ones known while the server cannot be reached."""
        try:
            data = fetch()
        except SimError as error:
            self._say_once(f"The server cannot be reached; trying again shortly ({error})")
            return previous
        self._said = ""
        self._waiting = {
            p: str(row.get("waiting") or "") for p, row in (data.get("projects") or {}).items()
        }
        return open_rounds(data, self.clock())

    def _say_once(self, text: str) -> None:
        if text != self._said:
            self._said = text
            self.say(text)

    def _show_waiting(
        self, running: dict[str, "Future[Outcome]"], rounds: dict[str, RoundInfo]
    ) -> None:
        if running:
            return
        waiting = [p for p in self._selected() if p not in rounds]
        text = "Waiting for the next round of a ticked project" if waiting else "Waiting"
        if self.activity.view().step != text:
            self.activity.step(text)
        for project in waiting:
            if self._waiting.get(project):
                self.activity.waiting(project, self._waiting[project])

    def _done(self, outcomes: list[Outcome], outcome: Outcome, stage: str = "Done") -> None:
        """A project's round is over for the miner: its outcome, and its skip and requests end."""
        self.activity.finished(outcome.project, outcome.note, stage)
        outcomes.append(outcome)
        with self._lock:
            self._ended[outcome.project] = self._started.pop(outcome.project, 0)
        self.control.round_over(outcome.project)
        if self.on_outcome is not None:
            self.on_outcome(outcome)

    def _fill_slots(
        self,
        rounds: dict[str, RoundInfo],
        running: dict[str, "Future[Outcome]"],
        outcomes: list[Outcome],
    ) -> None:
        """Starts each ticked project whose round is open and not yet worked on, while slots are
        free and nothing holds it back. A project held back until its round closes ends there."""
        for project in self._selected():
            info = rounds.get(project)
            if project in running or info is None or self._ended.get(project) == info.number:
                continue
            self.activity.round_opened(project, info.number, info.closes_at, info.base)
            left = info.deadline - self.clock()
            paused = self.control.paused or self.control.project_paused(project)
            with self._lock:
                self._started[project] = info.number
            if self.control.is_skipped(project):
                self._done(
                    outcomes, Outcome(project, None, 0.0, "Skipped for this round"), "Skipped"
                )
            elif paused or len(running) >= self.parallel:
                if left < self.push_margin + self.checker.check_seconds + MIN_AGENT_SECONDS:
                    note = (
                        "Paused until the round closed" if paused else "The round closes too soon"
                    )
                    self._done(
                        outcomes, Outcome(project, None, 0.0, note), "Paused" if paused else "Done"
                    )
                else:
                    with self._lock:
                        self._started.pop(project, None)
            else:
                with self._lock:
                    taken = set(self._slots.values())
                    self._slots[project] = min(set(range(len(taken) + 1)) - taken)
                if left < self.reserve(project) + MIN_AGENT_SECONDS:
                    with self._lock:
                        del self._slots[project]
                    self._done(outcomes, Outcome(project, None, 0.0, "The round closes too soon"))
                    continue
                running[project] = self._start(info, project)

    def _start(self, info: RoundInfo, project: str) -> "Future[Outcome]":
        future: Future[Outcome] = Future()

        def work() -> None:
            outcome = self._guarded(info, project)
            with self._lock:
                self._slots.pop(project, None)
            future.set_result(outcome)
            self._wake.set()

        threading.Thread(target=work, name=f"agent-miner {project}", daemon=True).start()
        return future

    def _guarded(self, info: RoundInfo, project: str) -> Outcome:
        try:
            return self._project(info, project)
        except (HarnessError, GitError, SimError, ConfigError, CalledProcessError) as error:
            return Outcome(project, None, 0.0, f"Stopped: {error}")
        except Exception as error:
            # Every project runs on its own thread; one that fails must not stop the others.
            return Outcome(project, None, 0.0, f"Stopped: {type(error).__name__}: {error}")

    def _tree(self, project: str) -> tuple[WorkTree, str | None]:
        """The clone when the miner works on one project at a time, otherwise the project's own
        copy, and the branch to work on. A copy has none, as git checks a branch out in one place
        only."""
        with self._lock:
            ports = self.ports(self._slots.get(project, 0))
        if self.parallel > 1 and self.copies is not None:
            path = self.copies / project
            work_copy(self.repo, path)
            return WorkTree(path, ports), None
        return WorkTree(self.repo, ports), f"devsim/{project}"

    def _keep_records(self, project: str, number: int) -> None:
        """Keeps the records of the project's last rounds; earlier versions kept them per round."""
        if self.records is None or not self.records.is_dir():
            return
        for old in (p for p in self.records.iterdir() if p.name.isdigit()):
            shutil.rmtree(old, ignore_errors=True)
        folder = self.records / project
        if not folder.is_dir():
            return
        others = sorted(
            (p for p in folder.iterdir() if p.name.isdigit() and p.name != str(number)),
            key=lambda p: int(p.name),
        )
        for old in others[: max(0, len(others) - KEEP_ROUNDS + 1)]:
            shutil.rmtree(old, ignore_errors=True)

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        self._keep_records(project, info.number)
        label = f"round {info.number}"
        pushed = Pushed.read(self.repo, info, project)
        start = pushed.commit if pushed and has_commit(self.repo, pushed.commit) else None
        tree, branch = self._tree(project)
        if start_round(tree.path, info.base, branch, label, start):
            self.say(f"{project}: Earlier uncommitted changes were stashed; see git stash list")
        if pushed:
            self.say(
                f"{project}: Continuing from the value {pushed.value:.2f} pushed earlier this round"
            )
        state = {"round": info.number, "project": project, "base": info.base, "ports": tree.ports}
        (tree.path / WORK_DIR).mkdir(exist_ok=True)
        (tree.path / ROUND_FILE).write_text(json.dumps(state), encoding="utf-8")
        self.step(f"Round {info.number}: preparing base {info.base[:9]}", project)
        with self._lock:
            self._bases[project] = info.base
            bases = set(self._bases.values())
        self.checker.prune(bases)
        self.checker.sync(tree.path, (project,))
        results = self.checker.results(project, info.base, tree.ports)
        prepared = prepared_at(tree.path, project, results)
        with ThreadPoolExecutor(max_workers=1) as pool:
            base = pool.submit(self.checker.base_tree, info.base, project, results)
            return Attempt(self, info, prepared, base, tree, pushed).run()


STOPPED = "Stopped from the miner's page"


class Attempt:
    """One project in one round: its tasks one after another, until they run out, time runs out
    or the page stops the project. Each task gets the agent, the check, and up to its number of
    fix runs with the check's findings; a passing check that adds value is pushed at once."""

    def __init__(
        self,
        miner: Miner,
        info: RoundInfo,
        prepared: Prepared,
        base: "Future[Path]",
        tree: WorkTree,
        pushed: Pushed | None = None,
    ) -> None:
        self.m, self.info, self.prepared, self.base = miner, info, prepared, base
        self.tree, self.repo = tree, tree.path
        self.project = prepared.project.id
        self.tool_dir = prepared.project.tool_dir
        self.ref = f"refs/heads/miners/{miner.name}/{self.project}"
        self.best = pushed.value if pushed else 0.0
        self.pushed: str | None = pushed.commit if pushed else None
        self.pushed_key: str | None = None
        self.pushed_report: CheckReport | None = None
        self.last: tuple[str, CheckReport] | None = None
        self.undone: list[str] = []
        self.started = miner.clock()
        self.tried: list[str] = []
        """Picked tasks already worked on this round, done or not, so none is started twice."""
        self.chooser: tuple[tuple[str | None, str | None], Agent] | None = None
        """The agent that chooses its own tasks, kept across them, with its model and effort."""
        self.choosing_over = False
        self.number = 0
        self.prompts = 0

    def say(self, text: str) -> None:
        self.m.say(f"{self.project}: {text}")

    def settings(self) -> ProjectSettings:
        return self.m.project_settings(self.project)

    def remaining(self) -> float:
        return self.info.deadline - self.m.clock()

    def budget_end(self) -> float:
        limit = self.settings().time_limit_minutes or self.m.time_budget
        return self.started + limit * 60 if limit else math.inf

    def agent_deadline(self) -> float:
        return min(self.info.deadline - self.m.reserve(self.project), self.budget_end())

    def _push(self, report: CheckReport, key: str) -> None:
        message = f"Round {self.info.number}: {self.project}, value {report.value:.2f}"
        try:
            made = commit(self.repo, self.tool_dir, message, self.m.name)
            push(self.repo, self.ref)
        except GitError as error:
            self.say(f"Push failed: {error}")
            return
        self.best, self.pushed, self.pushed_key = report.value, made or self.pushed, key
        self.pushed_report = report
        if self.pushed:
            Pushed(self.pushed, self.best).write(self.m.repo, self.info, self.project)
            score = report.data.get("score") or {}
            done = tuple(i["id"] for i in [*score.get("features", []), *score.get("bugs", [])])
            self.m.activity.pushed(self.project, self.pushed, self.best, done)
        self.say(f"Pushed value {report.value:.2f} to {self.ref}")

    def patch(self) -> tuple[str, str]:
        patch = working_tree_patch(self.repo, self.info.base)
        return patch, hashlib.sha256(patch.encode()).hexdigest()

    def resumed(self) -> CheckReport | None:
        """For a miner restarted in a round: the saved check of the work it pushed, if any."""
        if not self.pushed:
            return None
        patch, self.pushed_key = self.patch()
        report = self.m.checker.cached(self.prepared, patch)
        if report is None or report.status != "passed":
            return None
        self.last = (self.pushed_key, report)
        return report

    def _cancelling(self) -> bool:
        return self.m.control.pending(self.project) in ("cancel", "stop")

    def _waiting(self) -> None:
        self.m.step("Waiting for another project's check to finish", self.project)

    def check(self) -> CheckReport | None:
        """Checks the working tree exactly as it would be submitted, and pushes it if it is the
        best passing state so far and the task was not cancelled. None when nothing under the tool
        directory changed. Raises AbandonedError when a cancel comes while it waits for its turn."""
        self.undone += [p for p in undo_outside(self.repo, self.tool_dir) if p not in self.undone]
        patch, key = self.patch()
        if not patch.strip():
            return None
        if self.last is not None and self.last[0] == key:
            return self.last[1]
        report = self.m.checker.cached(self.prepared, patch)
        if report is not None:
            self.say("Using the agent's own check of this exact change")
        else:
            self.m.step("Running the check", self.project)
            report = self.m.checker.check(
                self.prepared, self.base.result(), patch, self.tree, self._waiting, self._cancelling
            )
        if report.status != "error":
            # An error is the check's own fault, such as a busy port, so a later call runs it again.
            self.last = (key, report)
        self.m.activity.checked(self.project, report.status, report.value, report.code)
        self.say(f"Check {report.status}: value {report.value:.2f} {report.code or ''}".rstrip())
        self._record("report.json", json.dumps(report.data, indent=1))
        if report.status == "passed" and report.value > self.best:
            if self._cancelling():
                self.say("Not pushed, as the task was cancelled")
            else:
                self._push(report, key)
        return report

    def run_checks(self) -> str:
        """The API agent's run_checks tool."""
        if self.remaining() < self.m.checker.check_seconds + CHECK_SLACK_SECONDS:
            return "Not enough time is left for a full check; finish now."
        try:
            report = self.check()
        except (HarnessError, GitError) as error:
            return f"The check could not run: {error}"
        except AbandonedError:
            return "The check was cancelled from the miner's page; finish now."
        if report is None:
            return f"There are no changes under {self.tool_dir}/ to check."
        undone = (
            f"\nUndone outside {self.tool_dir}/: {', '.join(self.undone)}" if self.undone else ""
        )
        return summary(report.data, short=True) + undone

    def met(self, report: CheckReport | None) -> frozenset[str]:
        """Ids whose acceptance test passes on the base, or with the checked change if given."""
        met = acceptance_ids(self.prepared.acceptance)
        if report is None:
            return met
        rows = [r for r in report.data["tests"] if r.get("spec_id")]
        failing = {r["spec_id"] for r in rows if r["candidate"] != "passed"}
        return met | {r["spec_id"] for r in rows if r["spec_id"] not in failing}

    def known(self, task: str) -> bool:
        spec = self.prepared.spec
        return spec.feature(task) is not None or any(b.id == task for b in spec.bugs)

    def complete(self, task: str) -> bool:
        """The task is done on the base, or by the work pushed in this round."""
        if self.pushed_report is not None:
            score = self.pushed_report.data.get("score") or {}
            done = {item["id"] for item in [*score.get("features", []), *score.get("bugs", [])]}
            if task in done:
                return True
        met = acceptance_ids(self.prepared.acceptance)
        feature = self.prepared.spec.feature(task)
        return feature.complete(met) if feature is not None else task in met

    def title(self, task: str | None) -> str:
        if task is None:
            return "The agent's choice"
        feature = self.prepared.spec.feature(task)
        if feature is not None:
            return feature.summary
        return next((b.summary for b in self.prepared.spec.bugs if b.id == task), task)

    def facts(self, report: CheckReport | None = None) -> PromptFacts:
        p = self.prepared
        return PromptFacts(
            project=p.project.id, tool_dir=self.tool_dir, spec=p.spec,
            met=self.met(report), acceptance_dir=p.acceptance_dir,
            round=self.info.number, base_commit=self.info.base,
            deadline=self.info.at(self.agent_deadline()), check=self.m.check_hint,
            scoring=p.scoring, devsim=p.devsim, files=self.m.files_hint,
            check_minutes=math.ceil(self.m.checker.check_seconds / 60),
            native=p.project.native,
        )  # fmt: skip

    def minutes_left(self) -> int:
        return max(0, int((self.agent_deadline() - self.m.clock()) // 60))

    def next_task(self) -> Task | None:
        """The first picked task not yet tried or complete; then, unless the project stops after
        its picks, the agent's own choice."""
        settings = self.settings()
        for task in settings.tasks:
            if task not in self.tried and self.known(task) and not self.complete(task):
                return self.m.task(self.project, task)
        if (settings.tasks and settings.after_tasks == "stop") or self.choosing_over:
            return None
        return self.m.task(self.project, None)

    def _wait_if_paused(self) -> bool:
        if not self.m.control.is_paused(self.project):
            return True
        self.m.step("Paused", self.project, stage="Paused")
        left = lambda: self.agent_deadline() - self.m.clock() - MIN_AGENT_SECONDS  # noqa: E731
        return self.m.control.wait_while_paused(self.project, left)

    def run(self) -> Outcome:
        self.pushed_report = self.resumed()
        note, first = "No time is left for the agent", True
        while True:
            if self.m.control.pending(self.project) == "stop" or not self._wait_if_paused():
                if self.m.control.take(self.project) == "stop":
                    note = STOPPED
                else:
                    note = "The round closed while the project was paused"
                break
            self.m.control.take(self.project)
            task = self.next_task()
            if task is None:
                # After the agent's own choice failed, its note says why the project ended.
                note = note if self.choosing_over else "No picked tasks are left"
                break
            minimum = MIN_AGENT_SECONDS if first else MIN_NEXT_SECONDS
            if self.agent_deadline() - self.m.clock() < minimum:
                break
            if not first:
                self.say(
                    "Going on to the next feature" if task.id is None else f"Starting {task.id}"
                )
            first = False
            end = self.work_on(task)
            note = end.note
            if end.stop:
                break
        if self.pushed and note != "The check passed":
            note += "; the last push stands"
        return Outcome(self.project, self.pushed, self.best, note)

    def _agent(self, task: Task) -> Agent:
        """A new agent for each picked task; one kept across the tasks the agent chooses, unless
        its model or effort changed."""
        job = AgentJob(
            self.project, self.tool_dir, self.tree, self.run_checks, task.model, task.effort
        )
        if task.id is not None:
            return self.m.make_agent(job)
        choices = (task.model, task.effort)
        if self.chooser is None or self.chooser[0] != choices:
            self.chooser = (choices, self.m.make_agent(job))
        return self.chooser[1]

    def work_on(self, task: Task) -> TaskEnd:
        self.number, self.prompts = self.number + 1, 0
        if task.id is not None:
            self.tried.append(task.id)
        record = TaskRecord(
            self.number, task.id or "", self.title(task.id), task.model or "default",
            task.effort or "default", datetime.now(UTC), outcome="Working",
        )  # fmt: skip
        self.m.activity.task_started(self.project, record)
        agent = self._agent(task)
        self.m.control.attach(self.project, agent)
        try:
            end = self._work(task, agent)
        finally:
            self.m.control.detach(self.project)
        if task.id is None and end.outcome == "Failed":
            self.choosing_over = True
        value = self.best if self.pushed else None
        self.m.activity.task_ended(self.project, self.number, end.outcome, end.note, value)
        self._record("diff.patch", self.patch()[0])
        return end

    def _first_prompt(self, task: Task) -> tuple[str, str | None]:
        done = self.pushed_report
        now = self.info.at(self.m.clock())
        if task.id is not None:
            pushed = done.data if done else None
            return task_prompt(self.facts(done), now, task.id, pushed), None
        follow_up = next_prompt(done.data, self.minutes_left()) if done else None
        return task_prompt(self.facts(done), now), follow_up

    def _ended_by_page(self, request: str | None) -> TaskEnd | None:
        if request == "cancel":
            discard(self.repo, self.tool_dir)
            return TaskEnd("Cancelled", "Cancelled from the miner's page")
        if request == "stop":
            discard(self.repo, self.tool_dir)
            return TaskEnd("Stopped", STOPPED, stop=True)
        return None

    def _out_of_time(self, task_end: float) -> TaskEnd | None:
        if self.agent_deadline() - self.m.clock() < MIN_AGENT_SECONDS:
            return TaskEnd("Out of time", "No time is left for the agent", stop=True)
        if min(self.agent_deadline(), task_end) - self.m.clock() < MIN_AGENT_SECONDS:
            return TaskEnd("Time limit", "The task's time limit was reached")
        return None

    def _run_agent(
        self, task: Task, agent: Agent, prompt: str, follow_up: str | None, deadline: float
    ) -> str | None:
        """Runs the agent, unless the page already asked the task to end, and returns what the
        page asked for, if anything."""
        if self.m.control.pending(self.project) is None:
            at = self.info.at(deadline)
            label = task.id or "Agent's choice"
            self.m.step(f"{label}: agent working until {at:%H:%M:%S} UTC", self.project)
            self._record_prompt(prompt, follow_up)
            self.say(f"Agent: {agent.work(prompt, follow_up, deadline).note}")
        return self.m.control.take(self.project)

    def _check_task(self) -> tuple[CheckReport | None, bool, str | None]:
        """The check of the agent's work: its report, whether it was pushed, and what the page
        asked for while it ran."""
        self.undone, best = [], self.best
        try:
            report = self.check()
        except AbandonedError:
            report = None
        return report, self.best > best, self.m.control.take(self.project)

    def _verdict(
        self, task: Task, pushed_now: bool, wrap_up: bool, task_end: float
    ) -> TaskEnd | None:
        """How the task ends after a check, or None when the agent gets another run."""
        if pushed_now and (task.id is None or self.complete(task.id)):
            return TaskEnd("Done", "The check passed")
        if wrap_up:
            note = "Wrapped up from the miner's page" + (", and pushed" if pushed_now else "")
            return TaskEnd("Wrapped up", note)
        if self.m.clock() >= task_end:
            return TaskEnd("Time limit", "The task's time limit was reached")
        if self.pushed_key is not None and self.patch()[1] == self.pushed_key:
            return TaskEnd("Failed", "The agent added nothing after its last push")
        return None

    @staticmethod
    def _shortfall(task: Task, report: CheckReport | None, pushed_now: bool) -> str:
        if pushed_now:
            return f"The check passed, but {task.id} is not complete yet"
        if report is None:
            return "The agent changed nothing"
        if report.status == "passed":
            return "The check passed, but the change added no value"
        return "The check did not pass"

    def _work(self, task: Task, agent: Agent) -> TaskEnd:
        """The agent, the check and the fix runs for one task."""
        prompt, follow_up = self._first_prompt(task)
        task_end = self.m.clock() + task.time_limit * 60 if task.time_limit else math.inf
        fixes = 0
        while True:
            if (end := self._out_of_time(task_end)) is not None:
                return end
            deadline = min(self.agent_deadline(), task_end)
            request = self._run_agent(task, agent, prompt, follow_up, deadline)
            if (end := self._ended_by_page(request)) is not None:
                return end
            if self.remaining() < self.m.checker.check_seconds + CHECK_SLACK_SECONDS:
                return TaskEnd("Out of time", "No time is left for a check", stop=True)
            report, pushed_now, late = self._check_task()
            wrap_up = "wrapup" in (request, late)
            end = self._ended_by_page(late) or self._verdict(task, pushed_now, wrap_up, task_end)
            if end is not None:
                return end
            fixes += 1
            if fixes > task.fix_rounds:
                return TaskEnd("Failed", self._shortfall(task, report, pushed_now))
            data = report.data if report else None
            follow_up = fix_prompt(data, self.undone, self.minutes_left(), self.best)

    def _folder(self) -> Path | None:
        if self.m.records is None:
            return None
        folder = self.m.records / self.project / str(self.info.number) / str(self.number)
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    def _record(self, name: str, text: str) -> None:
        folder = self._folder()
        if folder is not None:
            (folder / name).write_text(text, encoding="utf-8")

    def _record_prompt(self, prompt: str, follow_up: str | None) -> None:
        """What the agent got for one run: the prompt, with the follow-up after it."""
        self.prompts += 1
        self._record(
            f"prompt-{self.prompts}.md", f"{prompt}\n\n{follow_up}" if follow_up else prompt
        )
