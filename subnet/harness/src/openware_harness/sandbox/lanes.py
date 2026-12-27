"""How many submissions one machine evaluates at once, and which processor cores each gets."""

import math
import os
import queue
import shutil
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from openware_harness.sandbox.docker import owner_of, remove_owned
from openware_shared.scoring import Limits

TOPOLOGY = Path("/sys/devices/system/cpu")


@dataclass(frozen=True, slots=True)
class Lane:
    number: int
    cores: str
    """The cores its containers run on, as Docker takes them. Empty for any."""

    def work(self, parent: Path) -> Path:
        return parent / f"lane-{self.number}"


def _first_sibling(core: int) -> int:
    """The lowest numbered thread of the core's processor: threads of one share its speed."""
    try:
        listed = (TOPOLOGY / f"cpu{core}/topology/thread_siblings_list").read_text()
        return int(listed.replace("-", ",").split(",")[0])
    except (OSError, ValueError):
        return core


def machine_cores() -> list[int]:
    """The cores this process may use, threads of the same processor side by side."""
    if sys.platform == "win32" or sys.platform == "darwin":
        return list(range(os.cpu_count() or 1))
    return sorted(os.sched_getaffinity(0), key=lambda core: (_first_sibling(core), core))


def machine_memory_mb() -> int:
    if sys.platform == "win32":
        return 0
    return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") // (1024 * 1024)


def parallel_from_env() -> int | None:
    """OPENWARE_PARALLEL: how many submissions to evaluate at once. None when it is not set."""
    value = os.environ.get("OPENWARE_PARALLEL", "").strip()
    if not value:
        return None
    if not value.isdecimal() or int(value) < 1:
        raise SystemExit("OPENWARE_PARALLEL must be a whole number from 1 up")
    return int(value)


def lane_count(limits: Limits, wanted: int | None, cores: int, memory_mb: int) -> int:
    """`wanted`, or as many as have the cores and the memory a sandbox may use."""
    if wanted is not None:
        return wanted
    return max(1, min(cores // math.ceil(limits.cpus), memory_mb // limits.memory_mb))


def core_sets(count: int, each: int, cores: list[int]) -> list[str]:
    """`each` cores of its own for every lane. None are set aside for a single lane, or when the
    machine has too few: the lanes then share them all."""
    if count == 1 or count * each > len(cores):
        return [""] * count
    return [",".join(map(str, cores[n * each : (n + 1) * each])) for n in range(count)]


class Lanes:
    def __init__(self, limits: Limits, wanted: int | None = None) -> None:
        cores = machine_cores()
        self.count = lane_count(limits, wanted, len(cores), machine_memory_mb())
        self._free: queue.PriorityQueue[tuple[int, str]] = queue.PriorityQueue()
        for lane in enumerate(core_sets(self.count, math.ceil(limits.cpus), cores)):
            self._free.put(lane)

    @contextmanager
    def take(self) -> Iterator[Lane]:
        """A free lane, waited for when there is none."""
        number, cores = self._free.get()
        try:
            yield Lane(number, cores)
        finally:
            self._free.put((number, cores))


def stop_lanes(parent: Path) -> None:
    """Removes the containers of every lane that works under `parent`. An evaluation still running
    there ends with a VALIDATOR_DOCKER error at its next step."""
    for work in parent.glob("lane-*"):
        remove_owned(owner_of(work))


def clear_lanes(parent: Path) -> None:
    """Removes what an earlier run left under `parent`, which no evaluation uses now."""
    if parent.is_dir():
        stop_lanes(parent)
        shutil.rmtree(parent)
