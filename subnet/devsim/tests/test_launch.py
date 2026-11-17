"""What the end-to-end tests start in the background does not outlive a start that failed."""

import sys
from pathlib import Path

import pytest

from devsim.tests.test_end_to_end import Background, launch
from e2e.waiting import wait_for

SERVER = """
import os, subprocess, sys, time
from pathlib import Path
child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
Path("pids.part").write_text(f"{os.getpid()} {child.pid}")
os.replace("pids.part", "pids")
time.sleep(600)
"""
# Ends at once with a failure, the way a command that crashed while starting does, and leaves the
# process it started behind.
CRASHED = SERVER.rsplit("time.sleep(600)", 1)[0] + "sys.exit(3)\n"


def running(pid: int) -> bool:
    """Whether the process is still there and is not one that has ended and waits to be reaped."""
    try:
        state = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0]
    except (FileNotFoundError, ProcessLookupError):
        return False
    return state != "Z"


def pids(folder: Path) -> list[int]:
    wait_for((folder / "pids").is_file, 30, "the command to start", every=0.05)
    return [int(pid) for pid in (folder / "pids").read_text().split()]


def test_a_command_that_does_not_come_up_is_stopped_with_what_it_started(tmp_path: Path) -> None:
    started: list[int] = []

    def never_ready(_command: Background) -> None:
        started.extend(pids(tmp_path))
        raise TimeoutError("Timed out waiting for the server")

    with pytest.raises(TimeoutError, match="the server"):
        launch([sys.executable, "-c", SERVER], tmp_path, tmp_path / "server.log", never_ready)
    assert len(started) == 2
    wait_for(lambda: not any(map(running, started)), 10, "both processes to end", every=0.05)


def test_a_command_that_comes_up_runs_until_it_is_stopped(tmp_path: Path) -> None:
    server = launch(
        [sys.executable, "-c", SERVER],
        tmp_path,
        tmp_path / "server.log",
        lambda _command: pids(tmp_path),
    )
    try:
        assert all(map(running, pids(tmp_path)))
    finally:
        server.stop()
    wait_for(lambda: not any(map(running, pids(tmp_path))), 10, "both to end", every=0.05)
    server.stop()


def test_what_a_command_that_ended_left_behind_is_stopped(tmp_path: Path) -> None:
    started: list[int] = []

    def never_ready(_command: Background) -> None:
        started.extend(pids(tmp_path))
        wait_for(lambda: not running(started[0]), 30, "the command to end", every=0.05)
        raise TimeoutError("Timed out waiting for the server")

    with pytest.raises(TimeoutError, match="the server"):
        launch([sys.executable, "-c", CRASHED], tmp_path, tmp_path / "server.log", never_ready)
    assert len(started) == 2
    wait_for(lambda: not running(started[1]), 10, "what it started to end", every=0.05)


def test_a_command_that_ended_is_not_waited_for(tmp_path: Path) -> None:
    log = tmp_path / "server.log"

    def ready(command: Background) -> None:
        command.wait_for(lambda: False, 60, "the server", every=0.05)

    with pytest.raises(RuntimeError, match=rf"ended with 3; see {log}"):
        launch([sys.executable, "-c", CRASHED], tmp_path, log, ready)
    wait_for(lambda: not any(map(running, pids(tmp_path))), 10, "both to end", every=0.05)


def test_a_command_that_ended_after_it_came_up_still_counts(tmp_path: Path) -> None:
    def ready(command: Background) -> None:
        command.process.wait(timeout=30)
        assert command.wait_for((tmp_path / "pids").is_file, 60, "its file") is True

    launch([sys.executable, "-c", CRASHED], tmp_path, tmp_path / "server.log", ready).stop()
