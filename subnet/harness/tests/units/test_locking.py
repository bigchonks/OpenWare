"""The exclusive lock says when it has to wait, so a check can show that it is queued."""

import threading
from pathlib import Path

import pytest

from openware_harness.locking import AbandonedError, exclusive, try_exclusive


def test_a_held_lock_calls_waiting_before_it_is_taken(tmp_path: Path) -> None:
    path, waited, order = tmp_path / "checks.lock", threading.Event(), []

    def take() -> None:
        with exclusive(path, waited.set):
            order.append("second")

    with exclusive(path, lambda: order.append("first waited")):
        second = threading.Thread(target=take)
        second.start()
        assert waited.wait(timeout=10)
        order.append("first done")
    second.join(timeout=10)
    assert order == ["first done", "second"]


def test_a_wait_is_given_up_when_abandon_says_so(tmp_path: Path) -> None:
    path, calls = tmp_path / "checks.lock", []
    with (
        exclusive(path),
        pytest.raises(AbandonedError),
        exclusive(path, abandon=lambda: calls.append(1) or len(calls) > 1),
    ):
        pass
    assert len(calls) == 2
    with exclusive(path, abandon=lambda: True):
        pass


def test_a_lock_is_tried_without_waiting(tmp_path: Path) -> None:
    path = tmp_path / "build.lock"
    with exclusive(path), try_exclusive(path) as taken:
        assert not taken
    with try_exclusive(path) as taken, try_exclusive(path) as again:
        assert taken and not again
