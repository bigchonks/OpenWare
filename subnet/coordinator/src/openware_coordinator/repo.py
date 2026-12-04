"""Main lives in a bare repository. Merges and reverts are made in a scratch clone and pushed."""

import shutil
from pathlib import Path

from openware_harness.git import run_git


def main_commit(repo: Path) -> str:
    return run_git(repo, "rev-parse", "refs/heads/main").strip()


def revert(bare: Path, commit: str, scratch: Path, message: str) -> str:
    if scratch.exists():
        shutil.rmtree(scratch)
    scratch.parent.mkdir(parents=True, exist_ok=True)
    run_git(scratch.parent, "clone", "--quiet", str(bare), scratch.name)
    run_git(scratch, "revert", "--no-edit", commit)
    run_git(scratch, "commit", "--quiet", "--amend", "-m", message)
    head = run_git(scratch, "rev-parse", "HEAD").strip()
    run_git(scratch, "push", "--quiet", "origin", "HEAD:refs/heads/main")
    shutil.rmtree(scratch)
    return head
