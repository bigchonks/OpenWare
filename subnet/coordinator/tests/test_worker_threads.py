import threading
import time
from pathlib import Path
from typing import cast

from openware_chain.keys import dev_keys, verify
from openware_coordinator.db import migrate, session_factory
from openware_coordinator.ledger_store import append, records
from openware_coordinator.service import Coordinator
from openware_coordinator.worker import RoundWorker
from openware_shared.ledger import chain_problems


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


def test_a_second_ledger_writer_waits_for_the_first_to_commit(tmp_path: Path) -> None:
    """The round worker writes several records in one transaction while the owner sets a control."""
    url = f"sqlite:///{tmp_path / 'ledger.db'}"
    migrate(url)
    sessions = session_factory(url)
    keys = dev_keys("//Coordinator")
    first_written, finish = threading.Event(), threading.Event()
    control_seq: list[int] = []

    def finalize() -> None:
        with sessions.begin() as session:
            append(session, keys, "submission", 1, {"submission_id": "s"})
            first_written.set()
            finish.wait(5)
            append(session, keys, "round", 1, {})

    def set_control() -> None:
        with sessions.begin() as session:
            control_seq.append(append(session, keys, "control", 1, {"action": "pause"}).seq)

    worker = threading.Thread(target=finalize, daemon=True)
    worker.start()
    assert first_written.wait(5)
    owner = threading.Thread(target=set_control, daemon=True)
    owner.start()
    owner.join(0.3)
    assert control_seq == [], "the control waits while the round's transaction is open"
    finish.set()
    worker.join(5)
    owner.join(5)
    assert control_seq == [2]
    with sessions() as session:
        chain = records(session)
    assert [r.kind for r in chain] == ["submission", "round", "control"]
    assert chain_problems(chain, keys.hotkey_ss58, verify) == []
