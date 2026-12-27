"""How many evaluations run side by side, and on which cores."""

from dataclasses import replace
from pathlib import Path

import pytest

from openware_harness.sandbox import lanes
from openware_harness.sandbox.lanes import Lanes, core_sets, lane_count, parallel_from_env
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

LIMITS = replace(load_scoring(find_root(Path(__file__))).limits, cpus=4, memory_mb=6144)
GB = 1024


@pytest.mark.parametrize(
    ("cores", "memory_mb", "count"),
    [(16, 64 * GB, 4), (8, 24 * GB, 2), (16, 13 * GB, 2), (4, 8 * GB, 1), (2, 4 * GB, 1)],
)
def test_the_default_is_what_the_machine_has_cores_and_memory_for(
    cores: int, memory_mb: int, count: int
) -> None:
    assert lane_count(LIMITS, None, cores, memory_mb) == count
    assert lane_count(LIMITS, 3, cores, memory_mb) == 3, "a setting decides instead"


def test_each_lane_has_cores_of_its_own_when_there_are_enough() -> None:
    assert core_sets(3, 2, [0, 8, 1, 9, 2, 10, 3]) == ["0,8", "1,9", "2,10"]
    assert core_sets(2, 4, list(range(7))) == ["", ""], "too few: the lanes share them all"
    assert core_sets(1, 4, list(range(8))) == [""]


def test_threads_of_one_processor_go_to_the_same_lane(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for core, siblings in enumerate(("0,2", "1,3", "0,2", "1,3")):
        listed = tmp_path / f"cpu{core}/topology/thread_siblings_list"
        listed.parent.mkdir(parents=True)
        listed.write_text(f"{siblings}\n")
    monkeypatch.setattr(lanes, "TOPOLOGY", tmp_path)
    monkeypatch.setattr(lanes.os, "sched_getaffinity", lambda _pid: {0, 1, 2, 3}, raising=False)
    assert lanes.machine_cores() == [0, 2, 1, 3]


def test_a_lane_is_free_again_after_its_evaluation_even_one_that_raised(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(lanes, "machine_cores", lambda: list(range(8)))
    pool = Lanes(LIMITS, 2)
    with pool.take() as first, pool.take() as second:
        assert (first.cores, second.cores) == ("0,1,2,3", "4,5,6,7")
        assert first.work(Path("w")) != second.work(Path("w"))
    with pytest.raises(OSError, match="broken"), pool.take():
        raise OSError("broken")
    with pool.take() as again:
        assert again == first


def test_the_setting_is_a_whole_number_from_one_up(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENWARE_PARALLEL", raising=False)
    assert parallel_from_env() is None
    monkeypatch.setenv("OPENWARE_PARALLEL", "3")
    assert parallel_from_env() == 3
    for wrong in ("0", "-1", "two", "1.5"):
        monkeypatch.setenv("OPENWARE_PARALLEL", wrong)
        with pytest.raises(SystemExit, match="OPENWARE_PARALLEL"):
            parallel_from_env()
