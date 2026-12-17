import io
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from e2e.waiting import wait_for
from openware_harness.gates.build import Step
from openware_harness.gates.record import GateLog
from openware_harness.local import run as local_run
from openware_harness.local.run import (
    command_env,
    failure,
    kill_tree,
    machine_fault,
    new_group,
    resolve,
    run_command,
    run_sequence,
    run_static,
    run_step,
)
from openware_harness.local.serve import _stop_leftover
from openware_harness.sandbox.docker import KILLED, OUTPUT_LIMIT, TAIL_BYTES, StepResult
from openware_shared.errors import ErrorCode, HarnessError

PY = sys.executable
UNIT_TESTS = Step("unit-tests", (), ErrorCode.MINER_UNIT_TESTS, "unit_tests")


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


def test_a_result_holds_only_the_end_of_what_its_command_wrote(tmp_path: Path) -> None:
    log = tmp_path / "step.log"
    log.write_text("an earlier command\n" * 50_000)
    code = "import sys; sys.stdout.write('é' * 300_000); sys.stderr.write('the end')"
    result = run_command((PY, "-c", code), tmp_path, command_env(), 30, log)
    assert result.ok and result.output.startswith("...\n") and result.output.endswith("the end")
    assert len(result.output) == OUTPUT_LIMIT + 4 and "earlier" not in result.output
    short = run_command((PY, "-c", "print('all of it')"), tmp_path, command_env(), 30, log)
    assert short.output.strip() == "all of it"


class CountedLog(io.BytesIO):
    """A log that records how many bytes each read asks for; -1 stands for all of it."""

    def __init__(self, data: bytes) -> None:
        super().__init__(data)
        self.requested: list[int] = []

    def read(self, size: int | None = -1) -> bytes:
        self.requested.append(-1 if size is None else size)
        return super().read(size)


def test_only_the_end_of_a_long_log_is_read() -> None:
    log = CountedLog(b"an earlier command\n" + b"x" * (3 * TAIL_BYTES) + b"the end")
    text = local_run._tail(log, len(b"an earlier command\n"))
    assert text.startswith("...\n") and text.endswith("the end")
    assert len(text) == OUTPUT_LIMIT + 4
    assert log.requested == [TAIL_BYTES]


def test_a_command_that_writes_without_end_is_stopped(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(local_run, "OUTPUT_BYTES", 200_000)
    monkeypatch.setattr(local_run, "POLL_SECONDS", 0.05)
    code = "import sys\nwhile True: sys.stdout.write('x' * 65536)"
    step = Step("unit-tests", ((PY, "-c", code),), ErrorCode.MINER_UNIT_TESTS, "unit_tests")
    started = time.monotonic()
    result = run_step(step, tmp_path, command_env(), {"unit_tests": 60}, tmp_path / "logs")
    assert result.over_output_limit and not result.ok and not result.timed_out
    assert time.monotonic() - started < 30
    assert "more than" in result.output
    error = failure(step, result)
    assert error.code is ErrorCode.MINER_RESOURCE_LIMIT and error.gate == "unit-tests"


def test_an_output_file_counts_towards_what_a_command_may_write(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(local_run, "OUTPUT_BYTES", 200_000)
    monkeypatch.setattr(local_run, "POLL_SECONDS", 0.05)
    code = "import sys\nwhile True: sys.stdout.write('x' * 65536)"
    out = tmp_path / "out.json"
    result = run_command((PY, "-c", code), tmp_path, command_env(), 60, tmp_path / "log", out)
    assert result.over_output_limit


def test_a_fault_of_the_machine_is_not_the_fault_of_the_change(tmp_path: Path) -> None:
    missing = run_command((PY, "-c", "pass"), tmp_path / "gone", command_env(), 30, tmp_path / "l")
    assert missing.not_started and not missing.ok
    faults = [
        missing,
        StepResult(-9, "Killed"),
        StepResult(137, "Killed"),
        StepResult(1, "error: No space left on device (os error 28)"),
    ]
    for result in faults:
        error = failure(UNIT_TESTS, result)
        assert error.code is ErrorCode.VALIDATOR_INTERNAL and error.gate == "unit-tests", result
    assert failure(UNIT_TESTS, StepResult(1, "1 test failed")).code is ErrorCode.MINER_UNIT_TESTS
    assert failure(UNIT_TESTS, StepResult(124, "", True)).code is ErrorCode.MINER_TIMEOUT


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX signals")
def test_a_step_killed_from_outside_is_reported_as_an_error_of_the_machine(tmp_path: Path) -> None:
    code = "import os, signal; os.kill(os.getpid(), signal.SIGKILL)"
    step = Step("unit-tests", ((PY, "-c", code),), ErrorCode.MINER_UNIT_TESTS, "unit_tests")
    gates = GateLog()
    with pytest.raises(HarnessError) as error:
        run_sequence([step], tmp_path, command_env(), {"unit_tests": 30}, tmp_path / "logs", gates)
    assert error.value.code is ErrorCode.VALIDATOR_INTERNAL
    assert gates.entries[0]["code"] == "VALIDATOR_INTERNAL"


def test_a_command_stopped_with_its_work_says_it_was_killed(tmp_path: Path) -> None:
    def stop() -> None:
        wait_for(lambda: local_run._running, 20, "the command to start", every=0.05)
        local_run.stop_running()

    code = "import time; time.sleep(30)"
    with ThreadPoolExecutor(max_workers=1) as pool:
        stopping = pool.submit(stop)
        result = run_command((PY, "-c", code), tmp_path, command_env(), 30, tmp_path / "log")
        stopping.result()
    assert result.exit_code == KILLED and not result.timed_out, "whatever the system reported"
    assert machine_fault(result) == "was killed"
    assert not local_run._stopped and not local_run._running
    after = run_command((PY, "-c", "pass"), tmp_path, command_env(), 30, tmp_path / "log")
    assert after.ok, "only the commands that were running were stopped"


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


def test_a_step_writes_its_tree_its_logs_and_the_folders_it_is_given(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[tuple[Path, ...]] = []
    real = local_run.sandbox.command

    def command(
        argv: tuple[str, ...], cwd: Path, env: dict[str, str], access: object, writes: object
    ) -> tuple[list[str], dict[str, str]]:
        asked.append(tuple(writes))  # type: ignore[arg-type]
        return real(argv, cwd, env)

    monkeypatch.setattr(local_run.sandbox, "command", command)
    step = Step("unit-tests", ((PY, "-c", "pass"),), ErrorCode.MINER_UNIT_TESTS, "unit_tests")
    cache, tree = tmp_path / "vitest-cache", tmp_path / "tree"
    tree.mkdir()
    result = run_step(step, tree, command_env(), {"unit_tests": 30}, tmp_path / "logs", (cache,))
    assert result.ok and asked == [(tmp_path / "logs", cache)]
