"""What the miner's page reads and changes. Reads: the miner's state, each project's tasks, the
agent's output, and what each task left behind. Changes: settings, which go to the config file and
to the running miner at once, and actions such as pausing or cancelling, which only the running
miner sees."""

import json
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import asdict, replace
from datetime import datetime
from pathlib import Path
from typing import Any

from openware_agent_miner.activity import ProjectState
from openware_agent_miner.agents import choices_apply, is_claude
from openware_agent_miner.client import Server, SimError
from openware_agent_miner.config import (
    AFTER_TASKS,
    EFFORTS,
    Config,
    ConfigError,
    ProjectSettings,
    TaskSettings,
    check_overrides,
    load_config,
    save_config,
)
from openware_agent_miner.page import Choice, tail
from openware_agent_miner.tasks import owner_files, task_list
from openware_agent_miner.workflow import Miner
from openware_harness.local.base import BaseResults, load_base
from openware_harness.local.summary import summary
from openware_shared.devsim import load_devsim
from openware_shared.errors import HarnessError
from openware_shared.projects import load_projects

NATIVE_ON_WINDOWS = "Needs Linux or WSL 2, as desktop tools are checked in a Linux session"
CLAUDE_MODELS = (
    "fable", "opus", "sonnet", "haiku",
    "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5",
)  # fmt: skip
API_MODELS = ("claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5")
RESULTS_SECONDS = 30
SIM_TIMEOUT = 5
"""Seconds the page waits for the sim server, which the miner's own work gives far longer."""
RESULTS_PENDING = "Your results are being fetched."
TEXT_LIMIT = 200_000
LOG_LINES = 200
ACTIONS = ("cancel", "wrapup", "stop", "pause", "resume", "skip", "unskip")
SAID = {
    "cancel": "cancelling the task", "wrapup": "wrapping up the task",
    "stop": "stopping for this round", "pause": "paused", "resume": "resumed",
    "skip": "skipped for this round", "unskip": "back in this round",
}  # fmt: skip


def _clip(text: str) -> str:
    if len(text) <= TEXT_LIMIT:
        return text
    return f"{text[:TEXT_LIMIT]}\n[cut: {len(text) - TEXT_LIMIT} more characters]"


def _stamp(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


def _overrides(data: dict[str, Any]) -> dict[str, Any]:
    """The model, effort and limits sent by the page; an empty field means not set."""
    return {
        key: None if data.get(key) in ("", None) else data.get(key)
        for key in ("model", "effort", "time_limit_minutes", "max_fix_rounds")
    }


def _summary_of(path: Path) -> str:
    return summary(json.loads(path.read_text(encoding="utf-8"))) if path.is_file() else ""


class MinerControls:
    def __init__(
        self,
        config: Config,
        config_path: Path,
        miner: Miner,
        client: Server,
        platform: str = sys.platform,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.config, self.config_path, self.miner = config, config_path, miner
        self.repo, self.client, self.platform, self.clock = config.repo, client, platform, clock
        self._lock = threading.Lock()
        self._results_lock = threading.Lock()
        self._results: tuple[float, dict[str, Any] | str] | None = None
        self._refresh: threading.Thread | None = None
        self._bases: dict[tuple[str, str], frozenset[str]] = {}

    # Reading

    def choices(self) -> list[Choice] | str:
        """The sim's projects in product/devsim.yaml, in its order."""
        try:
            offered = load_devsim(self.repo).projects
            known = load_projects(self.repo)
        except HarnessError as error:
            return f"The projects could not be read from the clone: {error.message}"
        windows = self.platform == "win32"
        result = []
        for project in offered:
            native = project in known and known[project].native
            result.append(Choice(project, native, NATIVE_ON_WINDOWS if native and windows else ""))
        return result

    def _choice(self, project: str) -> Choice:
        choices = self.choices()
        if isinstance(choices, str):
            raise ValueError(choices)
        found = next((c for c in choices if c.id == project), None)
        if found is None:
            raise LookupError(f"The sim has no project named {project}")
        return found

    def results(self) -> dict[str, Any] | str:
        """The miner's pushes and submissions on the server, fetched at most every
        RESULTS_SECONDS. Only the first call waits for the server; later ones return what was
        fetched last while one fetch at a time brings the next, so a slow server holds up neither
        the page nor its controls."""
        with self._results_lock:
            last, busy = self._results, self._refresh is not None
            if last is not None:
                stale = self.clock() - last[0] >= RESULTS_SECONDS
                if stale and not busy:
                    fetch = threading.Thread(
                        target=self._fetch_results, name="miner-results", daemon=True
                    )
                    fetch.start()
                    # The fetch clears this when it ends, which it cannot do before the lock is free.
                    self._refresh = fetch
                return last[1]
            if busy:
                return RESULTS_PENDING
            self._refresh = threading.current_thread()
        return self._fetch_results()

    def _fetch_results(self) -> dict[str, Any] | str:
        found: dict[str, Any] | str = "Your results could not be fetched."
        try:
            found = self.client.me(timeout=SIM_TIMEOUT)
        except SimError as error:
            found = f"Your results could not be fetched: {error}"
        finally:
            with self._results_lock:
                self._results, self._refresh = (self.clock(), found), None
        return found

    def _agent(self) -> dict[str, Any]:
        agent = self.config.agent
        models, effort = choices_apply(self.config)
        suggestions: tuple[str, ...] = ()
        if agent.mode == "cli":
            claude = is_claude(agent.cli.command)
            kind = "Claude Code" if claude else f"The command {agent.cli.command[0]}"
            suggestions = CLAUDE_MODELS if claude else ()
        elif agent.api.provider == "anthropic":
            kind, suggestions = "Claude API", API_MODELS
        else:
            kind, suggestions = "OpenAI-compatible API", ()
        return {"kind": kind, "models": models, "effort": effort, "suggestions": suggestions}

    def _project(self, choice: Choice, state: ProjectState) -> dict[str, Any]:
        control, project = self.miner.control, choice.id
        stage = state.stage
        if stage == "Waiting" and project not in self.miner.projects:
            stage = "Not ticked"
        elif stage == "Waiting" and control.is_skipped(project):
            stage = "Skipped"
        elif stage == "Waiting" and control.is_paused(project):
            stage = "Paused"
        round_ = None
        if state.round:
            round_ = {
                "number": state.round,
                "closes_at": _stamp(state.closes_at),
                "direct": state.direct,
                "base": state.base,
            }
        return {
            "id": project, "native": choice.native, "blocked": choice.reason,
            "round": round_,
            "selected": project in self.miner.projects, "stage": stage, "step": state.step,
            "since": _stamp(state.since), "task": state.task, "task_title": state.task_title,
            "model": state.model, "effort": state.effort, "check": state.check,
            "check_value": state.check_value, "check_code": state.check_code,
            "pushed": state.pushed, "pushed_value": state.pushed_value, "note": state.note,
            "paused": control.project_paused(project), "skipped": control.is_skipped(project),
            "pending": control.pending(project),
            "settings": asdict(self.miner.project_settings(project)),
            "tasks": [
                asdict(r) | {"started": _stamp(r.started), "ended": _stamp(r.ended)}
                for r in state.tasks
            ],
        }  # fmt: skip

    def state(self) -> dict[str, Any]:
        """Everything the page shows that changes while the miner runs."""
        view = self.miner.activity.view()
        states = dict(view.projects)
        choices = self.choices()
        listed = choices if isinstance(choices, list) else []
        miner = self.miner
        return {
            "miner": {
                "paused": miner.control.paused, "parallel": miner.parallel,
                "max_parallel": max(1, len(listed)), "agent": self._agent(), "efforts": EFFORTS,
                "network": self.config.network,
                "defaults": {
                    "model": miner.default_model, "effort": miner.default_effort,
                    "time_limit_minutes": miner.time_budget,
                    "max_fix_rounds": miner.max_fix_rounds,
                },
            },
            "step": {"text": view.step, "since": _stamp(view.since)},
            "projects": [self._project(c, states.get(c.id, ProjectState())) for c in listed],
            "problem": choices if isinstance(choices, str) else "",
            "messages": [[_stamp(at), text] for at, text in view.messages[-200:]],
            "results": self.results(),
        }  # fmt: skip

    def _met(self, base: str | None, project: str) -> frozenset[str] | None:
        """The project's criteria and bugs passing on the base, from this miner's cache or the
        server; None while neither has the project's results, which are asked for again then."""
        if base is None:
            return None
        if (base, project) not in self._bases:
            ready = load_base(self.config.cache, base)
            results: BaseResults | None = ready.results if ready else None
            if results is None or project not in results.projects:
                try:
                    data = self.client.base_results(base, timeout=SIM_TIMEOUT)
                except SimError:
                    data = None
                results = BaseResults.from_dict(data) if data else None
            if results is None or project not in results.projects:
                return None
            outcomes = results.projects[project].acceptance(project)
            self._bases[base, project] = frozenset(
                title for title, outcome in outcomes.items() if outcome == "passed"
            )
        return self._bases[base, project]

    def tasks(self, project: str) -> dict[str, Any]:
        self._choice(project)
        state = dict(self.miner.activity.view().projects).get(project, ProjectState())
        base = state.base or None
        spec, scoring = owner_files(self.repo, base, project)
        met = self._met(base, project)
        found = task_list(spec, scoring, met, frozenset(state.completed))
        return {"base": base, "known": met is not None, "tasks": [asdict(t) for t in found]}

    def output(self, project: str) -> str:
        self._choice(project)
        return tail(self.config.agent_log(project))

    def record(self, project: str, number: int) -> dict[str, Any]:
        """What one task of the project's current round left behind: the prompts the agent got,
        the last check's summary and the diff since the base."""
        self._choice(project)
        state = dict(self.miner.activity.view().projects).get(project, ProjectState())
        if not state.session:
            raise LookupError(f"No round of {project} has started yet")
        folder = self.config.cache / "runs" / project / str(state.session) / str(number)
        if not folder.is_dir():
            raise LookupError(f"Nothing is kept for task {number} of {project}")
        prompts = sorted(folder.glob("prompt-*.md"), key=lambda p: int(p.stem.split("-")[1]))
        diff = folder / "diff.patch"
        return {
            "prompts": [_clip(p.read_text(encoding="utf-8")) for p in prompts],
            "report": _summary_of(folder / "report.json"),
            "diff": _clip(diff.read_text(encoding="utf-8")) if diff.is_file() else "",
        }

    def last_check(self, project: str) -> dict[str, Any]:
        """The project's latest check: its summary and the end of each step's log."""
        self._choice(project)
        work = self.config.cache / "work" / project
        logs = sorted((work / "logs").glob("*.log")) if (work / "logs").is_dir() else []
        return {
            "report": _summary_of(work / "report.json"),
            "logs": [{"name": log.stem, "tail": tail(log, LOG_LINES)} for log in logs],
        }

    # Changing

    def _save(self, change: Callable[[Config], Config]) -> Config:
        """Applies `change` to the config file as it is now, and saves it."""
        try:
            config = change(load_config(self.config_path))
        except ConfigError as error:
            raise ValueError(str(error)) from error
        save_config(config, self.config_path)
        self.config = config
        return config

    def set_miner(self, data: dict[str, Any]) -> None:
        """Pauses or resumes the miner, and changes how many projects it works on at once and its
        defaults for every project."""
        miner = self.miner
        with self._lock:
            if "parallel" in data:
                self._set_parallel(data["parallel"])
            if "defaults" in data:
                self._set_defaults(data["defaults"])
        if "paused" in data:
            if data["paused"]:
                miner.control.pause()
                miner.say("The miner is paused: nothing new starts until you resume it")
            else:
                miner.control.resume()
                miner.say("The miner is running again")
        miner.wake()

    def _set_parallel(self, parallel: object) -> None:
        most = len(self.choices()) or 1
        if not isinstance(parallel, int) or isinstance(parallel, bool) or not 1 <= parallel <= most:
            raise ValueError(f"Projects at once must be a whole number from 1 to {most}")
        self._save(lambda c: replace(c, parallel=parallel))
        self.miner.parallel = parallel
        self.miner.say(f"Working on up to {parallel} projects at once")

    def _set_defaults(self, data: object) -> None:
        defaults = TaskSettings(**_overrides(data if isinstance(data, dict) else {}))
        try:
            check_overrides("The miner's defaults", defaults)
        except ConfigError as error:
            raise ValueError(str(error)) from error
        if self.config.agent.mode == "api" and defaults.model is None:
            raise ValueError("The API needs a model")

        def change(config: Config) -> Config:
            agent = config.agent
            if agent.mode == "cli":
                agent = replace(agent, cli=replace(agent.cli, model=defaults.model))
                agent = replace(agent, cli=replace(agent.cli, effort=defaults.effort))
            else:
                api = replace(agent.api, model=defaults.model or "", effort=defaults.effort)
                agent = replace(agent, api=api)
            agent = replace(agent, time_budget_minutes=defaults.time_limit_minutes)
            fixes = defaults.max_fix_rounds
            fixes = config.max_fix_rounds if fixes is None else fixes
            return replace(config, agent=agent, max_fix_rounds=fixes)

        config = self._save(change)
        miner = self.miner
        miner.default_model, miner.default_effort = defaults.model, defaults.effort
        miner.time_budget, miner.max_fix_rounds = defaults.time_limit_minutes, config.max_fix_rounds
        miner.say("The miner's defaults are saved")

    def set_project(self, project: str, data: dict[str, Any]) -> None:
        """Ticks or unticks a project, or saves its settings: the tasks picked and their order,
        what happens after them, and the model, effort and limits for it and each task."""
        choice = self._choice(project)
        with self._lock:
            if "selected" in data:
                self._select(choice, bool(data["selected"]))
            if "settings" in data:
                self._settings(project, data["settings"])
        self.miner.wake()

    def _select(self, choice: Choice, selected: bool) -> None:
        if selected and choice.reason:
            raise ValueError(f"{choice.id}: {choice.reason}")
        choices = self.choices()
        assert isinstance(choices, list)
        current = (set(self.miner.projects) - {choice.id}) | ({choice.id} if selected else set())
        if not current:
            raise ValueError("Keep at least one project ticked")
        names = tuple(c.id for c in choices if c.id in current)
        self._save(lambda c: replace(c, projects=names))
        self.miner.projects = names
        self.miner.activity.selected(names)
        self.miner.say(f"Projects are now {', '.join(names)}")

    def _task_settings(self, given: object, known: set[str]) -> dict[str, TaskSettings]:
        if not isinstance(given, dict):
            raise ValueError("The task settings must be an object")
        per_task = {}
        for task, values in given.items():
            overrides = TaskSettings(**_overrides(values if isinstance(values, dict) else {}))
            if overrides != TaskSettings() and task in known:
                per_task[task] = overrides
        return per_task

    def _settings(self, project: str, data: object) -> None:
        if not isinstance(data, dict):
            raise ValueError("The settings must be an object")
        tasks = data.get("tasks") or []
        if not isinstance(tasks, list) or not all(isinstance(t, str) for t in tasks):
            raise ValueError("The picked tasks must be a list of ids")
        known = {t["id"] for t in self.tasks(project)["tasks"]}
        unknown = [t for t in tasks if t not in known]
        if unknown:
            raise ValueError(f"{project} has no task named {', '.join(unknown)}")
        after = data.get("after_tasks", "stop")
        if after not in AFTER_TASKS:
            raise ValueError("After the picked tasks, the project stops or lets the agent choose")
        direct = data.get("direct", False)
        if not isinstance(direct, bool):
            raise ValueError("Direct merges are on or off")
        settings = ProjectSettings(
            tasks=tuple(dict.fromkeys(tasks)), after_tasks=after, direct=direct,
            task_settings=self._task_settings(data.get("task_settings") or {}, known),
            **_overrides(data),
        )  # fmt: skip
        try:
            check_overrides(project, settings)
        except ConfigError as error:
            raise ValueError(str(error)) from error

        def change(config: Config) -> Config:
            kept = {k: v for k, v in config.project_settings.items() if k != project}
            if settings != ProjectSettings():
                kept[project] = settings
            return replace(config, project_settings=kept)

        config = self._save(change)
        self.miner.settings = dict(config.project_settings)
        self.miner.say(f"{project}: settings saved")

    def act(self, project: str, action: str) -> None:
        """Cancel, wrap up or stop the running task, pause or resume the project, or skip its
        round. Stopping a project that has not started skips it."""
        self._choice(project)
        if action not in ACTIONS:
            raise ValueError(f"Unknown action {action}")
        control = self.miner.control
        current = dict(self.miner.activity.view().projects).get(project, ProjectState())
        started = bool(current.step)
        # A task the agent chose itself has a title and no id.
        if action in ("cancel", "wrapup") and not (current.task or current.task_title):
            raise ValueError(f"No task of {project} is running")
        if action == "stop" and current.stage == "Done":
            raise ValueError(f"{project} is already done in its round")
        if action == "stop" and not started:
            action = "skip"
        elif action == "skip" and started and current.stage != "Done":
            raise ValueError(f"{project} has already started in its round; Stop project ends it")
        if action == "cancel":
            control.request(project, "cancel")
        elif action == "wrapup":
            control.request(project, "wrapup")
        elif action == "stop":
            control.request(project, "stop")
        elif action in ("pause", "resume"):
            (control.pause if action == "pause" else control.resume)(project)
        else:
            control.skip(project, action == "skip")
        self.miner.say(f"{project}: {SAID[action]}")
