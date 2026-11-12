"""What the miner's page asks of the running miner, apart from saved settings: pausing the miner or
a project, stopping the agent's task (cancel or wrap up) or a whole project, and skipping a
project's round. None of it is saved; a restarted miner starts unpaused."""

import threading
from collections.abc import Callable
from typing import Literal, Protocol

Request = Literal["cancel", "wrapup", "stop"]
REQUESTS: tuple[Request, ...] = ("cancel", "wrapup", "stop")
WAIT_SECONDS = 30.0
"""How long a paused wait sleeps before it looks at the clock again."""


class Stoppable(Protocol):
    def stop(self) -> None: ...


class Control:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._changed = threading.Condition(self._lock)
        self._paused = False
        self._paused_projects: set[str] = set()
        self._requests: dict[str, Request] = {}
        self._skipped: set[str] = set()
        self._agents: dict[str, Stoppable] = {}
        self.on_change: Callable[[], None] = lambda: None
        """Called after every change, so the miner's round looks again at once."""

    def _changed_now(self) -> None:
        self._changed.notify_all()

    @property
    def paused(self) -> bool:
        return self._paused

    def pause(self, project: str | None = None) -> None:
        self._set_paused(project, True)

    def resume(self, project: str | None = None) -> None:
        self._set_paused(project, False)

    def _set_paused(self, project: str | None, paused: bool) -> None:
        with self._lock:
            if project is None:
                self._paused = paused
            elif paused:
                self._paused_projects.add(project)
            else:
                self._paused_projects.discard(project)
            self._changed_now()
        self.on_change()

    def is_paused(self, project: str) -> bool:
        with self._lock:
            return self._paused or project in self._paused_projects

    def project_paused(self, project: str) -> bool:
        """Paused on its own, not with the whole miner."""
        with self._lock:
            return project in self._paused_projects

    def request(self, project: str, request: Request) -> None:
        """Asks the project's running task to end: `cancel` throws away its unpushed work,
        `wrapup` checks it and pushes it if it adds value, and `stop` ends the project for the
        round. A running agent is stopped at once."""
        with self._lock:
            if self._requests.get(project) != "stop":
                self._requests[project] = request
            agent = self._agents.get(project)
            self._changed_now()
        if agent is not None:
            agent.stop()
        self.on_change()

    def pending(self, project: str) -> Request | None:
        with self._lock:
            return self._requests.get(project)

    def take(self, project: str) -> Request | None:
        with self._lock:
            return self._requests.pop(project, None)

    def attach(self, project: str, agent: Stoppable) -> None:
        """The agent now working on the project, which a request stops."""
        with self._lock:
            self._agents[project] = agent

    def detach(self, project: str) -> None:
        with self._lock:
            self._agents.pop(project, None)

    def skip(self, project: str, skipped: bool = True) -> None:
        """Leaves a project that has not started out of this round, or puts it back."""
        with self._lock:
            if skipped:
                self._skipped.add(project)
            else:
                self._skipped.discard(project)
            self._changed_now()
        self.on_change()

    def is_skipped(self, project: str) -> bool:
        with self._lock:
            return project in self._skipped

    def round_over(self, project: str) -> None:
        """Skips and requests belong to one round of the project: a skip made between its rounds
        applies to its next. Pauses carry on."""
        with self._lock:
            self._skipped.discard(project)
            self._requests.pop(project, None)

    def wait_while_paused(self, project: str, seconds_left: Callable[[], float]) -> bool:
        """Waits while the project or the miner is paused. False when time ran out first, or a
        stop was asked for."""
        with self._lock:
            while self._paused or project in self._paused_projects:
                if self._requests.get(project) == "stop":
                    return False
                left = seconds_left()
                if left <= 0:
                    return False
                self._changed.wait(timeout=min(left, WAIT_SECONDS))
            return True
