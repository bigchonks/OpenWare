"""CLI mode: a configured agent command, run in the clone with the prompt file, stopped at the deadline."""

import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import IO

from suite_agent_miner.loop import AgentRun
from suite_harness.local.run import kill_tree, new_group, resolve
from suite_shared.errors import HarnessError

PROMPT_FILE = ".agent-miner/prompt.md"
PLACEHOLDER = "{prompt_file}"


def command_line(command: tuple[str, ...], prompt_file: Path) -> tuple[list[str], bool]:
    """The argv with `{prompt_file}` filled in, and whether the prompt goes to standard input
    instead, which it does when no argument names the file."""
    argv = [part.replace(PLACEHOLDER, str(prompt_file)) for part in command]
    return argv, not any(PLACEHOLDER in part for part in command)


def _pump(source: IO[bytes], log: IO[bytes], echo: bool) -> None:
    for chunk in iter(lambda: os.read(source.fileno(), 65536), b""):
        log.write(chunk)
        log.flush()
        if echo:
            sys.stdout.buffer.write(chunk)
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
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.command, self.repo, self.log, self.env = command, repo, log, env
        self.echo, self.clock = echo, clock

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        """Each run starts the command afresh, so a fix run gets the task and the check's findings."""
        prompt_file = self.repo / PROMPT_FILE
        prompt_file.parent.mkdir(parents=True, exist_ok=True)
        prompt_file.write_bytes((f"{task}\n\n{fix}" if fix else task).encode("utf-8"))
        argv, use_stdin = command_line(self.command, prompt_file)
        timeout = deadline - self.clock()
        if timeout <= 1:
            return AgentRun("", "No time is left for the agent")
        try:
            program = resolve(argv)
        except HarnessError as error:
            return AgentRun("", error.message)
        self.log.parent.mkdir(parents=True, exist_ok=True)
        with self.log.open("ab") as log, prompt_file.open("rb") as prompt:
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
            pump = threading.Thread(
                target=_pump, args=(process.stdout, log, self.echo), daemon=True
            )
            pump.start()
            try:
                note = f"The agent exited with code {process.wait(timeout=timeout)}"
            except subprocess.TimeoutExpired:
                note = "The agent was stopped at the deadline"
            kill_tree(process)
            pump.join(timeout=10)
            process.stdout.close()
        return AgentRun("", note)
