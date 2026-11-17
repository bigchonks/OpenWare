"""Waiting, in a test, for what another process or thread is doing."""

import threading
import time
from collections.abc import Callable
from typing import Any


def wait_for(
    check: Callable[..., Any],
    timeout: float,
    what: str,
    every: float = 2,
    retry_on: tuple[type[BaseException], ...] = (),
    worker: threading.Thread | None = None,
) -> Any:
    """Asks `check` every `every` seconds until its answer is true, and returns that answer.

    An exception named in `retry_on` counts as not yet; any other ends the wait at once. The wait
    fails after `timeout` seconds, and as soon as `worker`, the thread whose work is waited for,
    has ended without it."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        ended = worker is not None and not worker.is_alive()
        try:
            value = check()
        except retry_on:
            value = None
        if value:
            return value
        if ended:
            raise RuntimeError(f"The thread ended while waiting for {what}")
        time.sleep(every)
    raise TimeoutError(f"Timed out waiting for {what}")
