"""CLI mode: a configured agent command, run in the clone with the prompt file, stopped at the deadline."""

import itertools
import math
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import IO

from openware_agent_miner.loop import AgentRun
from openware_agent_miner.transcript import readable, started_line
from openware_harness.local.run import kill_group, kill_tree, new_group, resolve, tracked
from openware_shared.errors import HarnessError

PROMPT_FILE = ".agent-miner/prompt.md"
PLACEHOLDER = "{prompt_file}"
STOPPED = "The agent was stopped from the miner's page"
RETRY_SECONDS = (60, 300, 900, 1800)
"""The waits before a failed command is run again; the last one repeats."""


def command_line(command: tuple[str, ...], prompt_file: Path) -> tuple[list[str], bool]:
    """The argv with `{prompt_file}` filled in, and whether the prompt goes to standard input
    instead, which it does when no argument names the file."""
    argv = [part.replace(PLACEHOLDER, str(prompt_file)) for part in command]
    return argv, not any(PLACEHOLDER in part for part in command)


def _pump(source: IO[bytes], log: IO[bytes], echo: str | None) -> None:
    """Copies the agent's output to the log, as readable lines (see transcript.readable), and to
    the terminal with `echo` before each line unless it is None."""
    for raw in iter(source.readline, b""):
        lines = readable(raw.decode("utf-8", errors="replace"))
        if not lines:
            continue
        log.write("".join(f"{line}\n" for line in lines).encode("utf-8"))
        log.flush()
        if echo is not None:
            sys.stdout.buffer.write("".join(f"{echo}{line}\n" for line in lines).encode("utf-8"))
            sys.stdout.flush()


class CliAgent:
    def __init__(
        self,
        command: tuple[str, ...],
        repo: Path,
        log: Path,
        env: dict[str, str],
        *,
        echo: bool = True,
        label: str = "",
        retry: bool = False,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        """`label`, the project, goes before each line in the terminal, where agents working at
        once share the output. With `retry`, a command that fails, as Claude Code does at its usage
        limit, is run again after a wait; its work so far is in the tree."""
        self.command, self.repo, self.log, self.env = command, repo, log, env
        self.echo, self.clock = (f"[{label}] " if label else "") if echo else None, clock
        self.retry = retry
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._process: subprocess.Popen[bytes] | None = None
        self._stopped = False

    def stop(self) -> None:
        """Ends the running command and everything it started, from another thread."""
        with self._lock:
            self._stopped = True
            self._stop.set()
            process = self._process
        if process is not None and process.poll() is None:
            kill_group(process.pid, signal.SIGTERM)

    def _consume_stop(self) -> bool:
        with self._lock:
            stopped, self._stopped = self._stopped, False
            self._stop.clear()
            return stopped

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        """Each run starts the command afresh, so a fix run gets the task and the check's findings."""
        for tries in itertools.count():
            run, failed = self._run(task, fix, deadline)
            wait = RETRY_SECONDS[min(tries, len(RETRY_SECONDS) - 1)]
            if not (failed and self.retry) or self.clock() + wait >= deadline:
                return run
            self._tell(f"{run.note}; running it again in {wait // 60} min")
            if self._stop.wait(wait) and self._consume_stop():
                return AgentRun("", STOPPED)
        raise AssertionError("unreachable")

    def _tell(self, text: str) -> None:
        with self.log.open("a", encoding="utf-8") as log:
            log.write(f"{text}\n")
        if self.echo is not None:
            print(f"{self.echo}{text}", flush=True)

    def _run(self, task: str, fix: str | None, deadline: float) -> tuple[AgentRun, bool]:
        """One run of the command, and whether it failed by itself."""
        if self._consume_stop():
            return AgentRun("", STOPPED), False
        prompt_file = self.repo / PROMPT_FILE
        prompt_file.parent.mkdir(parents=True, exist_ok=True)
        prompt_file.write_bytes((f"{task}\n\n{fix}" if fix else task).encode("utf-8"))
        argv, use_stdin = command_line(self.command, prompt_file)
        timeout = None if math.isinf(deadline) else deadline - self.clock()
        if timeout is not None and timeout <= 1:
            return AgentRun("", "No time is left for the agent"), False
        try:
            program = resolve(argv)
        except HarnessError as error:
            return AgentRun("", error.message), False
        self.log.parent.mkdir(parents=True, exist_ok=True)
        with self.log.open("ab") as log, prompt_file.open("rb") as prompt:
            log.write(f"{started_line(datetime.now(UTC))}\n".encode())
            log.flush()
            process = subprocess.Popen(
                program,
                cwd=self.repo,
                env=self.env,
                stdin=prompt if use_stdin else subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                **new_group(),
            )
            assert process.stdout is not None
            with self._lock:
                self._process = process
                stopped_early = self._stopped
            if stopped_early:
                kill_group(process.pid, signal.SIGTERM)
            pump = threading.Thread(
                target=_pump, args=(process.stdout, log, self.echo), daemon=True
            )
            pump.start()
            failed = False
            with tracked(process):
                try:
                    code = process.wait(timeout=timeout)
                    note, failed = f"The agent exited with code {code}", code != 0
                except subprocess.TimeoutExpired:
                    note = "The agent was stopped at the deadline"
            kill_tree(process)
            pump.join(timeout=10)
            process.stdout.close()
            with self._lock:
                self._process = None
        if self._consume_stop():
            return AgentRun("", STOPPED), False
        return AgentRun("", note), failed
