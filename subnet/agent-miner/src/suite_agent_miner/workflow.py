"""One round: start from the base, prompt the agent, check, feed failures back, and push the best
passing state to the miner's ref as soon as it exists, so a submission is in place before the
round closes. After each push the agent goes on to the next feature while time is left; if that
work does not pass in time, the last push stands."""

import hashlib
import json
import math
import time
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from subprocess import CalledProcessError
from typing import Any, Protocol

from suite_agent_miner.checking import Prepared, prepared_at
from suite_agent_miner.client import SimError
from suite_agent_miner.config import ConfigError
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
    has_commit,
    push,
    start_round,
    undo_outside,
)
from suite_harness.local.base import BaseResults
from suite_harness.local.changes import working_tree_patch
from suite_harness.local.check import CheckReport
from suite_harness.local.summary import summary
from suite_shared.errors import HarnessError

MIN_AGENT_SECONDS = 60
MIN_NEXT_SECONDS = 5 * 60
"""Agent time a push must leave before the agent starts on the next feature."""
CHECK_SLACK_SECONDS = 30
ROUND_FILE = f"{WORK_DIR}/round.json"
PUSHED_FILE = f"{WORK_DIR}/pushed.json"


class Agent(Protocol):
    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun: ...


class Checker(Protocol):
    @property
    def check_seconds(self) -> float: ...
    def sync(self) -> None: ...
    def results(self, project: str, commit: str) -> BaseResults: ...
    def base_tree(self, commit: str, results: BaseResults) -> Path: ...
    def check(self, prepared: Prepared, base_tree: Path, patch: str) -> CheckReport: ...
    def cached(self, prepared: Prepared, patch: str) -> CheckReport | None: ...
    def prune(self, keep: str) -> None: ...


AgentFactory = Callable[[str, Callable[[], str]], Agent]
"""(tool directory, the run-checks callback) -> the agent for one project in one round."""


@dataclass(frozen=True, slots=True)
class RoundInfo:
    number: int
    base: str
    closes_at: datetime
    deadline: float
    """The clock reading at which the round closes, corrected for the server's clock."""

    @classmethod
    def parse(cls, data: dict[str, Any], clock: float) -> "RoundInfo | None":
        if data.get("status") != "open":
            return None
        closes = datetime.fromisoformat(data["closes_at"])
        left = (closes - datetime.fromisoformat(data["now"])).total_seconds()
        return cls(int(data["number"]), str(data["base_commit"]), closes, clock + left)

    def at(self, clock: float) -> datetime:
        return self.closes_at - timedelta(seconds=self.deadline - clock)


@dataclass(frozen=True, slots=True)
class Outcome:
    project: str
    pushed: str | None
    value: float
    note: str


@dataclass(frozen=True, slots=True)
class Pushed:
    """The best submission this clone pushed in a round, so a restarted miner only improves on it."""

    commit: str
    value: float

    @staticmethod
    def read(repo: Path, info: RoundInfo, project: str) -> "Pushed | None":
        try:
            data = json.loads((repo / PUSHED_FILE).read_text(encoding="utf-8"))
            if (data["round"], data["base"]) != (info.number, info.base):
                return None
            entry = data["projects"][project]
            return Pushed(str(entry["commit"]), float(entry["value"]))
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def write(self, repo: Path, info: RoundInfo, project: str) -> None:
        path = repo / PUSHED_FILE
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        if (data.get("round"), data.get("base")) != (info.number, info.base):
            data = {"round": info.number, "base": info.base, "projects": {}}
        data["projects"][project] = {"commit": self.commit, "value": self.value}
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")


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

    def run_round(self, data: dict[str, Any]) -> list[Outcome]:
        info = RoundInfo.parse(data, self.clock())
        if info is None:
            return []
        outcomes = []
        for project in self.projects:
            needed = self.push_margin + self.checker.check_seconds + MIN_AGENT_SECONDS
            if info.deadline - self.clock() < needed:
                outcomes.append(Outcome(project, None, 0.0, "The round closes too soon"))
                continue
            try:
                outcomes.append(self._project(info, project))
            except (HarnessError, GitError, SimError, ConfigError, CalledProcessError) as error:
                outcomes.append(Outcome(project, None, 0.0, f"Stopped: {error}"))
        return outcomes

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        label = f"round {info.number}"
        pushed = Pushed.read(self.repo, info, project)
        start = pushed.commit if pushed and has_commit(self.repo, pushed.commit) else None
        if start_round(self.repo, info.base, f"devsim/{project}", label, start):
            self.say("Earlier uncommitted changes were stashed; see git stash list")
        if pushed:
            self.say(f"Continuing from the value {pushed.value:.2f} pushed earlier this round")
        state = {"round": info.number, "project": project, "base": info.base}
        (self.repo / WORK_DIR).mkdir(exist_ok=True)
        (self.repo / ROUND_FILE).write_text(json.dumps(state), encoding="utf-8")
        self.say(f"Round {info.number}, {project}: preparing base {info.base[:9]}")
        self.checker.prune(info.base)
        self.checker.sync()
        results = self.checker.results(project, info.base)
        prepared = prepared_at(self.repo, project, results)
        with ThreadPoolExecutor(max_workers=1) as pool:
            tree = pool.submit(self.checker.base_tree, info.base, results)
            return Attempt(self, info, prepared, tree, pushed).run()


class Attempt:
    """One project in one round."""

    def __init__(
        self,
        miner: Miner,
        info: RoundInfo,
        prepared: Prepared,
        tree: "Future[Path]",
        pushed: Pushed | None = None,
    ) -> None:
        self.m, self.info, self.prepared, self.tree = miner, info, prepared, tree
        self.tool_dir = prepared.project.tool_dir
        self.ref = f"refs/heads/miners/{miner.name}/{prepared.project.id}"
        self.best = pushed.value if pushed else 0.0
        self.pushed: str | None = pushed.commit if pushed else None
        self.pushed_key: str | None = None
        self.last: tuple[str, CheckReport] | None = None
        self.undone: list[str] = []
        started = miner.clock()
        self.budget_end = started + miner.time_budget * 60 if miner.time_budget else math.inf

    def remaining(self) -> float:
        return self.info.deadline - self.m.clock()

    def agent_deadline(self) -> float:
        reserve = self.m.push_margin + self.m.checker.check_seconds
        return min(self.info.deadline - reserve, self.budget_end)

    def _push(self, report: CheckReport, key: str) -> None:
        project = self.prepared.project.id
        message = f"Round {self.info.number}: {project}, value {report.value:.2f}"
        try:
            made = commit(self.m.repo, self.tool_dir, message, self.m.name)
            push(self.m.repo, self.ref)
        except GitError as error:
            self.m.say(f"Push failed: {error}")
            return
        self.best, self.pushed, self.pushed_key = report.value, made or self.pushed, key
        if self.pushed:
            Pushed(self.pushed, self.best).write(self.m.repo, self.info, project)
        self.m.say(f"Pushed value {report.value:.2f} to {self.ref}")

    def patch(self) -> tuple[str, str]:
        patch = working_tree_patch(self.m.repo, self.info.base)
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

    def check(self) -> CheckReport | None:
        """Checks the working tree exactly as it would be submitted, and pushes it if it is the
        best passing state so far. None when nothing under the tool directory changed."""
        self.undone += [p for p in undo_outside(self.m.repo, self.tool_dir) if p not in self.undone]
        patch, key = self.patch()
        if not patch.strip():
            return None
        if self.last is not None and self.last[0] == key:
            return self.last[1]
        report = self.m.checker.cached(self.prepared, patch)
        if report is not None:
            self.m.say("Using the agent's own check of this exact change")
        else:
            self.m.say("Running the check")
            report = self.m.checker.check(self.prepared, self.tree.result(), patch)
        if report.status != "error":
            # An error is the check's own fault, such as a busy port, so a later call runs it again.
            self.last = (key, report)
        self.m.say(f"Check {report.status}: value {report.value:.2f} {report.code or ''}".rstrip())
        if report.status == "passed" and report.value > self.best:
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

    def run(self) -> Outcome:
        """Works until time runs out: each push is followed by the next feature, and each piece of
        work that does not pass gets up to `max_fix_rounds` more runs with the check's findings."""
        agent = self.m.make_agent(self.tool_dir, self.run_checks)
        done = self.resumed()
        task = task_prompt(self.facts(done), self.info.at(self.m.clock()))
        follow_up = next_prompt(done.data, self.minutes_left()) if done else None
        note, fixes = "No time is left for the agent", 0
        while True:
            deadline = self.agent_deadline()
            if deadline - self.m.clock() < MIN_AGENT_SECONDS:
                break
            best = self.best
            self.m.say(f"Agent working until {self.info.at(deadline):%H:%M:%S} UTC")
            self.m.say(f"Agent: {agent.work(task, follow_up, deadline).note}")
            if self.remaining() < self.m.checker.check_seconds + CHECK_SLACK_SECONDS:
                note = "No time is left for a check"
                break
            self.undone = []
            report = self.check()
            if report is not None and self.best > best:
                note, fixes = "The check passed", 0
                if self.agent_deadline() - self.m.clock() < MIN_NEXT_SECONDS:
                    break
                self.m.say("Going on to the next feature")
                task = task_prompt(self.facts(report), self.info.at(self.m.clock()))
                follow_up = next_prompt(report.data, self.minutes_left())
                continue
            if self.pushed_key is not None and self.patch()[1] == self.pushed_key:
                note = "The agent added nothing after its last push"
                break
            if report is None:
                note = "The agent changed nothing"
            elif report.status == "passed":
                note = "The check passed, but the change added no value"
            else:
                note = "The check did not pass"
            fixes += 1
            if fixes > self.m.max_fix_rounds:
                break
            data = report.data if report else None
            follow_up = fix_prompt(data, self.undone, self.minutes_left(), self.best)
        if self.pushed and note != "The check passed":
            note += "; the last push stands"
        return Outcome(self.prepared.project.id, self.pushed, self.best, note)
