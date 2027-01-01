"""Each project has rounds of its own, on its own clock. The miner starts work on each ticked
project when its round opens, and the work goes on through the project's later rounds while their
base stays the same: start from the base, prompt the agent, check, feed failures back, and push
each passing state that adds value into whichever round is open, at once. A state that passes while
no round is open, as while the last one is evaluated, goes out when the next one opens. When a
round opens on a newer base, as after a merge, the work moves onto it at the next check and is
checked there before anything more is pushed.

`mine(once=True)` keeps the work within each project's next round instead: the agent stops a check
and the push margin before it closes, and the last push stands.

A project's work is a series of tasks. Features and bugs picked on the miner's page come first,
one at a time and each with its own model, effort and limits; without picks, or after them if the
project says so, the agent chooses the next open feature itself after each push.

With more projects at work than `parallel` allows, the miner chooses again after each task: the
project whose next task earns the most goes on, by the task's worth times the project's emission
share, and equal ones take turns. A project that gave its place away later goes on from where it was.

With `parallel` above 1, that many projects are worked on at once, each in its own copy of the
clone with its own ports. Checks take turns; within one round, the project in a higher slot stops
its agent a check earlier, so its last check is done before the next project's.

The miner's page can pause the miner or a project, skip a project's round, and end the running
task: cancel throws its unpushed work away, wrap up checks it and pushes it if it adds value, and
stop ends the project's work until its next round."""

import hashlib
import json
import math
import shutil
import threading
import time
from collections.abc import Callable, Collection
from concurrent.futures import Future
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from subprocess import CalledProcessError
from typing import Any, Protocol

from openware_agent_miner.activity import Activity, TaskRecord
from openware_agent_miner.checking import Prepared, WorkTree, prepared_at
from openware_agent_miner.client import SimError
from openware_agent_miner.config import ConfigError, ProjectSettings, TaskSettings
from openware_agent_miner.control import Control
from openware_agent_miner.direct import WAITING, DirectSessions, Session, direct_ref
from openware_agent_miner.files import write_whole
from openware_agent_miner.loop import AgentRun
from openware_agent_miner.prompt import (
    PromptFacts,
    acceptance_ids,
    fix_prompt,
    next_prompt,
    task_prompt,
)
from openware_agent_miner.repo import (
    NETWORK_TRIES,
    WORK_DIR,
    GitError,
    changed_paths,
    clear_index,
    commit,
    discard,
    fetch,
    folder_tree,
    git,
    has_commit,
    has_patch,
    head,
    holds_work_on,
    is_final,
    move_work,
    push,
    start_round,
    undo_outside,
    work_copy,
)
from openware_agent_miner.tasks import next_worth, owner_files
from openware_harness.local.base import BaseResults
from openware_harness.local.changes import working_tree_patch
from openware_harness.local.check import CheckReport
from openware_harness.local.run import stop_running
from openware_harness.local.summary import summary
from openware_harness.locking import AbandonedError
from openware_shared.errors import HarnessError
from openware_shared.projects import load_project, load_projects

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
PUSH_RETRY_SECONDS = 120.0
"""The longest wait between tries of a push that a dropped connection kept back."""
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
    check_seconds: float = 0.0
    """How long the project's whole check takes, during which the agent's model is not called."""


class Checker(Protocol):
    def check_seconds(self, project: str) -> float: ...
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
Send = Callable[[Path, str, str, str, float], None]
"""Submits a project's commit, made on a base: the clone, the project, the base, the commit and the
score its check gave."""


@dataclass(frozen=True, slots=True)
class RoundInfo:
    """One project's open round."""

    number: int
    project: str
    base: str
    closes_at: datetime
    deadline: float
    """The clock reading at which the round closes, corrected for the server's clock."""
    direct: bool = False
    """Direct work, which has no round: nothing closes, and `closes_at` and `deadline` are the
    time of the poll that gave it, on both clocks."""

    @property
    def end(self) -> float:
        """The clock reading after which the round takes no push; never, for direct work."""
        return math.inf if self.direct else self.deadline

    @property
    def closes(self) -> datetime | None:
        return None if self.direct else self.closes_at

    @property
    def label(self) -> str:
        return "Direct work" if self.direct else f"Round {self.number}"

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
    resting: bool = False
    """The project gave its place to another one and goes on at its next turn."""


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
    """The best submission this clone pushed on a project's base, so later work, a restarted
    miner's included, only improves on it while the project's rounds keep that base."""

    commit: str
    value: float

    @staticmethod
    def read(repo: Path, base: str, project: str) -> "Pushed | None":
        try:
            data = json.loads((repo / PUSHED_FILE).read_text(encoding="utf-8"))
            entry = data["projects"][project]
            if entry["base"] != base:
                return None
            return Pushed(str(entry["commit"]), float(entry["value"]))
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def write(self, repo: Path, base: str, project: str) -> None:
        """Kept in the clone for each project, so projects worked on at once take turns."""
        path = repo / PUSHED_FILE
        with _PUSHED:
            try:
                found = json.loads(path.read_text(encoding="utf-8")).get("projects", {})
            except (OSError, ValueError, AttributeError):
                found = {}
            kept = {p: e for p, e in found.items() if isinstance(e, dict) and "base" in e}
            kept[project] = {"base": base, "commit": self.commit, "value": self.value}
            write_whole(path, json.dumps({"projects": kept}))


def _completed(report: CheckReport) -> tuple[str, ...]:
    """The features and bugs a checked change completes."""
    score = report.data.get("score") or {}
    return tuple(i["id"] for i in [*score.get("features", []), *score.get("bugs", [])])


def write_round_file(tree: "WorkTree", number: int, project: str, base: str) -> None:
    """The round, project, base and ports the tree's work is on, for `agent-miner check` and for
    the project's next run, which carries the work on from there."""
    state = {"round": number, "project": project, "base": base, "ports": tree.ports}
    write_whole(tree.path / ROUND_FILE, json.dumps(state))


def carry_onto(
    repo: Path, branch: str | None, tool_dir: str, old: str, new: str, pushed: str | None
) -> bool:
    """Moves the work under `tool_dir` from base `old` onto `new`, fetched already. When `new` has
    the pushed commit's work, as after that push merged, only the work since the push moves, also
    when the owner changed something else in the directory. False when it conflicts; the work then
    stays in git, in its commits and the stash."""
    sent = later = ""
    if pushed is not None and has_commit(repo, pushed):
        sent = git(repo, "diff", "--binary", old, pushed, "--", tool_dir)
        later = working_tree_patch(repo, pushed, (tool_dir,))
    label = f"moving onto {new[:9]}"
    merged = pushed is not None and folder_tree(repo, pushed, tool_dir) == folder_tree(
        repo, new, tool_dir
    )
    if sent.strip() and merged:
        return move_work(repo, new, branch, label, later, tool_dir)
    patch = working_tree_patch(repo, old, (tool_dir,))
    if move_work(repo, new, branch, label, patch, tool_dir):
        return True
    return (
        bool(sent.strip())
        and has_patch(repo, sent)
        and move_work(repo, new, branch, label, later, tool_dir)
    )


def _background(work: Callable[..., Path], *args: Any) -> "Future[Path]":
    """Runs `work` on its own thread, such as building a base while the agent starts."""
    future: Future[Path] = Future()

    def run() -> None:
        try:
            future.set_result(work(*args))
        except BaseException as error:
            future.set_exception(error)

    threading.Thread(target=run, name="agent-miner base", daemon=True).start()
    return future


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
    look_hint: str = ""
    """How the agent gets pictures of the tool it built; empty for an agent that cannot see them."""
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
    rejected: Callable[[str], tuple[str, ...]] = lambda project: ()
    """What the owner's check found in the miner's last winner for a project, when it was not
    merged for it. The agent is told before it takes a task."""
    send: Send | None = None
    """How a checked commit is submitted; None pushes it to the miner's ref on the sim."""
    branches: str = "devsim"
    """The clone's branch for a project's work is named this, a slash and the project."""
    _slots: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    _started: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    """The round each running project works on."""
    _ended: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    """The last round each project's work ended in, so it starts once per round."""
    _bases: dict[str, str] = field(default_factory=dict, init=False, repr=False)
    """Each project's latest base, which pruning keeps."""
    _waiting: dict[str, str] = field(default_factory=dict, init=False, repr=False)
    """Why the server cannot open a project's next round yet, by project."""
    _rounds: dict[str, RoundInfo] = field(default_factory=dict, init=False, repr=False)
    """Each project's open round as last polled."""
    _attempts: dict[str, "Attempt"] = field(default_factory=dict, init=False, repr=False)
    """The work going on in each running project, which hears of the project's later rounds."""
    _resting: dict[str, "Attempt"] = field(default_factory=dict, init=False, repr=False)
    """The work of each project that gave its place to another, until its next turn."""
    _turns: dict[str, int] = field(default_factory=dict, init=False, repr=False)
    """When each project last gave its place away; of equal projects the lowest goes first."""
    _worths: dict[str, float] = field(default_factory=dict, init=False, repr=False)
    """What each project's next task is worth, once its base's results are known."""
    _running: dict[str, "Future[Outcome]"] = field(default_factory=dict, init=False, repr=False)
    """Each project at work and its outcome to come, kept from one `mine` call to the next."""
    carry: bool = field(default=True, init=False)
    """Work goes on through a project's later rounds while their base stays the same; False in
    `mine(once=True)`, which works within each project's next round only."""
    _said: str = field(default="", init=False, repr=False)
    direct: DirectSessions = field(init=False, repr=False)
    """The projects worked on without rounds, whose every agent run is merged directly."""
    _lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _wake: threading.Event = field(default_factory=threading.Event, init=False, repr=False)
    _polled: threading.Condition = field(
        default_factory=threading.Condition, init=False, repr=False
    )

    def __post_init__(self) -> None:
        self.control.on_change = self.wake
        self.direct = DirectSessions(self.repo, self.say)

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
        """The time an agent leaves before the round closes, when its work ends with the round:
        the push margin, its own check, and the checks of running projects in lower slots, which
        come after its own."""
        with self._lock:
            slot = self._slots.get(project, 0)
            lower = [p for p, s in self._slots.items() if s < slot]
        checks = [self.checker.check_seconds(p) for p in (project, *lower)]
        return self.push_margin + sum(checks)

    def open_round(self, project: str) -> RoundInfo | None:
        """The project's round that is open now, as last polled."""
        with self._lock:
            info = self._rounds.get(project)
        return info if info is not None and info.end > self.clock() else None

    def wait_for_round(self, project: str, seconds: float) -> RoundInfo | None:
        """The project's open round after the next poll, or after `seconds`."""
        with self._polled:
            self._polled.wait(timeout=seconds)
        return self.open_round(project)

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
        `once`, returns when every ticked project has had a round.

        A fault that ends the call leaves the projects at work, and the next call takes them up
        where they are, with the rounds last known, so no project is ever started a second time
        beside itself and none loses its open round while the server cannot be reached."""
        outcomes: list[Outcome] = []
        running = self._running
        with self._lock:
            rounds = dict(self._rounds)
        polled = -math.inf
        self.carry = not once
        try:
            while True:
                self._wake.clear()
                for ended in [p for p, f in running.items() if f.done()]:
                    outcome = running.pop(ended).result()
                    if outcome.resting:
                        self._rested(outcome)
                    else:
                        self._done(outcomes, outcome)
                if self.clock() - polled >= self.poll_seconds:
                    rounds, polled = self._poll(fetch, rounds), self.clock()
                    with self._lock:
                        self._rounds = dict(rounds)
                    with self._polled:
                        self._polled.notify_all()
                self._fill_slots(rounds, running, outcomes)
                if once and not running and all(p in self._ended for p in self._selected()):
                    return outcomes
                self._show_waiting(running, rounds)
                self._wake.wait(timeout=max(0.05, self.poll_seconds - (self.clock() - polled)))
        except BaseException as error:
            # Only a stop, or a call that is not made again, ends what the projects run.
            if once or not isinstance(error, Exception):
                stop_running()
            raise

    def _poll(
        self, fetch: Callable[[], dict[str, Any]], previous: dict[str, RoundInfo]
    ) -> dict[str, RoundInfo]:
        """The open rounds; the last ones known while the server cannot be reached or its answer
        cannot be read."""
        try:
            data = fetch()
            waiting = {
                p: str(row.get("waiting") or "") for p, row in (data.get("projects") or {}).items()
            }
            rounds = open_rounds(data, self.clock())
            self._direct_rounds(rounds, waiting, data)
        except SimError as error:
            self._say_once(f"The server cannot be reached; trying again shortly ({error})")
            return previous
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            self._say_once(
                "The server's answer about the rounds cannot be read; trying again shortly "
                f"({type(error).__name__}: {error})"
            )
            return previous
        self._said = ""
        self._waiting = waiting
        return rounds

    def _direct_rounds(
        self, rounds: dict[str, RoundInfo], waiting: dict[str, str], data: dict[str, Any]
    ) -> None:
        """Puts each directly worked project's session in place of its round. A project whose
        session ended has neither, until staging changes for it."""
        wanted = [p for p in self.projects if self.project_settings(p).direct]
        running = set(self._running)
        sessions: dict[str, Session] | None = self.direct.sessions(data, wanted, running)
        if sessions is None:
            return
        now = datetime.fromisoformat(str(data.get("now") or datetime.now(UTC).isoformat()))
        # Work that runs keeps its kind until it ends, whatever the setting says by now.
        for project in dict.fromkeys((*wanted, *sessions)):
            session = sessions.get(project)
            if session is None and project in running:
                continue
            rounds.pop(project, None)
            if session is None:
                waiting[project] = WAITING
            else:
                rounds[project] = RoundInfo(
                    session.number, project, session.base, now, self.clock(), direct=True
                )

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

    def _open_to(self, project: str, rounds: dict[str, RoundInfo]) -> bool:
        """Whether the project has work it could start now."""
        info = rounds.get(project)
        held_back = (
            self.control.paused
            or self.control.project_paused(project)
            or self.control.is_skipped(project)
        )
        return info is not None and self._ended.get(project) != info.number and not held_back

    def shares(self) -> dict[str, float]:
        """Each ticked project's emission share. When none of them earns, all count the same."""
        known = load_projects(self.repo)
        found = {p: known[p].emission_share for p in self.projects if p in known}
        return found if any(found.values()) else dict.fromkeys(found, 1.0)

    def earns(self, project: str) -> float:
        """What the project's next task brings in: its worth times the project's share. Until its
        base's results are known, none of the project's tasks counts as done."""
        try:
            share = self.shares().get(project, 0.0)
            worth = self._worths.get(project)
            if worth is None:
                with self._lock:
                    info = self._rounds.get(project)
                spec, scoring = owner_files(self.repo, info.base if info else None, project)
                picked = next(iter(self.project_settings(project).tasks), None)
                worth = self._worths[project] = next_worth(spec, scoring, frozenset(), picked)
        except HarnessError:
            return 0.0
        return share * worth

    def another_waits(self, project: str, worth: float) -> bool:
        """Whether another project waits for the place this one holds, with a next task that earns
        at least as much as this one's, which is worth `worth`."""
        self._worths[project] = worth
        if not self.carry or len(self._running) < self.parallel:
            return False
        with self._lock:
            rounds = dict(self._rounds)
        waiting = (p for p in self.projects if p != project and p not in self._running)
        own = self.earns(project)
        return any(self._open_to(p, rounds) and self.earns(p) >= own for p in waiting)

    def _in_order(self, running: Collection[str]) -> list[str]:
        """The ticked projects, the one to start next first."""
        projects = list(self._selected())
        if self.carry and len(projects) > 1 and len(running) < self.parallel:
            projects.sort(key=lambda p: (-self.earns(p), self._turns.get(p, 0)))
        return projects

    def _rested(self, outcome: Outcome) -> None:
        self._turns[outcome.project] = max(self._turns.values(), default=0) + 1
        with self._lock:
            self._started.pop(outcome.project, None)
        self.activity.finished(outcome.project, outcome.note, "Waiting")

    def _done(self, outcomes: list[Outcome], outcome: Outcome, stage: str = "Done") -> None:
        """A project's round is over for the miner: its outcome, and its skip and requests end."""
        self.activity.finished(outcome.project, outcome.note, stage)
        outcomes.append(outcome)
        with self._lock:
            started = self._started.pop(outcome.project, 0)
            latest = self._rounds.get(outcome.project) if self.carry else None
            # Work that went on into later rounds ended in the latest; it starts again in the next.
            self._ended[outcome.project] = max(started, latest.number if latest else 0)
        self._worths.pop(outcome.project, None)
        self.direct.ended(outcome.project)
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
        free and nothing holds it back, and tells running work of its project's later rounds. When
        work ends with its round, a project held back until the round closes ends there."""
        for project in self._in_order(running):
            info = rounds.get(project)
            if project in running:
                if info is not None and self.carry:
                    self._later_round(project, info)
                continue
            if info is None or self._ended.get(project) == info.number:
                continue
            self.activity.round_opened(project, info.number, info.closes, info.base)
            left = info.end - self.clock()
            paused = self.control.paused or self.control.project_paused(project)
            with self._lock:
                self._started[project] = info.number
            if self.control.is_skipped(project):
                self._done(
                    outcomes, Outcome(project, None, 0.0, "Skipped for this round"), "Skipped"
                )
            elif paused or len(running) >= self.parallel:
                needed = self.push_margin + self.checker.check_seconds(project) + MIN_AGENT_SECONDS
                if not self.carry and left < needed:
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
                if not self.carry and left < self.reserve(project) + MIN_AGENT_SECONDS:
                    with self._lock:
                        del self._slots[project]
                    self._done(outcomes, Outcome(project, None, 0.0, "The round closes too soon"))
                    continue
                running[project] = self._start(info, project)

    def _later_round(self, project: str, info: RoundInfo) -> None:
        self.activity.round_seen(project, info.number, info.closes, info.base)
        with self._lock:
            attempt = self._attempts.get(project)
        if attempt is not None:
            attempt.round_seen(info)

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
        return WorkTree(self.repo, ports), f"{self.branches}/{project}"

    def _keep_records(self, project: str, number: int) -> None:
        """Keeps the records of the project's last rounds; earlier versions kept them per round."""
        if self.records is None or not self.records.is_dir():
            return
        for old in (p for p in self.records.iterdir() if p.name.isdigit()):
            shutil.rmtree(old, ignore_errors=True)
        folder = self.records / project
        if not folder.is_dir():
            return
        # Oldest first by time, as round numbers started again from 1 when each project got its own.
        others = sorted(
            (p for p in folder.iterdir() if p.name.isdigit() and p.name != str(number)),
            key=lambda p: p.stat().st_mtime,
        )
        for old in others[: max(0, len(others) - KEEP_ROUNDS + 1)]:
            shutil.rmtree(old, ignore_errors=True)

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        earlier = self._resting.pop(project, None)
        if earlier is not None and earlier.direct == info.direct:
            # Taken up on the base it was left on; the work itself moves onto a newer one.
            info = replace(info, base=earlier.prepared.commit)
        else:
            earlier = None
            self._keep_records(project, info.number)
        pushed = Pushed.read(self.repo, info.base, project)
        start = pushed.commit if pushed and has_commit(self.repo, pushed.commit) else None
        tree, branch = self._tree(project)
        if self.carry and self._resume(tree, branch, info, project):
            pass
        elif start_round(tree.path, info.base, branch, info.label.lower(), start):
            self.say(f"{project}: Earlier uncommitted changes were stashed; see git stash list")
        if pushed:
            self.say(
                f"{project}: Continuing from the value {pushed.value:.2f} pushed earlier on this base"
            )
        prepared, base = self.prepare(tree, project, info)
        if earlier is None:
            attempt = Attempt(self, info, prepared, base, tree, pushed, branch)
        else:
            attempt = earlier
            attempt.take_up(prepared, base, tree, branch)
        with self._lock:
            self._attempts[project] = attempt
        try:
            outcome = attempt.run()
            if outcome.resting:
                self._resting[project] = attempt
            return outcome
        finally:
            with self._lock:
                self._attempts.pop(project, None)

    def _resume(self, tree: WorkTree, branch: str | None, info: RoundInfo, project: str) -> bool:
        """Takes up the work the project's last run left in the tree: as it is when the round has
        its base, otherwise moved onto the round's base. False when the tree has none, so the round
        starts afresh."""
        try:
            state = json.loads((tree.path / ROUND_FILE).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        left = state if isinstance(state, dict) else {}
        earlier = left.get("base")
        if left.get("project") != project or not isinstance(earlier, str):
            return False
        if not has_commit(tree.path, earlier):
            return False
        pushed = Pushed.read(self.repo, earlier, project)
        last = pushed.commit if pushed else None
        tool_dir = load_project(tree.path, project).tool_dir
        if not holds_work_on(tree.path, earlier, tool_dir, branch, last):
            # Something else moved the tree, such as the container checking out staging.
            return False
        fetch(tree.path)
        if earlier == info.base:
            return True
        if carry_onto(tree.path, branch, tool_dir, earlier, info.base, last):
            self.say(f"{project}: The work left from base {earlier[:9]} moved onto {info.base[:9]}")
        else:
            self.say(
                f"{project}: The work left from base {earlier[:9]} does not apply on "
                f"{info.base[:9]}; it is kept in git stash, and the work starts afresh"
            )
        return True

    def prepare(
        self, tree: WorkTree, project: str, info: RoundInfo
    ) -> tuple[Prepared, "Future[Path]"]:
        """The round's base for the work in `tree`: its results, and its built tree, which builds
        while the agent starts."""
        write_round_file(tree, info.number, project, info.base)
        self.step(f"{info.label}: preparing base {info.base[:9]}", project)
        with self._lock:
            self._bases[project] = info.base
            bases = set(self._bases.values())
        self.checker.prune(bases)
        self.checker.sync(tree.path, (project,))
        results = self.checker.results(project, info.base, tree.ports)
        prepared = prepared_at(tree.path, project, results)
        return prepared, _background(self.checker.base_tree, info.base, project, results)


STOPPED = "Stopped from the miner's page"
PASSED = "The check passed"
UNSENT = "The check passed, but the push failed"


class Attempt:
    """One project's work from the round it starts in: its tasks one after another, until they run
    out, time runs out or the page stops the project. Each task gets the agent, the check, and up to
    its number of fix runs with the check's findings; a passing check that adds value is pushed at
    once. `info` is the latest round of the project the work is in, and `prepared.commit` the base
    it is on."""

    def __init__(
        self,
        miner: Miner,
        info: RoundInfo,
        prepared: Prepared,
        base: "Future[Path]",
        tree: WorkTree,
        pushed: Pushed | None = None,
        branch: str | None = None,
    ) -> None:
        self.m, self.info, self.prepared, self.base = miner, info, prepared, base
        self.tree, self.repo, self.branch = tree, tree.path, branch
        self.project = prepared.project.id
        self.tool_dir = prepared.project.tool_dir
        self.direct = info.direct
        """The work has no round: every agent run is pushed, and merged at once."""
        self.ref = (
            direct_ref(miner.name, self.project)
            if self.direct
            else f"refs/heads/miners/{miner.name}/{self.project}"
        )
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
        self.session = info.number
        """The round the work started in, which its task records are kept under."""
        self.held: tuple[str, CheckReport] | None = None
        """A passing commit not pushed yet: no round of the project was open when it passed, or
        its push failed. It goes out as soon as a round on its base takes it."""
        self.sent = pushed.value if pushed else 0.0
        """The value of the last commit pushed, which `best` passes while a commit is held."""
        self._refused = 0
        """The round the server refused the held commit in; it is tried again in the next."""
        self._drops = 0
        """How often a dropped connection kept the held commit from going out."""
        self._retry_at = -math.inf
        """When the held commit is tried again after a dropped connection."""
        self._told = 0
        """The round a failed push was last reported in, so each round reports it once."""
        self._pushing = threading.Lock()
        self._rested_at = 0.0

    def take_up(
        self, prepared: Prepared, base: "Future[Path]", tree: WorkTree, branch: str | None
    ) -> None:
        """Goes on after another project's turn, which does not count as this one's time."""
        if tree.path != self.repo:
            self.chooser = None
        self.prepared, self.base = prepared, base
        self.tree, self.repo, self.branch = tree, tree.path, branch
        self.started += self.m.clock() - self._rested_at

    def _gives_way(self) -> bool:
        """Whether another project gets the next turn: only once all of this one's work is in its
        last push, as the other may work in the same tree."""
        task = None if self.choosing_over or self.held is not None else self.next_task()
        if task is None or changed_paths(self.repo):
            return False
        met, p = self.met(self.pushed_report), self.prepared
        if not self.m.another_waits(self.project, next_worth(p.spec, p.scoring, met, task.id)):
            return False
        return head(self.repo) == (self.pushed or self.prepared.commit)

    def say(self, text: str) -> None:
        self.m.say(f"{self.project}: {text}")

    def settings(self) -> ProjectSettings:
        return self.m.project_settings(self.project)

    def remaining(self) -> float:
        """Time until the round closes when the work ends with it; unlimited when it carries on."""
        return math.inf if self.m.carry else self.info.end - self.m.clock()

    def budget_end(self) -> float:
        limit = self.settings().time_limit_minutes or self.m.time_budget
        return self.started + limit * 60 if limit else math.inf

    def agent_deadline(self) -> float:
        """The time limits only, when the work carries on into later rounds; otherwise a check and
        the push margin before the round closes as well."""
        if self.m.carry:
            return self.budget_end()
        return min(self.info.end - self.m.reserve(self.project), self.budget_end())

    def _submit(self, report: CheckReport, key: str) -> bool:
        """Commits the checked state at once, so the agent's later edits are not part of it, and
        pushes it into the project's open round; with none open, it is held for the next. False
        when the open round's base is newer than the check's, so the work moves and is checked
        again."""
        info = self.m.open_round(self.project) if self.m.carry else self.info
        if info is not None and info.base != self.prepared.commit:
            return False
        message = f"{self.info.label}: {self.project}, value {report.value:.2f}"
        try:
            made = commit(self.repo, self.tool_dir, message, self.m.name)
            sha = made or head(self.repo)
        except GitError as error:
            self.say(f"Commit failed: {error}")
            return True
        with self._pushing:
            self.best, self.pushed_key, self.pushed_report = report.value, key, report
            self.held = (sha, report)
            self._drops, self._retry_at = 0, -math.inf
            if info is None:
                self.say(
                    f"Check passed with value {report.value:.2f}; it is pushed when the next round "
                    f"of {self.project} opens"
                )
            else:
                self._send(info)
        return True

    def _send(self, info: RoundInfo, tries: int = NETWORK_TRIES) -> None:
        """Pushes the held commit into `info`'s round. Called with _pushing held. A commit the
        server refuses stays held for the project's next round; one a dropped connection kept
        back is tried again in the same round, after a wait that doubles up to PUSH_RETRY_SECONDS."""
        assert self.held is not None
        sha, report = self.held
        try:
            # Direct work that was pushed as the agent left it is on its way already.
            if self.m.send is not None:
                self.m.step(f"Submitting value {report.value:.2f}", self.project)
                claim = float(report.data.get("claim") or 0.0)
                self.m.send(self.repo, self.project, self.prepared.commit, sha, claim)
            elif not (self.direct and sha == self.pushed):
                push(self.repo, self.ref, sha, tries=tries)
        except (GitError, SimError, ConfigError) as error:
            if isinstance(error, GitError) and is_final(error):
                self._refused = info.number
                self.say(f"Push failed: {error}")
            else:
                wait = self.m.poll_seconds * 2 ** min(self._drops, 10)
                self._retry_at = self.m.clock() + min(PUSH_RETRY_SECONDS, wait)
                self._drops += 1
                if self._told != info.number:
                    self.say(
                        f"Push failed: {error}; trying again while round {info.number} is open"
                    )
            self._told = info.number
            return
        self.held, self.pushed, self.sent, self.info = None, sha, report.value, info
        self._drops = 0
        Pushed(sha, report.value).write(self.m.repo, self.prepared.commit, self.project)
        if self.m.carry:
            self.m.activity.round_seen(self.project, info.number, info.closes, info.base)
        self.m.activity.pushed(self.project, sha, report.value, _completed(report))
        if self.direct:
            self.m.direct.pushed(self.project, sha)
            self.say(f"Pushed value {report.value:.2f} to {self.ref} for a direct merge")
        else:
            where = "" if self.m.send is not None else f" to {self.ref}"
            self.say(f"Pushed value {report.value:.2f}{where} in round {info.number}")

    def _push_run(self) -> None:
        """Direct work goes to staging after every agent run, whatever its check will say. Work
        on a base that staging left behind is not pushed: the check moves it first."""
        info = self.m.open_round(self.project) if self.m.carry else self.info
        if info is None or info.base != self.prepared.commit:
            return
        with self._pushing:
            try:
                clear_index(self.repo)
                made = commit(
                    self.repo, self.tool_dir, f"{info.label}: {self.project}", self.m.name
                )
                sha = made or head(self.repo)
                if sha in (self.pushed, self.prepared.commit):
                    return
                push(self.repo, self.ref, sha)
            except GitError as error:
                self.say(f"The agent's work was not pushed: {error}")
                return
            self.pushed = sha
            Pushed(sha, self.sent).write(self.m.repo, self.prepared.commit, self.project)
        self.m.direct.pushed(self.project, sha)
        done = _completed(self.pushed_report) if self.pushed_report else ()
        self.m.activity.pushed(self.project, sha, self.sent, done)
        self.say(f"Pushed {sha[:9]} to {self.ref} for a direct merge")

    def round_seen(self, info: RoundInfo) -> None:
        """A round of the project, as the miner polls it, while the work goes on. A held commit
        goes out as soon as a round opens on its base; on a newer base, the work moves first."""
        with self._pushing:
            if info.base != self.prepared.commit:
                return
            self.info = info
            if self._due(info):
                # One try only: this runs where the miner polls, which a stalled push holds up.
                self._send(info, tries=1)

    def _due(self, info: RoundInfo) -> bool:
        """Whether the held commit can go into `info`'s round now."""
        now = self.m.clock()
        waited = self._refused != info.number and now >= self._retry_at
        return self.held is not None and waited and info.end > now

    def _push_failed(self) -> bool:
        """Whether a passing commit is held because its push failed, not for want of a round."""
        return self.held is not None and (self._drops > 0 or self._refused == self.info.number)

    def _push_held(self, wait: bool = False) -> None:
        """For work that ends with its round, which hears of no later one: tries a commit that a
        dropped connection kept back again. With `wait`, goes on until it is in, the server
        refuses it, the round closes or the page stops the project."""
        while True:
            with self._pushing:
                if self._due(self.info):
                    self._send(self.info)
                over = self._refused == self.info.number or self.info.end <= self.m.clock()
                left = self.held is not None and not over
            if not (wait and left) or self.m.control.pending(self.project) == "stop":
                return
            self.m.step(f"Passed with value {self.best:.2f}; trying its push again", self.project)
            self.m.wait_for_round(self.project, self.m.poll_seconds)

    def follow_base(self) -> None:
        """Moves the work onto the base of the project's open round when that is newer, as after a
        merge, and prepares it there; nothing on the old base counts on the new one, so the next
        check decides what is pushed."""
        info = self.m.open_round(self.project) if self.m.carry else None
        if info is None or info.base == self.prepared.commit:
            return
        old = self.prepared.commit
        self.m.step(f"{info.label}: moving the work onto base {info.base[:9]}", self.project)
        fetch(self.repo)
        if carry_onto(self.repo, self.branch, self.tool_dir, old, info.base, self.pushed):
            self.say(f"Moved the work from base {old[:9]} onto {info.base[:9]}")
        else:
            self.say(
                f"The work on base {old[:9]} does not apply on {info.base[:9]}; it is kept in git "
                "stash, and the work starts afresh"
            )
        prepared, base = self.m.prepare(self.tree, self.project, info)
        with self._pushing:
            self.info, self.prepared, self.base = info, prepared, base
            self.best, self.pushed, self.pushed_key, self.pushed_report = 0.0, None, None, None
            self.held, self.last, self.sent = None, None, 0.0
        self.m.activity.round_seen(self.project, info.number, info.closes, info.base)

    def _settle(self) -> None:
        """When the work ends with a passing commit still held, waits for a round of the project
        that takes it and gets it in: pushed when the round has its base, checked again on a newer
        one."""
        while self.held is not None and self.m.control.pending(self.project) != "stop":
            if self.direct and self._refused == self.info.number:
                # The sim refused the push itself, as when the owner stopped the miner's direct
                # merges; no later round takes it.
                break
            how = (
                "trying its push again" if self._drops else "waiting for the next round to push it"
            )
            self.m.step(f"Passed with value {self.best:.2f}; {how}", self.project)
            info = self.m.wait_for_round(self.project, self.m.poll_seconds)
            if info is None:
                continue
            if info.base == self.prepared.commit:
                self.round_seen(info)
            else:
                self.check()

    def patch(self) -> tuple[str, str]:
        patch = working_tree_patch(self.repo, self.prepared.commit)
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

    def check(self, follow: bool = True) -> CheckReport | None:
        """Checks the working tree exactly as it would be submitted, and pushes it if it is the
        best passing state so far and the task was not cancelled. None when nothing under the tool
        directory changed. Raises AbandonedError when a cancel comes while it waits for its turn.

        With `follow`, the work first moves onto a newer base of the project's open round, and is
        checked again there when the base moves during the check. The agent's own check runs
        without it, as the agent is working in the tree."""
        while True:
            if follow:
                self.follow_base()
            checked = self._check_tree()
            if checked is None:
                return None
            report, key = checked
            if report.status != "passed" or report.value <= self.best:
                return report
            if self._cancelling():
                self.say("Not pushed, as the task was cancelled")
                return report
            if self._submit(report, key) or not follow:
                return report

    def _check_tree(self) -> tuple[CheckReport, str] | None:
        """The check of the working tree and the key of its patch; None when nothing changed."""
        clear_index(self.repo)
        self.undone += [p for p in undo_outside(self.repo, self.tool_dir) if p not in self.undone]
        patch, key = self.patch()
        if not patch.strip():
            return None
        if self.last is not None and self.last[0] == key:
            return self.last[1], key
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
        return report, key

    def run_checks(self) -> str:
        """The API agent's run_checks tool."""
        if self.remaining() < self.m.checker.check_seconds(self.project) + CHECK_SLACK_SECONDS:
            return "Not enough time is left for a full check; finish now."
        try:
            report = self.check(follow=False)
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
        """Ids whose validation test passes on the base, or with the checked change if given."""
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
        p, deadline = self.prepared, self.agent_deadline()
        return PromptFacts(
            project=p.project.id, tool_dir=self.tool_dir, spec=p.spec,
            met=self.met(report), validation=p.validation, test_files=p.test_files,
            round=self.info.number, base_commit=self.prepared.commit,
            deadline=None if math.isinf(deadline) else self.info.at(deadline),
            check=self.m.check_hint,
            scoring=p.scoring, devsim=p.devsim, files=self.m.files_hint, look=self.m.look_hint,
            check_minutes=math.ceil(self.m.checker.check_seconds(self.project) / 60),
            native=p.project.native, closes_at=self.info.closes if self.m.carry else None,
            direct=self.direct,
        )  # fmt: skip

    def minutes_left(self) -> int | None:
        """The agent's minutes left; None when its time is not limited."""
        deadline = self.agent_deadline()
        if math.isinf(deadline):
            return None
        return max(0, int((deadline - self.m.clock()) // 60))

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
            self.follow_base()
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
            if self._gives_way():
                self._rested_at = self.m.clock()
                note = "Waiting for its next turn"
                return Outcome(self.project, self.pushed, self.sent, note, resting=True)
        if self.m.carry and note != STOPPED:
            self._settle()
        elif note != STOPPED:
            self._push_held(wait=True)
        return Outcome(self.project, self.pushed, self.sent, self._closing(note))

    def _closing(self, note: str) -> str:
        """How the work ended, with what became of its pushes."""
        if not self._push_failed():
            note = PASSED if note == UNSENT else note
        elif note not in (PASSED, UNSENT):
            note += "; the push of the last passing state failed"
        else:
            note = UNSENT
        if self.pushed and note != PASSED:
            note += "; the last push stands"
        return note

    def _agent(self, task: Task) -> Agent:
        """A new agent for each picked task; one kept across the tasks the agent chooses, unless
        its model or effort changed."""
        job = AgentJob(
            self.project, self.tool_dir, self.tree, self.run_checks, task.model, task.effort,
            self.m.checker.check_seconds(self.project),
        )  # fmt: skip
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
        value = self.sent if self.pushed else None
        self.m.activity.task_ended(self.project, self.number, end.outcome, end.note, value)
        self._record("diff.patch", self.patch()[0])
        return end

    def _first_prompt(self, task: Task) -> tuple[str, str | None]:
        done = self.pushed_report
        now = self.info.at(self.m.clock())
        facts = replace(self.facts(done), rejected=self.m.rejected(self.project))
        if task.id is not None:
            pushed = done.data if done else None
            return task_prompt(facts, now, task.id, pushed), None
        follow_up = next_prompt(done.data, self.minutes_left()) if done else None
        return task_prompt(facts, now), follow_up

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
            until = "" if math.isinf(deadline) else f" until {self.info.at(deadline):%H:%M:%S} UTC"
            label = task.id or "Agent's choice"
            self.m.step(f"{label}: agent working{until}", self.project)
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
        if not self.m.carry:
            self._push_held()
        return report, self.best > best, self.m.control.take(self.project)

    def _verdict(
        self, task: Task, pushed_now: bool, wrap_up: bool, task_end: float
    ) -> TaskEnd | None:
        """How the task ends after a check, or None when the agent gets another run."""
        if pushed_now and (task.id is None or self.complete(task.id)):
            return TaskEnd("Done", UNSENT if self._push_failed() else PASSED)
        if wrap_up:
            sent = pushed_now and not self._push_failed()
            note = "Wrapped up from the miner's page" + (", and pushed" if sent else "")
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
            if self.direct:
                self._push_run()
            if self.remaining() < self.m.checker.check_seconds(self.project) + CHECK_SLACK_SECONDS:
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
        folder = self.m.records / self.project / str(self.session) / str(self.number)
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
