"""What `miner check` found for a change, so that `miner submit` claims that score and no other."""

import hashlib
import json
from pathlib import Path

from openware_miner.patch import Change

FILE = "checked.json"
KEPT = 50


def _key(change: Change) -> str:
    text = json.dumps([change.manifest["project"], change.manifest["base_commit"], change.patch])
    return hashlib.sha256(text.encode()).hexdigest()


def _read(cache: Path) -> dict[str, float]:
    try:
        found = json.loads((cache / FILE).read_text("utf-8"))
        return {str(key): float(score) for key, score in found.items()}
    except (OSError, ValueError, AttributeError, TypeError):
        return {}


def remember(cache: Path, change: Change, score: float) -> None:
    kept = {key: known for key, known in _read(cache).items() if key != _key(change)}
    kept[_key(change)] = score
    cache.mkdir(parents=True, exist_ok=True)
    text = json.dumps(dict(list(kept.items())[-KEPT:]), indent=1)
    (cache / FILE).write_text(text, encoding="utf-8")


def recall(cache: Path, change: Change) -> float | None:
    """The score the last check of exactly this change gave, or None when it was not checked."""
    return _read(cache).get(_key(change))
