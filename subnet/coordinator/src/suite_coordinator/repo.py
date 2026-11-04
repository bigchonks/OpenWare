"""Main lives in a bare repository. Merges and reverts are made in a scratch clone and pushed."""

import shutil
from pathlib import Path

from suite_harness.git import run_git

MINER_PATHS = "tools/"


class MergeRefusedError(RuntimeError):
    pass


def main_commit(repo: Path) -> str:
    return run_git(repo, "rev-parse", "refs/heads/main").strip()


def changed_files(repo: Path, start: str, end: str) -> list[str]:
    output = run_git(repo, "diff", "--name-only", "--no-renames", start, end)
    return [line for line in output.splitlines() if line]


def push_merge(candidate: Path, bare: Path, main: str, message: str, author: str) -> str:
    """Rewrites the candidate commit's message and author, then fast-forwards main to it.

    Refuses any change outside tools/, independently of the scope gate.
    """
    outside = [p for p in changed_files(candidate, main, "HEAD") if not p.startswith(MINER_PATHS)]
    if outside:
        raise MergeRefusedError(f"Changes outside {MINER_PATHS}: {', '.join(outside[:5])}")
    if main_commit(bare) != main:
        raise MergeRefusedError("Main moved while the merge was being checked")
    run_git(
        candidate,
        "commit",
        "--quiet",
        "--amend",
        "--allow-empty",
        f"--author={author}",
        "-m",
        message,
    )
    commit = run_git(candidate, "rev-parse", "HEAD").strip()
    run_git(candidate, "push", "--quiet", str(bare), f"{commit}:refs/heads/main")
    return commit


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
