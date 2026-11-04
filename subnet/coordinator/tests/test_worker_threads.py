import threading
import time
from typing import cast

from suite_coordinator.service import Coordinator
from suite_coordinator.worker import RoundWorker


def test_the_clock_keeps_ticking_while_an_evaluation_step_blocks() -> None:
    worker = RoundWorker(cast(Coordinator, None))
    ticks: list[float] = []
    release = threading.Event()

    def blocking_advance() -> None:
        release.wait(5)

    worker.tick_clock = lambda: ticks.append(time.monotonic())  # type: ignore[method-assign]
    worker.advance = blocking_advance  # type: ignore[method-assign]
    runner = threading.Thread(target=worker.run, kwargs={"poll_seconds": 0.01}, daemon=True)
    runner.start()
    time.sleep(0.3)
    counted = len(ticks)
    release.set()
    worker.stopping.set()
    runner.join(5)
    assert counted >= 5, "rounds open and close while a screen or merge check runs"
