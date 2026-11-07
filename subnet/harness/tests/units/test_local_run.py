import subprocess
import sys
import time
from pathlib import Path

import pytest

from suite_harness.gates.build import Step
from suite_harness.gates.record import GateLog
from suite_harness.local.run import (
    command_env,
    kill_tree,
    new_group,
    resolve,
    run_command,
    run_static,
)
from suite_harness.local.serve import _stop_leftover
from suite_shared.errors import ErrorCode, HarnessError

PY = sys.executable


def test_output_exit_code_and_stdout_file(tmp_path: Path) -> None:
    log, out = tmp_path / "step.log", tmp_path / "out.json"
    code = "import sys; print('{\"a\": 1}'); print('warning', file=sys.stderr); sys.exit(3)"
    result = run_command((PY, "-c", code), tmp_path, command_env(), 30, log, out)
    assert result.exit_code == 3 and not result.ok
    assert out.read_text().strip() == '{"a": 1}'
    assert "warning" in result.output and "warning" in log.read_text()


def test_a_timeout_kills_the_whole_process_tree(tmp_path: Path) -> None:
    marker = tmp_path / "child-alive"
    child = f"import time, pathlib; time.sleep(3); pathlib.Path({str(marker)!r}).write_text('x')"
    parent = f"import subprocess, sys, time; subprocess.Popen([sys.executable, '-c', {child!r}]); time.sleep(30)"
    started = time.monotonic()
    result = run_command((PY, "-c", parent), tmp_path, command_env(), 1, tmp_path / "log")
    assert result.timed_out and time.monotonic() - started < 10
    time.sleep(3.5)
    assert not marker.exists()


def test_programs_are_found_on_path() -> None:
    assert Path(resolve(("git", "--version"))[0]).name.startswith("git")
    with pytest.raises(HarnessError) as error:
        resolve(("no-such-program-anywhere",))
    assert error.value.code == ErrorCode.VALIDATOR_CONFIG


def test_parallel_steps_all_run_and_the_first_failure_in_order_is_raised(tmp_path: Path) -> None:
    def step(name: str, code: int, error: ErrorCode) -> Step:
        return Step(
            name,
            ((PY, "-c", f"import time, sys; time.sleep(0.2); sys.exit({code})"),),
            error,
            "checks",
        )

    steps = [
        step("lint", 0, ErrorCode.MINER_LINT),
        step("structure", 1, ErrorCode.MINER_STRUCTURE),
        step("typecheck", 1, ErrorCode.MINER_TYPECHECK),
    ]
    gates = GateLog()
    with pytest.raises(HarnessError) as error:
        run_static(steps, tmp_path, command_env(), {"checks": 30}, tmp_path / "logs", gates, jobs=3)
    assert error.value.code == ErrorCode.MINER_STRUCTURE
    assert [(g["name"], g["status"]) for g in gates.entries] == [
        ("lint", "passed"),
        ("structure", "failed"),
        ("typecheck", "failed"),
    ]
    assert (tmp_path / "logs/typecheck.log").is_file()


def test_commands_get_plain_output_even_when_colour_is_forced(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FORCE_COLOR", "1")
    env = command_env()
    assert "FORCE_COLOR" not in env and env["NO_COLOR"] == "1"


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX signals")
def test_stopping_a_process_lets_it_clean_up_first(tmp_path: Path) -> None:
    marker = tmp_path / "cleaned"
    code = (
        "import pathlib, signal, sys, time\n"
        f"signal.signal(signal.SIGTERM, lambda *_: (pathlib.Path({str(marker)!r}).write_text('x'), sys.exit(0)))\n"
        "print('ready', flush=True)\n"
        "time.sleep(60)\n"
    )
    process = subprocess.Popen([PY, "-c", code], stdout=subprocess.PIPE, **new_group())
    assert process.stdout is not None and process.stdout.readline().strip() == b"ready"
    kill_tree(process)
    assert marker.is_file()


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX process listing")
def test_a_server_left_by_a_killed_check_is_stopped(tmp_path: Path) -> None:
    leftover = subprocess.Popen(
        [PY, "-c", "import time; time.sleep(60)", "server.ts"], **new_group()
    )
    other = subprocess.Popen([PY, "-c", "import time; time.sleep(60)"], **new_group())
    try:
        for process, name in ((leftover, "leftover.pid"), (other, "other.pid")):
            (tmp_path / name).write_text(str(process.pid))
            _stop_leftover(tmp_path / name)
        assert leftover.wait(timeout=10) is not None
        assert other.poll() is None
        assert not (tmp_path / "leftover.pid").exists()
    finally:
        for process in (leftover, other):
            kill_tree(process)
