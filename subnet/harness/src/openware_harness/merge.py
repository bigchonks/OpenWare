"""Merging a checked candidate into a branch of a bare repository: main on the subnet, staging in
the development sim."""

from pathlib import Path

from openware_harness.git import changed_files, clear_stale_locks, run_git
from openware_harness.patch import SAFE_PATH

MINER_PATHS = "tools/"


class MergeRefusedError(RuntimeError):
    pass


def branch_commit(repo: Path, branch: str = "main") -> str:
    return run_git(repo, "rev-parse", f"refs/heads/{branch}").strip()


def push_merge(
    candidate: Path, bare: Path, head: str, message: str, author: str, branch: str = "main"
) -> str:
    """Rewrites the candidate commit's message and author, then fast-forwards `branch` to it.

    Refuses any change outside tools/ and any unsafe file name, independently of the gates.
    """
    changed = changed_files(candidate, head, "HEAD")
    unsafe = [path for path in changed if not SAFE_PATH.fullmatch(path)]
    if unsafe:
        raise MergeRefusedError(f"Unsafe file names: {', '.join(map(repr, unsafe[:5]))}")
    outside = [path for path in changed if not path.startswith(MINER_PATHS)]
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
    clear_stale_locks(bare)
    run_git(candidate, "push", "--quiet", str(bare), f"{commit}:refs/heads/{branch}")
    return commit
