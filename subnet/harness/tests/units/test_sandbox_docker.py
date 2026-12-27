"""The sandbox's handling of the Docker command line, against a stand-in `docker` program. The
limits themselves are checked against real containers in tests/sandbox."""

import io
import json
import os
import sys
import time
from pathlib import Path

import pytest

from openware_harness.sandbox import docker as sandbox
from openware_harness.sandbox import image
from openware_harness.sandbox.docker import (
    LIFETIME_SECONDS,
    OUTPUT_LIMIT,
    TAIL_BYTES,
    Container,
    Limits,
    owner_of,
    remove_owned,
    run_bounded,
)
from openware_shared.errors import ErrorCode, HarnessError

pytestmark = pytest.mark.skipif(sys.platform == "win32", reason="the sandbox runs on Linux only")
PY = sys.executable
STAND_IN = """#!{python}
import json, os, sys
from pathlib import Path

here = Path(__file__).parent
args = sys.argv[1:]
with (here / "calls.jsonl").open("a") as calls:
    calls.write(json.dumps(args) + "\\n")
state = json.loads((here / "state.json").read_text())
if args[0] == "exec":
    rest = args[1:]
    while rest[0].startswith("--"):
        rest = rest[2:]
    program = rest[1:]
    if program[0] == "cat":
        print("oom_kill", state["oom_kill"])
    else:
        os.execvp(program[0], program)
elif args[0] == "inspect":
    print("true" if state["running"] else "false")
elif "--quiet" in args:
    print("\\n".join(state[args[0]]))
"""


class Docker:
    """A `docker` on PATH that runs exec'd scripts on this machine and records every call."""

    def __init__(self, folder: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.folder = folder
        folder.mkdir()
        program = folder / "docker"
        program.write_text(STAND_IN.format(python=PY))
        program.chmod(0o755)
        self.state(running=True)
        monkeypatch.setenv("PATH", f"{folder}{os.pathsep}{os.environ['PATH']}")

    def state(self, **values: object) -> None:
        defaults = {"running": True, "oom_kill": 0, "ps": [], "network": []}
        (self.folder / "state.json").write_text(json.dumps(defaults | values))

    @property
    def calls(self) -> list[list[str]]:
        log = self.folder / "calls.jsonl"
        return [json.loads(line) for line in log.read_text().splitlines()] if log.is_file() else []


@pytest.fixture
def docker(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Docker:
    return Docker(tmp_path / "bin", monkeypatch)


def box(owner: str = "") -> Container:
    return Container("image", Limits(512, 64, 1, 128), owner=owner).start()


def labels(call: list[str]) -> list[str]:
    return [call[index + 1] for index, arg in enumerate(call) if arg == "--label"]


def test_a_container_runs_on_the_cores_set_aside_for_it(docker: Docker) -> None:
    Container("image", Limits(512, 64, 2, 128, "4,5")).start()
    box()
    pinned, free = (call for call in docker.calls if call[0] == "run")
    assert pinned[pinned.index("--cpuset-cpus") + 1] == "4,5" and "--cpuset-cpus" not in free


def test_docker_keeps_nothing_of_what_a_container_prints(docker: Docker) -> None:
    box()
    [started] = (call for call in docker.calls if call[0] == "run")
    assert started[started.index("--log-driver") + 1] == "none"


def test_only_the_end_of_each_stream_is_kept() -> None:
    data = b"x" * (3 * TAIL_BYTES) + b"the end"
    tail = sandbox._Tail(io.BytesIO(data))
    tail.join()
    assert bytes(tail.kept) == data[-TAIL_BYTES:] and tail.cut


def test_a_command_that_prints_a_lot_returns_the_end_of_its_output() -> None:
    code = "import sys; sys.stdout.write('é' * 2_000_000); sys.stderr.write('the problem')"
    finished = run_bounded([PY, "-c", code], 60, lambda: None)
    assert finished is not None
    exit_code, output = finished
    assert exit_code == 0 and output.startswith("...\n") and output.endswith("the problem")
    assert len(output) == OUTPUT_LIMIT + 4
    assert run_bounded([PY, "-c", "print('short'); raise SystemExit(3)"], 60, lambda: None) == (
        3,
        "short\n",
    )


def test_a_command_that_prints_without_end_is_stopped_at_its_time_limit() -> None:
    stopped: list[bool] = []
    code = "import sys\nwhile True: sys.stdout.write('x' * 65536)"
    started = time.monotonic()
    assert run_bounded([PY, "-c", code], 1, lambda: stopped.append(True)) is None
    assert stopped == [True] and time.monotonic() - started < 20


def test_a_program_that_is_missing_is_a_fault_of_docker(tmp_path: Path) -> None:
    with pytest.raises(HarnessError) as error:
        run_bounded([str(tmp_path / "no-docker"), "exec"], 5, lambda: None)
    assert error.value.code is ErrorCode.VALIDATOR_DOCKER


def test_a_container_ends_by_itself_and_carries_its_owner(docker: Docker, tmp_path: Path) -> None:
    owner = owner_of(tmp_path / "work")
    box(owner=owner)
    box()
    owned, plain = docker.calls
    assert owned[0] == "run" and owned[-3:] == ["image", "sleep", str(LIFETIME_SECONDS)]
    assert labels(owned) == ["openware-harness=1", f"openware-owner={owner}"]
    assert labels(plain) == ["openware-harness=1"]
    assert owner == owner_of(tmp_path / "work") != owner_of(tmp_path / "other")


def test_a_failed_step_is_the_scripts_while_the_container_runs(docker: Docker) -> None:
    container = box()
    passed = container.run("echo built", 30)
    assert passed.ok and passed.output == "built\n"
    failed = container.run("echo broken >&2; exit 3", 30)
    assert (failed.exit_code, failed.output, failed.timed_out) == (3, "broken\n", False)


def test_a_failed_step_in_a_container_that_is_gone_is_a_fault_of_docker(docker: Docker) -> None:
    container = box()
    docker.state(running=False)
    with pytest.raises(HarnessError, match="stopped while a step ran") as error:
        container.run("echo 'Error response from daemon' >&2; exit 1", 30)
    assert error.value.code is ErrorCode.VALIDATOR_DOCKER
    assert container.run("true", 30).ok, "a step that passed needs no second look"


def test_a_step_killed_with_its_container_is_the_steps_failure(docker: Docker) -> None:
    container = box()
    docker.state(running=False)
    killed = container.run("exit 137", 30)
    assert killed.exit_code == 137 and killed.out_of_memory and not killed.ok
    assert not container.started and ["rm", "--force", container.name] in docker.calls


def test_a_step_over_its_time_ends_the_container_for_later_steps(docker: Docker) -> None:
    container = box()
    result = container.run("exec sleep 30", 0.5)
    assert result.timed_out and result.exit_code == 124 and not container.started
    assert ["rm", "--force", container.name] in docker.calls
    with pytest.raises(HarnessError, match="is not running") as error:
        container.run("true", 30)
    assert error.value.code is ErrorCode.VALIDATOR_INTERNAL


def test_what_a_killed_harness_left_is_removed_containers_first(docker: Docker) -> None:
    docker.state(ps=["c1", "c2"], network=["n1"])
    remove_owned("abc")
    label = "label=openware-owner=abc"
    assert docker.calls == [
        ["ps", "--all", "--quiet", "--filter", label],
        ["rm", "--force", "c1", "c2"],
        ["network", "ls", "--quiet", "--filter", label],
        ["network", "rm", "n1"],
    ]


def test_nothing_is_removed_when_nothing_was_left(docker: Docker) -> None:
    remove_owned("abc")
    assert [call[0] for call in docker.calls] == ["ps", "network"]


def test_removing_leftovers_needs_no_docker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("PATH", str(tmp_path))
    remove_owned("abc")


def test_only_the_newest_sandbox_images_stay_after_one_is_built(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    made = {
        "old": "2026-01-01T10:00:00.5+01:00",
        "in-use": "2026-01-02T10:00:00.123456789+01:00",
        "main": "2026-03-01T10:00:00Z",
        "tree": "2026-03-02T08:00:00+01:00",
        "new": "2026-03-03T10:00:00Z",
    }
    calls: list[tuple[str, ...]] = []

    def docker(*args: str, **_: object) -> str:
        calls.append(args)
        if args[:2] == ("image", "ls"):
            return "\n".join(["<none>", *made])
        if args[:2] == ("image", "inspect"):
            return "\n".join(made[tag.split(":")[1]] for tag in args[4:])
        if args[-1] == "openware-harness:in-use":
            raise HarnessError(ErrorCode.VALIDATOR_DOCKER, "image is being used by a container")
        del made[args[-1].split(":")[1]]
        return ""

    monkeypatch.setattr(image, "docker", docker)
    assert image.prune_images("openware-harness:new") == ["openware-harness:old"]
    assert set(made) == {"in-use", "main", "tree", "new"}
    assert ("image", "rm", "openware-harness:in-use") in calls, "Docker keeps one that is in use"

    calls.clear()
    del made["in-use"]
    assert image.prune_images("openware-harness:new") == [] and len(calls) == 1, "three may stay"
    made.update(a="not a time", b="2026-01-01T00:00:00Z")
    assert image.prune_images("openware-harness:new") == [], "nothing goes on a guess"
    assert set(made) == {"main", "tree", "new", "a", "b"}
