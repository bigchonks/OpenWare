"""The API-mode coding loop: send the conversation, run every tool call, return all results."""

import time
from collections.abc import Callable
from dataclasses import dataclass

from suite_agent_miner.tools import RepoTools
from suite_agent_miner.turns import ModelError, Provider, ToolResult, Turn

MODEL_RETRIES = (5.0, 20.0)
MIN_REQUEST_SECONDS = 30
TRUNCATED = (
    "Not run: your reply hit the output limit before this call was complete. Use smaller calls."
)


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
    ) -> None:
        self.provider, self.tools, self.max_steps = provider, tools, max_steps
        self.clock, self.sleep = clock, sleep
        self.started = False
        self.unanswered: list[ToolResult] = []

    def _send(self, results: list[ToolResult], text: str, deadline: float) -> Turn:
        for wait in (*MODEL_RETRIES, None):
            try:
                timeout = max(MIN_REQUEST_SECONDS, deadline - self.clock())
                return self.provider.send(results, text, timeout)
            except ModelError:
                if wait is None or self.clock() + wait >= deadline:
                    raise
                self.sleep(wait)
        raise AssertionError("unreachable")

    def _run_calls(self, turn: Turn, deadline: float) -> tuple[list[ToolResult], str | None]:
        results, finished = [], None
        for call in turn.calls:
            if turn.truncated:
                results.append(ToolResult(call.id, TRUNCATED, True))
                continue
            output = self.tools.call(call.name, call.arguments, deadline)
            results.append(ToolResult(call.id, output.content, output.is_error))
            if output.finished is not None:
                finished = output.finished
        return results, finished

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        """Runs until the agent calls finish, ends its turn, hits the turn limit or the deadline."""
        text = fix if self.started and fix else task
        results, self.unanswered = self.unanswered, []
        for _ in range(self.max_steps):
            if self.clock() >= deadline:
                self.unanswered = results
                return AgentRun("", "Stopped at the deadline")
            try:
                turn = self._send(results, text, deadline)
            except ModelError as error:
                self.unanswered = results
                return AgentRun("", f"Model error: {error}")
            self.started, text = True, ""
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
