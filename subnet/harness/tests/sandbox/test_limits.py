"""The sandbox's own limits, checked against real containers. Run with `pytest -m docker`."""

from pathlib import Path

import pytest

from openware_harness.gates.build import Step, step_failure
from openware_harness.sandbox.docker import Container, Limits
from openware_harness.sandbox.image import ensure_image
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
