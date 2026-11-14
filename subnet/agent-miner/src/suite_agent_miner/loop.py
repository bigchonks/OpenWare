"""The API-mode coding loop: send the conversation, run every tool call, return all results."""

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from suite_agent_miner.tools import RepoTools
from suite_agent_miner.transcript import call_line, clip, started_line
from suite_agent_miner.turns import ModelError, Provider, ToolResult, Turn

MODEL_RETRIES = (5.0, 20.0)
MIN_REQUEST_SECONDS = 30
MAX_REQUEST_SECONDS = 900
"""A model reply that takes longer has hung; the agent's own time can be unlimited."""
TRUNCATED = (
    "Not run: your reply hit the output limit before this call was complete. Use smaller calls."
)
STOPPED = "The agent was stopped from the miner's page"


@dataclass(frozen=True, slots=True)
class AgentRun:
    summary: str
    note: str


class ApiAgent:
    """One conversation per round. A later run continues it with the check's findings."""

    def __init__(
        self,
        provider: Provider,
        tools: RepoTools,
        max_steps: int,
        *,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        transcript: Path | None = None,
    ) -> None:
        self.provider, self.tools, self.max_steps = provider, tools, max_steps
        self.clock, self.sleep, self.transcript = clock, sleep, transcript
        self.started = False
        self.unanswered: list[ToolResult] = []
        self._stop = threading.Event()

    def stop(self) -> None:
        """Ends the run after the model's current reply or tool call, from another thread."""
        self._stop.set()

    def _send(self, results: list[ToolResult], text: str, deadline: float) -> Turn:
        for wait in (*MODEL_RETRIES, None):
            try:
                timeout = min(
                    MAX_REQUEST_SECONDS, max(MIN_REQUEST_SECONDS, deadline - self.clock())
                )
                return self.provider.send(results, text, timeout)
            except ModelError:
                if wait is None or self.clock() + wait >= deadline:
                    raise
                self.sleep(wait)
        raise AssertionError("unreachable")

    def _note(self, *lines: str) -> None:
        """Appends to the agent log, in the same readable lines as a CLI agent's output."""
        if self.transcript is None or not lines:
            return
        self.transcript.parent.mkdir(parents=True, exist_ok=True)
        with self.transcript.open("a", encoding="utf-8") as log:
            log.writelines(f"{line}\n" for line in lines)

    def _run_calls(self, turn: Turn, deadline: float) -> tuple[list[ToolResult], str | None]:
        results, finished = [], None
        for call in turn.calls:
            if turn.truncated or self._stop.is_set():
                note = TRUNCATED if turn.truncated else "Not run: the miner stopped the agent."
                results.append(ToolResult(call.id, note, True))
                continue
            self._note(call_line(call.name, call.arguments))
            output = self.tools.call(call.name, call.arguments, deadline)
            if output.is_error:
                self._note(f"  error: {clip(output.content)}")
            results.append(ToolResult(call.id, output.content, output.is_error))
            if output.finished is not None:
                finished = output.finished
        return results, finished

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        """Runs until the agent calls finish, ends its turn, hits the turn limit or the deadline,
        or the miner stops it. A stop asked for during the run ends with the run."""
        try:
            return self._work(task, fix, deadline)
        finally:
            self._stop.clear()

    def _work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        text = fix if self.started and fix else task
        results, self.unanswered = self.unanswered, []
        self._note(started_line(datetime.now(UTC)))
        for _ in range(self.max_steps):
            if self._stop.is_set() or self.clock() >= deadline:
                self.unanswered = results
                return AgentRun("", STOPPED if self._stop.is_set() else "Stopped at the deadline")
            try:
                turn = self._send(results, text, deadline)
            except ModelError as error:
                self.unanswered = results
                return AgentRun("", f"Model error: {error}")
            self.started, text = True, ""
            if turn.text.strip():
                self._note(turn.text.strip())
            if turn.stop:
                self.unanswered = [
                    ToolResult(c.id, f"Not run: {turn.stop}", True) for c in turn.calls
                ]
                return AgentRun("", turn.stop)
            if not turn.calls:
                return AgentRun(turn.text.strip(), "The agent ended its turn")
            results, finished = self._run_calls(turn, deadline)
            if finished is not None:
                self.unanswered = results
                return AgentRun(finished, "The agent finished")
        self.unanswered = results
        return AgentRun("", f"Stopped after {self.max_steps} model turns")
