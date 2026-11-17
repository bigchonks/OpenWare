"""State files written so that a crash leaves the old contents or the new, never part of either."""

import os
from pathlib import Path


def write_atomic(path: Path, text: str) -> None:
    """Replaces `path` with `text` in one step.

    The text reaches the disk under a temporary name in the same directory and is then renamed
    over `path`, so a kill or power loss at any moment leaves a whole file. One writer per path.
    """
    temporary = path.with_name(f"{path.name}.tmp")
    try:
        with temporary.open("w", encoding="utf-8", newline="") as out:
            out.write(text)
            out.flush()
            os.fsync(out.fileno())
        temporary.replace(path)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise
