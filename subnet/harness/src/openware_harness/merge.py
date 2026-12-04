"""Merging a checked candidate into a branch of a bare repository: main on the subnet, staging in
the development sim."""

from pathlib import Path

from openware_harness.git import run_git

MINER_PATHS = "tools/"


class MergeRefusedError(RuntimeError):
    pass


def branch_commit(repo: Path, branch: str = "main") -> str:
    return run_git(repo, "rev-parse", f"refs/heads/{branch}").strip()


def changed_files(repo: Path, start: str, end: str) -> list[str]:
    output = run_git(repo, "diff", "--name-only", "--no-renames", start, end)
    return [line for line in output.splitlines() if line]


def push_merge(
    candidate: Path, bare: Path, head: str, message: str, author: str, branch: str = "main"
) -> str:
    """Rewrites the candidate commit's message and author, then fast-forwards `branch` to it.

    Refuses any change outside tools/, independently of the scope gate.
    """
    outside = [p for p in changed_files(candidate, head, "HEAD") if not p.startswith(MINER_PATHS)]
    if outside:
        raise MergeRefusedError(f"Changes outside {MINER_PATHS}: {', '.join(outside[:5])}")
    if branch_commit(bare, branch) != head:
        raise MergeRefusedError(f"{branch} moved while the merge was being checked")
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
    run_git(candidate, "push", "--quiet", str(bare), f"{commit}:refs/heads/{branch}")
    return commit
