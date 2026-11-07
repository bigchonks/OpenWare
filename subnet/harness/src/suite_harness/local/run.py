import os
import shutil
import signal
import subprocess
import sys
import time
from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager, suppress
from pathlib import Path
from typing import IO, Any

from suite_harness.gates.build import Step, step_failure
from suite_harness.gates.record import GateLog
from suite_harness.sandbox.docker import OUTPUT_LIMIT, StepResult
from suite_shared.errors import ErrorCode, HarnessError

STOP_SECONDS = 5
QUIET = {
    "NO_COLOR": "1",
    "CI": "1",
    "pnpm_config_verify_deps_before_run": "false",
    "pnpm_config_update_notifier": "false",
}


def command_env(extra: dict[str, str] | None = None) -> dict[str, str]:
    """The caller's environment with plain, quiet output. FORCE_COLOR is dropped: tsc 7 colours
    its errors whenever it is set, even to 0."""
    inherited = {k: v for k, v in os.environ.items() if k != "FORCE_COLOR"}
    return {**inherited, **QUIET, **(extra or {})}


def resolve(argv: Sequence[str]) -> list[str]:
    """argv with its program found on PATH, so `pnpm` finds pnpm.cmd on Windows."""
    found = shutil.which(argv[0])
    if found is None:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{argv[0]} is not installed or not on PATH")
    return [found, *argv[1:]]


def new_group() -> dict[str, Any]:
    if sys.platform == "win32":
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
    return {"start_new_session": True}


def kill_group(pid: int, sig: int | None = None) -> None:
    """Sends `sig`, SIGKILL by default, to the process group led by `pid`; on Windows, ends the
    process tree. Windows has no SIGKILL, so the default is not set in the signature."""
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], capture_output=True, check=False)
        return
    with suppress(ProcessLookupError, PermissionError):
        os.killpg(pid, signal.SIGKILL if sig is None else sig)


def command_of(pid: int) -> str:
    """The command line of a running process, or "" when there is none or it has exited."""
    if sys.platform == "win32":
        query = f"(Get-CimInstance Win32_Process -Filter 'ProcessId={pid}').CommandLine"
        argv = ["powershell", "-NoProfile", "-Command", query]
    else:
        argv = ["ps", "-p", str(pid), "-o", "stat=,command="]
    try:
        found = subprocess.run(argv, capture_output=True, text=True, timeout=30, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    if sys.platform == "win32":
        return found.stdout.strip()
    state, _, command = found.stdout.strip().partition(" ")
    return "" if state.startswith("Z") else command.strip()


def stop_process(pid: int, wait: float = 30) -> None:
    """Asks one process to stop, so it can stop what it started, then forces it after `wait`
    seconds. On Windows the process tree ends at once."""
    if sys.platform == "win32":
        kill_group(pid)
        return
    with suppress(ProcessLookupError, PermissionError):
        os.kill(pid, signal.SIGTERM)
        deadline = time.monotonic() + wait
        while command_of(pid) and time.monotonic() < deadline:
            time.sleep(0.2)
        os.kill(pid, signal.SIGKILL)


_running: set[subprocess.Popen[bytes]] = set()


@contextmanager
def tracked(process: subprocess.Popen[bytes]) -> Iterator[None]:
    """Lets `stop_running` find `process` while the block runs."""
    _running.add(process)
    try:
        yield
    finally:
        _running.discard(process)


def stop_running() -> None:
    """Stops every command and server this process is waiting on, for a check or a server that is
    being stopped. Their own process groups are not reached by a signal to this one."""
    for process in list(_running):
        kill_group(process.pid)


def kill_tree(process: subprocess.Popen[bytes]) -> None:
    """Stops the process and everything in its group: politely first, so a check run inside it can
    stop its own server and browsers, then by force."""
    if sys.platform != "win32" and process.poll() is None:
        kill_group(process.pid, signal.SIGTERM)
        with suppress(subprocess.TimeoutExpired):
            process.wait(timeout=STOP_SECONDS)
    kill_group(process.pid)
    process.wait()


def _tail(handle: IO[bytes], start: int) -> str:
    handle.flush()
    handle.seek(start)
    text = handle.read().decode(errors="replace")
    return text if len(text) <= OUTPUT_LIMIT else "...\n" + text[-OUTPUT_LIMIT:]


def run_command(
    argv: Sequence[str],
    cwd: Path,
    env: dict[str, str],
    timeout: float,
    log: Path,
    stdout: Path | None = None,
) -> StepResult:
    """Runs one command without a shell. Output is appended to `log`, standard output goes to
    `stdout` instead if given.

    On timeout the whole process tree is killed.
    """
    started = time.monotonic()
    with ExitStack() as stack:
        log.parent.mkdir(parents=True, exist_ok=True)
        sink = stack.enter_context(log.open("a+b"))
        out = stack.enter_context(stdout.open("wb")) if stdout else sink
        start = sink.tell()
        try:
            process = subprocess.Popen(
                resolve(argv),
                cwd=cwd,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=sink,
                **new_group(),
            )
        except OSError as error:
            return StepResult(127, f"{argv[0]}: {error}", seconds=time.monotonic() - started)
        with tracked(process):
            try:
                code = process.wait(timeout=timeout)
                timed_out = False
            except subprocess.TimeoutExpired:
                code, timed_out = 124, True
            finally:
                kill_tree(process)
        output = _tail(sink, start)
    seconds = time.monotonic() - started
    if timed_out:
        output = f"{output}\nStopped after {timeout:.0f} seconds"
    return StepResult(code, output, timed_out, seconds)


def run_step(
    step: Step, cwd: Path, env: dict[str, str], timeouts: dict[str, int], log_dir: Path
) -> StepResult:
    """Runs a step's commands in order, stopping at the first failure. The log keeps all output."""
    log_dir.mkdir(parents=True, exist_ok=True)
    log = log_dir / f"{step.name}.log"
    log.write_bytes(b"")
    limit = timeouts[step.timeout]
    started = time.monotonic()
    result = StepResult(0, "")
    for index, command in enumerate(step.commands):
        last = index == len(step.commands) - 1
        stdout = Path(step.stdout) if step.stdout and last else None
        if stdout is not None and not stdout.is_absolute():
            stdout = cwd / stdout
        remaining = max(1.0, limit - (time.monotonic() - started))
        with log.open("ab") as handle:
            handle.write(f"$ {' '.join(command)}\n".encode())
        result = run_command(command, cwd, env, remaining, log, stdout)
        if not result.ok:
            break
    return StepResult(result.exit_code, result.output, result.timed_out, time.monotonic() - started)


def run_static(
    steps: list[Step],
    cwd: Path,
    env: dict[str, str],
    timeouts: dict[str, int],
    log_dir: Path,
    gates: GateLog,
    jobs: int,
) -> None:
    """Runs independent steps `jobs` at a time and records every one in table order.

    Every step runs even when another fails; the first failure in table order is raised.
    """
    with ThreadPoolExecutor(max_workers=max(1, jobs)) as pool:
        results = list(pool.map(lambda step: run_step(step, cwd, env, timeouts, log_dir), steps))
    failures = []
    for step, result in zip(steps, results, strict=True):
        error = None if result.ok else step_failure(step, result)
        gates.add(step.name, result.seconds, error)
        if error is not None:
            failures.append(error)
    if failures:
        raise failures[0]


def run_sequence(
    steps: list[Step],
    cwd: Path,
    env: dict[str, str],
    timeouts: dict[str, int],
    log_dir: Path,
    gates: GateLog,
) -> None:
    """Runs steps one after another and stops at the first failure."""
    for step in steps:
        result = run_step(step, cwd, env, timeouts, log_dir)
        error = None if result.ok else step_failure(step, result)
        gates.add(step.name, result.seconds, error)
        if error is not None:
            raise error
