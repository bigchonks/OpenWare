from pathlib import Path
from typing import Any

import yaml


def find_root(start: Path | None = None) -> Path:
    """The nearest directory at or above `start` that holds structure.yaml."""
    path = (start or Path.cwd()).resolve()
    for candidate in (path, *path.parents):
        if (candidate / "structure.yaml").is_file():
            return candidate
    raise FileNotFoundError(f"No structure.yaml found at or above {path}")


_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)


def read_yaml(path: Path) -> Any:
    with path.open(encoding="utf-8") as handle:
        return yaml.load(handle, Loader=_LOADER)  # noqa: S506 - a safe loader, in C when available
