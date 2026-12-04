import os
import subprocess
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from openware_harness.patch import parse_patch


def _git(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(
        ["git", *args], cwd=repo, env=env, capture_output=True, encoding="utf-8", check=True
    )
    return result.stdout


@contextmanager
def _whole_tree_index(repo: Path) -> Iterator[dict[str, str]]:
    """A git environment whose index holds the whole working tree, new files included. The real
    index is untouched."""
    with tempfile.TemporaryDirectory() as scratch:
        env = os.environ | {"GIT_INDEX_FILE": str(Path(scratch) / "index")}
        _git(repo, "read-tree", "HEAD", env=env)
        _git(repo, "add", "--all", ".", env=env)
        yield env


def _patch(repo: Path, base: str, paths: tuple[str, ...], env: dict[str, str]) -> str:
    limit = ["--", *paths] if paths else []
    return _git(repo, "diff", "--cached", "--full-index", "--no-renames", base, *limit, env=env)


def working_tree_patch(repo: Path, base: str, paths: tuple[str, ...] = ()) -> str:
    """Every change in the working tree, new files included, against `base`. The real index is untouched.

    `paths` limits the patch to those paths, such as one project's tool directory.
    """
    with _whole_tree_index(repo) as env:
        return _patch(repo, base, paths, env)


def working_tree_change(repo: Path, base: str, paths: tuple[str, ...]) -> tuple[str, list[str]]:
    """What `working_tree_patch` gives for `paths`, and every path that differs between the
    working tree and `base`, inside `paths` or not. The working tree is read once for both."""
    with _whole_tree_index(repo) as env:
        patch = _patch(repo, base, paths, env)
        names = _git(repo, "diff", "--cached", "--no-renames", "--name-only", "-z", base, env=env)
    return patch, sorted(name for name in names.split("\0") if name)


def merge_base(repo: Path, main: str) -> str:
    return _git(repo, "merge-base", "HEAD", main).strip()


def touched_paths(patch: str) -> list[str]:
    return parse_patch(patch).touched_paths
