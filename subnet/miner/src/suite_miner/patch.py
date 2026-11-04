import os
import subprocess
import tempfile
from pathlib import Path


def _git(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(
        ["git", *args], cwd=repo, env=env, capture_output=True, text=True, check=True
    )
    return result.stdout


def working_tree_patch(repo: Path, base: str, paths: tuple[str, ...] = ()) -> str:
    """Every change in the working tree, new files included, against `base`. The real index is untouched.

    `paths` limits the patch to those paths, such as one project's tool directory.
    """
    with tempfile.TemporaryDirectory() as scratch:
        env = os.environ | {"GIT_INDEX_FILE": str(Path(scratch) / "index")}
        _git(repo, "read-tree", "HEAD", env=env)
        _git(repo, "add", "--all", ".", env=env)
        limit = ["--", *paths] if paths else []
        return _git(repo, "diff", "--cached", "--full-index", "--no-renames", base, *limit, env=env)


def merge_base(repo: Path, main: str) -> str:
    return _git(repo, "merge-base", "HEAD", main).strip()
