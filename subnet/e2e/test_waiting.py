"""The one wait the test suites share."""

import threading

import pytest

from e2e.waiting import wait_for


def test_a_wait_returns_the_first_true_answer() -> None:
    answers = iter([None, 0, "", {"round": 4}])
    assert wait_for(lambda: next(answers), 5, "an answer", every=0) == {"round": 4}


def test_a_wait_ends_with_what_it_waited_for() -> None:
    with pytest.raises(TimeoutError, match="Timed out waiting for the round to open"):
        wait_for(lambda: False, 0.05, "the round to open", every=0.01)


def test_only_the_named_errors_count_as_not_yet() -> None:
    asked: list[int] = []

    def starting() -> bool:
        asked.append(len(asked))
        if len(asked) < 3:
            raise ConnectionError("refused")
        return True

    assert wait_for(starting, 5, "the service", every=0, retry_on=(ConnectionError,))
    assert asked == [0, 1, 2]
    asked.clear()
    with pytest.raises(ConnectionError):
        wait_for(starting, 5, "the service", every=0, retry_on=(KeyError,))
    assert asked == [0], "an error that is not named ends the wait at once"
    asked.clear()
    with pytest.raises(ConnectionError):
        wait_for(starting, 5, "the service", every=0)


def test_a_wait_for_a_thread_that_has_ended_fails_at_once() -> None:
    done: list[bool] = []
    ended = threading.Thread(target=lambda: None)
    ended.start()
    ended.join()
    with pytest.raises(RuntimeError, match="The thread ended while waiting for the sim to serve"):
        wait_for(lambda: done, 60, "the sim to serve", every=0.01, worker=ended)

    finished = threading.Thread(target=lambda: done.append(True))
    finished.start()
    finished.join()
    assert wait_for(lambda: done, 60, "its answer", worker=finished) == [True], (
        "what the thread did before it ended still counts"
    )
