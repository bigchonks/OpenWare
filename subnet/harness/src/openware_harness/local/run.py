import os
import signal
import subprocess
import sys
import time
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager, suppress
from dataclasses import replace
from pathlib import Path
from typing import IO, Any

from openware_harness.gates.build import Step, step_failure
from openware_harness.gates.record import GateLog
from openware_harness.local import sandbox
from openware_harness.sandbox.docker import KILLED, OUTPUT_LIMIT, TAIL_BYTES, StepResult
from openware_shared.errors import ErrorCode, HarnessError

STOP_SECONDS = 5
OUTPUT_BYTES = 64 * 1024 * 1024
"""What one command may write to its log and its output file together. Real builds and test runs
write a small part of it; a command that prints without end would fill the disk it shares with
everything else on the machine."""
POLL_SECONDS = 0.5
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
    return sandbox.find_program(argv)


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
_stopped: set[subprocess.Popen[bytes]] = set()
"""The tracked processes `stop_running` ended, while their blocks still run."""


@contextmanager
def tracked(process: subprocess.Popen[bytes]) -> Iterator[None]:
    """Lets `stop_running` find `process` while the block runs."""
    _running.add(process)
    try:
        yield
    finally:
        _running.discard(process)
        _stopped.discard(process)


def stop_running() -> None:
    """Stops every command and server this process is waiting on, for a check or a server that is
    being stopped. Their own process groups are not reached by a signal to this one. A command
    stopped here reports that it was killed, on Windows too, where its exit code does not say."""
    for process in list(_running):
        _stopped.add(process)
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
    """What the log holds from `start` on, or only its end when that is more than a result
    keeps. No more than that end is read, however long the log is."""
    handle.flush()
    begin = max(start, handle.seek(0, os.SEEK_END) - TAIL_BYTES)
    handle.seek(begin)
    text = handle.read(TAIL_BYTES).decode(errors="replace")
    whole = begin == start and len(text) <= OUTPUT_LIMIT
    return text if whole else "...\n" + text[-OUTPUT_LIMIT:]


def _wait(
    process: subprocess.Popen[bytes], timeout: float, written: Callable[[], int]
) -> tuple[int | None, bool]:
    """Waits for the process to end. Returns (its exit code, False), or (None, whether it ran
    over `timeout` seconds) once it has to be stopped: for that, or for having written more than
    OUTPUT_BYTES."""
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        try:
            return process.wait(timeout=max(0.0, min(POLL_SECONDS, remaining))), False
        except subprocess.TimeoutExpired:
            if remaining <= POLL_SECONDS:
                return None, True
            if written() > OUTPUT_BYTES:
                return None, False


def run_command(
    argv: Sequence[str],
    cwd: Path,
    env: dict[str, str],
    timeout: float,
    log: Path,
    stdout: Path | None = None,
    access: sandbox.Access | None = None,
    writes: Sequence[Path] = (),
) -> StepResult:
    """Runs one command without a shell. Output is appended to `log`, standard output goes to
    `stdout` instead if given. With the sim's sandbox on, the command runs as `access` says, or
    as the sandbox decides from `cwd` when it is None, and writes only in `cwd`, in the folder of
    its log, where its own output files go, and in `writes`.

    On timeout the whole process tree is killed, and also once the command has written more than
    OUTPUT_BYTES.
    """
    started = time.monotonic()
    program, settings = sandbox.command(argv, cwd, env, access, (log.parent, *writes))
    with ExitStack() as stack:
        log.parent.mkdir(parents=True, exist_ok=True)
        sink = stack.enter_context(log.open("a+b"))
        out = stack.enter_context(stdout.open("wb")) if stdout else sink
        start = sink.tell()

        def written() -> int:
            size = os.fstat(sink.fileno()).st_size - start
            return size if out is sink else size + os.fstat(out.fileno()).st_size

        try:
            process = subprocess.Popen(
                program,
                cwd=cwd,
                env=settings,
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=sink,
                **new_group(),
            )
        except OSError as error:
            seconds = time.monotonic() - started
            return StepResult(127, f"{argv[0]}: {error}", seconds=seconds, not_started=True)
        with tracked(process):
            try:
                code, timed_out = _wait(process, timeout, written)
            finally:
                kill_tree(process)
            stopped = process in _stopped
        output = _tail(sink, start)
    seconds = time.monotonic() - started
    if stopped:
        return StepResult(KILLED, f"{output}\nStopped with the work it ran for", seconds=seconds)
    if timed_out:
        return StepResult(124, f"{output}\nStopped after {timeout:.0f} seconds", True, seconds)
    if code is None:
        megabytes = OUTPUT_BYTES // (1024 * 1024)
        output = f"{output}\nStopped after writing more than {megabytes} MB of output"
        return StepResult(1, output, seconds=seconds, over_output_limit=True)
    return StepResult(code, output, False, seconds)


def machine_fault(result: StepResult) -> str | None:
    """How this machine, and not what the command ran on, made a failed command fail: it could
    not be started, was killed from outside or found the disk full. None for any other failure."""
    if result.timed_out or result.over_output_limit:
        return None
    if result.not_started:
        return "could not be started"
    if result.exit_code < 0 or result.exit_code == KILLED:
        return "was killed"
    if "No space left on device" in result.output:
        return "found the disk full"
    return None


def failure(step: Step, result: StepResult) -> HarnessError:
    """Why a step failed on this machine, where nothing limits a step's memory or disk.

    A command that could not be started, that was killed from outside or that found the disk
    full says nothing about the change: it is a fault of the machine, reported as one so that
    the check is run again. Any other failure is the change's, as in the sandbox.
    """
    fault = machine_fault(result)
    if fault is not None:
        message = f"{step.name} {fault} on this machine:\n{result.output[-4000:]}"
        return HarnessError(ErrorCode.VALIDATOR_INTERNAL, message, step.name)
    return step_failure(step, result)


def run_step(
    step: Step,
    cwd: Path,
    env: dict[str, str],
    timeouts: dict[str, int],
    log_dir: Path,
    writes: Sequence[Path] = (),
) -> StepResult:
    """Runs a step's commands in order, stopping at the first failure. The log keeps all output.
    The commands write in `cwd`, in `log_dir` and in `writes`."""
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
        result = run_command(command, cwd, env, remaining, log, stdout, writes=writes)
        if not result.ok:
            break
    return replace(result, seconds=time.monotonic() - started)


def run_static(
    steps: list[Step],
    cwd: Path,
    env: dict[str, str],
    timeouts: dict[str, int],
    log_dir: Path,
    gates: GateLog,
    jobs: int,
    writes: Sequence[Path] = (),
) -> None:
    """Runs independent steps `jobs` at a time and records every one in table order.

    Every step runs even when another fails; the first failure in table order is raised.
    """
    with ThreadPoolExecutor(max_workers=max(1, jobs)) as pool:
        results = list(
            pool.map(lambda step: run_step(step, cwd, env, timeouts, log_dir, writes), steps)
        )
    failures = []
    for step, result in zip(steps, results, strict=True):
        error = None if result.ok else failure(step, result)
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
    writes: Sequence[Path] = (),
) -> None:
    """Runs steps one after another and stops at the first failure."""
    for step in steps:
        result = run_step(step, cwd, env, timeouts, log_dir, writes)
        error = None if result.ok else failure(step, result)
        gates.add(step.name, result.seconds, error)
        if error is not None:
            raise error
