"""Writing the miner's own small files so that a reader never finds one half written."""

import os
import sys
import tempfile
import time
from contextlib import suppress
from pathlib import Path

REPLACE_SECONDS = 2.0
"""How long a replace is tried again on Windows, where it fails while another process has the
file open, as the miner and an agent's own check both read the miner's state."""


def write_whole(path: Path, text: str) -> None:
    """Puts `text` in `path` in one step: a reader finds the old file or the new one, and a write
    cut short, as by a full disk or a killed process, leaves the old one. The file is made for
    its owner only."""
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    temporary = Path(name)
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as file:
            file.write(text)
        _replace(temporary, path)
    except BaseException:
        with suppress(OSError):
            temporary.unlink()
        raise


def _replace(source: Path, target: Path) -> None:
    deadline = time.monotonic() + REPLACE_SECONDS
    while True:
        try:
            source.replace(target)
            return
        except PermissionError:
            if sys.platform != "win32" or time.monotonic() >= deadline:
                raise
            time.sleep(0.05)
