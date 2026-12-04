import sys
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import IO

POLL_SECONDS = 0.5


class AbandonedError(Exception):
    """The wait for a lock was given up, as `abandon` asked."""


def _try_lock(handle: IO[str]) -> bool:
    if sys.platform == "win32":
        import msvcrt  # noqa: PLC0415

        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return False
        return True
    import fcntl  # noqa: PLC0415

    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return False
    return True


def _lock(handle: IO[str], abandon: Callable[[], bool] | None) -> None:
    if sys.platform != "win32" and abandon is None:
        import fcntl  # noqa: PLC0415

        fcntl.flock(handle, fcntl.LOCK_EX)
        return
    while not _try_lock(handle):
        if abandon is not None and abandon():
            raise AbandonedError
        time.sleep(POLL_SECONDS)


@contextmanager
def exclusive(
    path: Path,
    waiting: Callable[[], None] | None = None,
    abandon: Callable[[], bool] | None = None,
) -> Iterator[None]:
    """Holds an exclusive lock on `path` across threads and processes, on Windows too. `waiting`
    is called once if another holder has it, before waiting for it; the wait raises
    AbandonedError as soon as `abandon` returns true."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+") as handle:
        if not _try_lock(handle):
            if waiting is not None:
                waiting()
            _lock(handle, abandon)
        yield


@contextmanager
def try_exclusive(path: Path) -> Iterator[bool]:
    """Takes the lock on `path` only if no one holds it, and gives whether it did."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+") as handle:
        yield _try_lock(handle)
