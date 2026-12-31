import re
import subprocess
from pathlib import Path
from typing import IO, Any

import yaml


def find_root(start: Path | None = None) -> Path:
    """The nearest directory at or above `start` that holds structure.yaml."""
    path = (start or Path.cwd()).resolve()
    for candidate in (path, *path.parents):
        if (candidate / "structure.yaml").is_file():
            return candidate
    raise FileNotFoundError(f"No structure.yaml found at or above {path}")


class _Loader(getattr(yaml, "CSafeLoader", yaml.SafeLoader)):  # type: ignore[misc]
    """A safe loader, in C when available, that reads true and false alone as such, as YAML 1.2 and
    the readers in TypeScript do. The one PyYAML comes with takes on, off, yes and no for them too,
    which a spec has as the names of arguments."""


_Loader.yaml_implicit_resolvers = {
    letter: [(tag, pattern) for tag, pattern in resolvers if tag != "tag:yaml.org,2002:bool"]
    for letter, resolvers in _Loader.yaml_implicit_resolvers.items()
}
_Loader.add_implicit_resolver(
    "tag:yaml.org,2002:bool", re.compile(r"^(?:true|True|TRUE|false|False|FALSE)$"), list("tTfF")
)


def parse_yaml(text: str | IO[str]) -> Any:
    return yaml.load(text, Loader=_Loader)  # noqa: S506 - a safe loader


def read_yaml(path: Path) -> Any:
    with path.open(encoding="utf-8") as handle:
        return parse_yaml(handle)


def working_tree_files(root: Path) -> list[str]:
    """Tracked files and untracked files git does not ignore, so ignored files such as .env stay out."""
    output = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=root, capture_output=True, text=True, check=True,
    ).stdout  # fmt: skip
    return [p for p in output.split("\0") if p and (root / p).is_file()]
