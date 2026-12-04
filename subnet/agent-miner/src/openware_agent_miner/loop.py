"""The API-mode coding loop: send the conversation, run every tool call, return all results."""

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from openware_agent_miner.tools import RepoTools
from openware_agent_miner.transcript import call_line, clip, started_line
from openware_agent_miner.turns import ModelError, Provider, ToolResult, Turn

MODEL_RETRIES = (5.0, 20.0, 60.0, 120.0)
"""The wait before each further try of a request that failed in a way that can pass by itself,
such as a dropped connection or an overloaded server. After the last, the run ends."""
MAX_RETRY_SECONDS = 300.0
"""The longest wait kept when the server asks for more than the next one above."""
RESTARTED = (
    "This conversation was started afresh, as the one before it grew too long for the model. "
    "Your work so far is in the working tree: look at git status and git diff before going on."
)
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
    """One conversation per round. A later run continues it with the check's findings. A
    conversation that outgrows the model, or `max_context_tokens`, gives way to a new one that
    starts from the task, with the work so far in the tree."""

    def __init__(
        self,
        provider: Provider,
        tools: RepoTools,
        max_steps: int,
        *,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], object] | None = None,
        transcript: Path | None = None,
        max_context_tokens: int | None = None,
    ) -> None:
        self.provider, self.tools, self.max_steps = provider, tools, max_steps
        self.clock, self.transcript = clock, transcript
        self.max_context_tokens = max_context_tokens
        self.started = False
        self.context_tokens = 0
        """How many tokens the conversation held at the model's last reply, if the provider said."""
        self.over_from_start = False
        """The conversation was over `max_context_tokens` at its first reply."""
        self.unanswered: list[ToolResult] = []
        self._stop = threading.Event()
        self.sleep = sleep or self._stop.wait
        """Waits before a request is tried again; by default a stop from the page ends the wait."""

    def stop(self) -> None:
        """Ends the run after the model's current reply or tool call, from another thread."""
        self._stop.set()

    def _send(self, results: list[ToolResult], text: str, deadline: float) -> Turn:
        """Sends, and tries again after an error that can pass by itself: after the next wait of
        MODEL_RETRIES, or the one the server asks for if that is longer, and never past the
        deadline. Other errors, such as a refused key, are raised at once."""
        for pause in (*MODEL_RETRIES, None):
            try:
                timeout = min(
                    MAX_REQUEST_SECONDS, max(MIN_REQUEST_SECONDS, deadline - self.clock())
                )
                return self.provider.send(results, text, timeout)
            except ModelError as error:
                if pause is None or not error.retryable:
                    raise
                wait = min(MAX_RETRY_SECONDS, max(pause, error.retry_after or 0.0))
                if self._stop.is_set() or self.clock() + wait >= deadline:
                    raise
                self._note(f"  model error: {clip(str(error))}; trying again in {wait:.0f} s")
                self.sleep(wait)
                if self._stop.is_set():
                    raise
        raise AssertionError("unreachable")

    def _note(self, *lines: str) -> None:
        """Appends to the agent log, in the same readable lines as a CLI agent's output."""
        if self.transcript is None or not lines:
            return
        self.transcript.parent.mkdir(parents=True, exist_ok=True)
        # A model can write half of a character pair, which UTF-8 cannot hold as it is.
        with self.transcript.open("a", encoding="utf-8", errors="backslashreplace") as log:
            log.writelines(f"{line}\n" for line in lines)

    def _afresh(self, task: str, fix: str | None) -> str:
        """Starts a new conversation and returns what it opens with: the task and this run's
        findings, as the first run of a conversation gets them, and that the work is in the tree."""
        self.provider.reset()
        self.started, self.context_tokens, self.over_from_start = False, 0, False
        self._note("  The conversation grew too long; a new one starts from the task")
        return "\n\n".join(part for part in (task, fix, RESTARTED) if part)

    def _over_limit(self) -> bool:
        """Whether the conversation holds more than `max_context_tokens` and a new one would
        hold less."""
        limit = self.max_context_tokens
        grown = self.started and not self.over_from_start
        return grown and limit is not None and self.context_tokens > limit

    def _count(self, turn: Turn) -> None:
        """Takes in a reply's token counts. A conversation over the limit at its first reply is
        left to grow, as one started afresh from the same task would be over it again."""
        if turn.usage:
            self._note(f"  tokens: {turn.usage}")
        if turn.context_tokens is None:
            return
        self.context_tokens = turn.context_tokens
        limit = self.max_context_tokens
        if not self.started and limit is not None and turn.context_tokens > limit:
            self.over_from_start = True
            self._note("  The task alone holds more than max_context_tokens allows")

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
        text = (fix or task) if self.started else "\n\n".join(p for p in (task, fix) if p)
        results, self.unanswered = self.unanswered, []
        self._note(started_line(datetime.now(UTC)))
        for _ in range(self.max_steps):
            if self._stop.is_set() or self.clock() >= deadline:
                self.unanswered = results
                return AgentRun("", STOPPED if self._stop.is_set() else "Stopped at the deadline")
            if self._over_limit():
                text, results = self._afresh(task, fix), []
            try:
                turn = self._send(results, text, deadline)
            except ModelError as error:
                if error.overflow and self.started:
                    # A new conversation that does not fit either ends the run below.
                    text, results = self._afresh(task, fix), []
                    continue
                self.unanswered = results
                return AgentRun("", STOPPED if self._stop.is_set() else f"Model error: {error}")
            self._count(turn)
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
