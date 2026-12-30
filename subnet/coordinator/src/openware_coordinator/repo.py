"""Main lives in a bare repository. Merges and reverts are made in a scratch clone and pushed."""

import re
import shutil
from contextlib import suppress
from pathlib import Path

from openware_harness.git import clear_stale_locks, run_git

COMMIT = re.compile(r"[0-9a-f]{40}")


def main_commit(repo: Path) -> str:
    """Main's commit, read from its file: the API asks for it in most requests, and starting git
    for each would let anyone keep the server busy. Git answers when main is packed away."""
    with suppress(OSError):
        commit = (repo / "refs/heads/main").read_text().strip()
        if COMMIT.fullmatch(commit):
            return commit
    return run_git(repo, "rev-parse", "refs/heads/main").strip()


def revert(bare: Path, commit: str, scratch: Path, message: str) -> str:
    if scratch.exists():
        shutil.rmtree(scratch)
    scratch.parent.mkdir(parents=True, exist_ok=True)
    run_git(scratch.parent, "clone", "--quiet", str(bare), scratch.name)
    run_git(scratch, "revert", "--no-edit", commit)
    run_git(scratch, "commit", "--quiet", "--amend", "-m", message)
    head = run_git(scratch, "rev-parse", "HEAD").strip()
    clear_stale_locks(bare)
    run_git(scratch, "push", "--quiet", "origin", "HEAD:refs/heads/main")
    shutil.rmtree(scratch)
    return head
