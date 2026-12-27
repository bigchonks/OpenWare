"""The sandbox's own limits, checked against real containers. Run with `pytest -m docker`."""

import subprocess
import threading
import time
from pathlib import Path

import pytest

from openware_harness.gates.build import Step, step_failure
from openware_harness.sandbox.docker import Container, Limits, owner_of
from openware_harness.sandbox.image import ensure_image
from openware_harness.sandbox.lanes import machine_cores, stop_lanes
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import find_root

pytestmark = pytest.mark.docker
ROOT = find_root(Path(__file__))
STEP = Step("unit-tests", (), ErrorCode.MINER_UNIT_TESTS, "unit_tests")


@pytest.fixture(scope="module")
def image() -> str:
    return ensure_image(ROOT)


def box(image: str, memory_mb: int = 512, disk_mb: int = 64) -> Container:
    return Container(image, Limits(memory_mb, disk_mb, 1, 128), tmpfs=[("/w/tree", disk_mb)])


def test_a_hanging_step_is_stopped_and_counts_as_a_timeout(image: str) -> None:
    with box(image) as container:
        result = container.run("while true; do :; done", timeout=3)
    assert result.timed_out
    assert step_failure(STEP, result).code is ErrorCode.MINER_TIMEOUT


def test_memory_is_capped(image: str) -> None:
    with box(image, memory_mb=256) as container:
        result = container.run("node -e 'const a = []; for (;;) a.push(Buffer.alloc(16e6, 1))'", 60)
    assert not result.ok
    assert step_failure(STEP, result).code is ErrorCode.MINER_RESOURCE_LIMIT


def test_a_container_uses_only_the_cores_set_aside_for_it(image: str) -> None:
    core = str(machine_cores()[-1])
    with Container(image, Limits(512, 64, 1, 128, core), tmpfs=[("/w/tree", 64)]) as container:
        assert container.run("cat /sys/fs/cgroup/cpuset.cpus.effective", 30).output.strip() == core


def test_output_of_the_container_itself_is_kept_nowhere(image: str) -> None:
    with box(image) as container:
        assert container.run("head -c 5M /dev/zero > /proc/1/fd/1", 30).ok
        kept = subprocess.run(
            ["docker", "inspect", "--format", "{{.HostConfig.LogConfig.Type}}:{{.LogPath}}", container.name],
            capture_output=True, text=True, check=True,
        )  # fmt: skip
    assert kept.stdout.strip() == "none:"


def test_stopping_the_lanes_ends_a_step_that_is_running_in_one(image: str, tmp_path: Path) -> None:
    owner = owner_of(tmp_path / "lane-0")
    (tmp_path / "lane-0").mkdir()
    threading.Timer(3, stop_lanes, (tmp_path,)).start()
    started = time.monotonic()
    with Container(image, Limits(512, 64, 1, 128), tmpfs=[("/w/tree", 64)], owner=owner) as box:
        try:
            assert not box.run("sleep 120", 120).ok
        except HarnessError as error:
            assert error.code is ErrorCode.VALIDATOR_DOCKER
    assert time.monotonic() - started < 60


def test_disk_is_capped(image: str) -> None:
    with box(image, disk_mb=32) as container:
        result = container.run("head -c 100M /dev/zero > /w/tree/fill", 60)
        size = container.run("du -sm /w/tree | cut -f1", 30).output.strip()
    assert not result.ok and int(size) <= 32
    assert step_failure(STEP, result).code is ErrorCode.MINER_RESOURCE_LIMIT


def test_the_root_filesystem_is_read_only_and_there_is_no_network(image: str) -> None:
    with box(image) as container:
        assert not container.run("touch /opt/written", 30).ok
        assert not container.run("curl -fsS --max-time 5 https://example.com", 30).ok
        assert container.run("id -u", 30).output.strip() != "0"


def test_outputs_over_the_limit_are_refused(image: str) -> None:
    with box(image) as container:
        container.run("head -c 2M /dev/urandom > /w/big", 30)
        with pytest.raises(HarnessError) as error:
            container.read_tree(["big"], limit=1_000_000)
    assert error.value.code is ErrorCode.MINER_RESOURCE_LIMIT


def test_a_killed_child_process_counts_as_a_memory_failure(image: str) -> None:
    script = (
        "node -e 'const a = []; for (;;) a.push(Buffer.alloc(16e6, 1))' || echo survived; exit 1"
    )
    with box(image, memory_mb=256) as container:
        result = container.run(script, 60)
    assert result.oom_killed and "survived" in result.output
    assert step_failure(STEP, result).code is ErrorCode.MINER_RESOURCE_LIMIT
