"""Direct work: a project the miner works on without rounds. Every agent run is pushed to the
miner's direct ref, which the sim merges into staging at once when the owner allows the miner
that.

A session is one stretch of such work on one base, the staging head it started on. The miner's
own pushes move staging, and the work stays on its base through them. It moves onto the staging
head only when something else changed the project there, such as an owner update. When a session
ends, the next starts once staging has changed for the project.
"""

import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from openware_agent_miner.repo import GitError, fetch, git, has_commit
from openware_harness.local.base import affected
from openware_shared.projects import load_projects

REFS_COMPARED = 20
"""How many of a session's latest pushes staging is compared with."""
WAITING = "Direct merges: waiting for the project to change on staging"
NOT_ALLOWED = (
    "Direct merges are on for {projects}, but the owner has not allowed this miner direct merges; "
    "working in rounds instead"
)


def direct_ref(miner: str, project: str) -> str:
    return f"refs/heads/direct/{miner}/{project}"


@dataclass(slots=True)
class Session:
    number: int
    base: str
    """The staging commit the work builds on."""
    start: str
    """The staging head when the session started."""
    pushed: list[str] = field(default_factory=list)
    seen: str = ""
    """The staging head last found to hold nothing new for the project."""


class DirectSessions:
    def __init__(self, repo: Path, say: Callable[[str], None]) -> None:
        self.repo, self.say = repo, say
        self._open: dict[str, Session] = {}
        self._last: dict[str, Session] = {}
        self._retried: dict[str, int] = {}
        """The refused push each project's work was started again for, so once for each."""
        self._told: dict[str, int] = {}
        self._refused = False
        self._lock = threading.Lock()

    def has(self, project: str) -> bool:
        with self._lock:
            return project in self._open

    def pushed(self, project: str, commit: str) -> None:
        with self._lock:
            session = self._open.get(project)
            if session is not None and commit not in session.pushed:
                session.pushed.append(commit)

    def ended(self, project: str) -> None:
        """The project's work ended; its next session waits for staging to change for it."""
        with self._lock:
            session = self._open.pop(project, None)
            if session is not None:
                self._last[project] = session

    def _changed(self, project: str, since: str, head: str) -> bool:
        """Whether staging's `head` differs from `since` in anything the project's checks read."""
        paths = git(self.repo, "diff", "--name-only", "--no-renames", since, head).splitlines()
        return affected(load_projects(self.repo), project, [path for path in paths if path])

    def _moved(self, project: str, session: Session, head: str) -> bool:
        """Whether staging holds something for the project that is neither the session's base
        nor one of its own pushes: the work then has to move onto the head."""
        if head in (session.base, session.seen):
            return False
        held = (*reversed(session.pushed[-REFS_COMPARED:]), session.base)
        if all(self._changed(project, ref, head) for ref in held):
            return True
        session.seen = head
        return False

    def _next(self, project: str, head: str, state: dict[str, Any]) -> Session | None:
        """A new session, unless the project's last one ended and nothing changed since."""
        last = self._last.get(project)
        if last is None:
            return Session(int(state.get("count") or 0) + 1, head, head)
        if state.get("pending"):
            return None
        refused = state.get("last") or {}
        again = (
            refused.get("status") == "refused"
            and bool(last.pushed)
            and refused.get("commit") == last.pushed[-1]
            and self._retried.get(project) != refused.get("id")
        )
        if again:
            self._retried[project] = int(refused["id"])
        elif head == last.seen or not self._changed(project, last.start, head):
            last.seen = head
            return None
        return Session(last.number + 1, head, head)

    def _tell(self, project: str, state: dict[str, Any]) -> None:
        """Says once what became of the project's last push. The one found when the miner
        starts is from an earlier run and is not told again."""
        last = state.get("last") or {}
        newest = int(last.get("id") or 0)
        first = project not in self._told
        if self._told.get(project) == newest:
            return
        self._told[project] = newest
        if not last:
            return
        commit = str(last.get("commit") or "")[:9]
        if last.get("status") == "merged":
            if not first:
                after = str(last.get("staging_after") or "")[:9]
                self.say(f"{project}: push {commit} merged into staging as {after}")
        elif last.get("status") == "refused" and not first:
            self.say(f"{project}: the sim refused push {commit}: {str(last.get('reason'))[:1500]}")

    def sessions(
        self, data: dict[str, Any], wanted: Iterable[str], running: Iterable[str]
    ) -> dict[str, Session] | None:
        """The open sessions, from the server's /api/rounds/current: one for each project in
        `wanted`, the projects set to direct work, and any that still runs from before its
        setting changed. A project that ended its last session has none until staging changes
        for it; one that runs in a round keeps its round until that work ends. None when the
        owner has not allowed this miner direct merges, so it works in rounds."""
        wanted, running = tuple(wanted), set(running)
        head = str(data.get("staging") or "")
        with self._lock:
            for project in [p for p in self._open if p not in wanted and p not in running]:
                del self._open[project]
            for project in [p for p in self._last if p not in wanted]:
                del self._last[project]
            if not wanted:
                return dict(self._open)
            if data.get("direct") is not True or not head:
                if not self._refused:
                    self.say(NOT_ALLOWED.format(projects=", ".join(wanted)))
                self._refused = True
                return None
            self._refused = False
            try:
                if not has_commit(self.repo, head):
                    fetch(self.repo)
                return self._sessions(data, wanted, running, head)
            except GitError as error:
                self.say(f"Staging could not be read for the direct work: {error}")
                return dict(self._open)

    def _sessions(
        self, data: dict[str, Any], wanted: tuple[str, ...], running: set[str], head: str
    ) -> dict[str, Session]:
        projects = data.get("projects") or {}
        for project in wanted:
            state = (projects.get(project) or {}).get("direct") or {}
            self._tell(project, state)
            session = self._open.get(project)
            if session is None:
                if project in running:
                    continue
                session = self._next(project, head, state)
                if session is None:
                    continue
                self._open[project] = session
            elif self._moved(project, session, head):
                session.base, session.pushed, session.seen = head, [], ""
        return dict(self._open)
