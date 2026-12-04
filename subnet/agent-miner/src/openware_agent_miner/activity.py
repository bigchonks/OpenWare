"""What the miner is doing, for its page: the step it is on, and for each project its round, step,
task, latest check and push and the tasks it worked on, and its recent messages. Each project has
rounds of its own, and its work goes on through them while their base stays the same. The miner's
threads write and the page's threads read, so all hold the lock."""

import threading
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import UTC, datetime

MESSAGES = 300


@dataclass(frozen=True, slots=True)
class TaskRecord:
    """One task the miner worked on in the round."""

    number: int
    task: str
    """The spec feature or bug id; empty when the agent chose."""
    title: str
    model: str
    effort: str
    started: datetime
    ended: datetime | None = None
    outcome: str = ""
    """Working, Done, Cancelled, Wrapped up, Time limit, Failed or Stopped."""
    note: str = ""
    value: float | None = None
    """The value pushed when the task ended; None when nothing was pushed."""


@dataclass(frozen=True, slots=True)
class ProjectState:
    round: int = 0
    """The project's latest open round the miner saw; 0 before the first."""
    closes_at: datetime | None = None
    """When the round closes; None for work that is merged directly, which has no round."""
    direct: bool = False
    base: str = ""
    session: int = 0
    """The round the project's current work started in, which its task records are kept under. The
    work carries on through later rounds while their base stays the same."""
    stage: str = "Waiting"
    """Waiting, Working, Paused, Skipped or Done."""
    step: str = ""
    since: datetime | None = None
    task: str = ""
    task_title: str = ""
    model: str = ""
    effort: str = ""
    check: str = ""
    """The latest check's status, such as passed or failed; empty before the first."""
    check_value: float = 0.0
    check_code: str = ""
    pushed: str = ""
    """The commit pushed for the project in its latest round; empty when none."""
    pushed_value: float = 0.0
    completed: tuple[str, ...] = ()
    """The features and bugs the pushed work completes."""
    note: str = ""
    tasks: tuple[TaskRecord, ...] = ()


@dataclass(frozen=True, slots=True)
class View:
    step: str
    since: datetime
    projects: tuple[tuple[str, ProjectState], ...]
    messages: tuple[tuple[datetime, str], ...]


def _now() -> datetime:
    return datetime.now(UTC)


class Activity:
    def __init__(
        self, echo: Callable[[str], None] | None = None, clock: Callable[[], datetime] = _now
    ) -> None:
        self._lock = threading.Lock()
        self._echo, self._clock = echo, clock
        self._messages: deque[tuple[datetime, str]] = deque(maxlen=MESSAGES)
        self._step, self._since = "Starting", clock()
        self._projects: dict[str, ProjectState] = {}

    def say(self, text: str) -> None:
        with self._lock:
            self._messages.append((self._clock(), text))
        if self._echo is not None:
            self._echo(text)

    def step(self, text: str, project: str | None = None, stage: str = "Working") -> None:
        """What the miner, or one of the projects it works on, does now; shown at the top of its
        page."""
        with self._lock:
            if project is None:
                self._step, self._since = text, self._clock()
                return
            state = self._projects.get(project, ProjectState())
            self._projects[project] = replace(state, stage=stage, step=text, since=self._clock())

    def round_opened(
        self, project: str, number: int, closes_at: datetime | None, base: str
    ) -> None:
        """The project's round the miner starts work in next; a new round starts its state afresh.
        Without a closing time it is work that is merged directly."""
        with self._lock:
            state = self._projects.get(project, ProjectState())
            if (state.round, state.base) != (number, base):
                state = ProjectState(
                    round=number, closes_at=closes_at, direct=closes_at is None, base=base,
                    session=number,
                )  # fmt: skip
            self._projects[project] = state

    def round_seen(self, project: str, number: int, closes_at: datetime | None, base: str) -> None:
        """A later round of a project whose work goes on; nothing is pushed in it yet."""
        with self._lock:
            state = self._projects.get(project, ProjectState())
            if state.round != number:
                state = replace(state, pushed="", pushed_value=0.0, completed=())
            self._projects[project] = replace(
                state, round=number, closes_at=closes_at, direct=closes_at is None, base=base
            )

    def waiting(self, project: str, text: str) -> None:
        """Why the project waits, such as the server not opening its next round yet."""
        with self._lock:
            state = self._projects.get(project, ProjectState())
            if state.step != text:
                self._projects[project] = replace(state, step=text, since=self._clock())

    def selected(self, projects: tuple[str, ...]) -> None:
        """Lists the selected projects in the page's table; drops ones not started and no longer
        selected."""
        with self._lock:
            kept = {
                p: s for p, s in self._projects.items() if p in projects or s.stage != "Waiting"
            }
            self._projects = kept | {p: ProjectState() for p in projects if p not in kept}

    def task_started(self, project: str, record: TaskRecord) -> None:
        with self._lock:
            state = self._projects.get(project, ProjectState())
            self._projects[project] = replace(
                state, task=record.task, task_title=record.title, model=record.model,
                effort=record.effort, tasks=(*state.tasks, record),
            )  # fmt: skip

    def task_ended(
        self, project: str, number: int, outcome: str, note: str, value: float | None
    ) -> None:
        with self._lock:
            state = self._projects.get(project, ProjectState())
            ended = tuple(
                replace(r, ended=self._clock(), outcome=outcome, note=note, value=value)
                if r.number == number
                else r
                for r in state.tasks
            )
            self._projects[project] = replace(state, task="", task_title="", tasks=ended)

    def checked(self, project: str, status: str, value: float, code: str | None) -> None:
        self._update(project, check=status, check_value=value, check_code=code or "")

    def pushed(
        self, project: str, commit: str, value: float, completed: tuple[str, ...] = ()
    ) -> None:
        with self._lock:
            state = self._projects.get(project, ProjectState())
            self._projects[project] = replace(
                state, pushed=commit, pushed_value=value, completed=completed
            )

    def finished(self, project: str, note: str, stage: str = "Done") -> None:
        """The project's round is over for the miner; it waits for its next round."""
        self._update(project, stage=stage, note=note, step="", task="", task_title="")

    def _update(self, project: str, **changes: str | float) -> None:
        with self._lock:
            state = self._projects.get(project, ProjectState())
            self._projects[project] = replace(state, **changes)  # type: ignore[arg-type]

    def view(self) -> View:
        with self._lock:
            return View(
                self._step, self._since, tuple(self._projects.items()), tuple(self._messages)
            )
