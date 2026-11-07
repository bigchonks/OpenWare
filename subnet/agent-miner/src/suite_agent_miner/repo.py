"""Git in the miner's clone: set-up, starting a round on its base, undoing changes outside the tool
directory, committing and pushing to the miner's ref. git runs directly, without a shell."""

import os
import re
import subprocess
import sys
import time
from pathlib import Path

REMOTE = "devsim"
WORK_DIR = ".agent-miner"
GIT_SECONDS = 300
# A stalled connection, such as through a tunnel, fails after a minute below 1 KB/s instead of hanging.
NETWORK = ("-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60")
NETWORK_TRIES = 3
RETRY_SECONDS = 5
# The server refused (closed round, another miner's ref, bad token) or git timed out: retrying won't help.
FINAL = re.compile(r"rejected|declined|denied|returned error: 4\d\d|took over")


class GitError(Exception):
    pass


def git(repo: Path, *args: str, check: bool = True) -> str:
    try:
        result = subprocess.run(
            ["git", "-c", "commit.gpgsign=false", *NETWORK, *args],
            cwd=repo,
            env=os.environ | {"GIT_TERMINAL_PROMPT": "0"},
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=GIT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise GitError(f"git {' '.join(args[:2])} took over {GIT_SECONDS} seconds") from error
    if check and result.returncode != 0:
        raise GitError(
            f"git {' '.join(args[:2])} failed: {(result.stderr or result.stdout).strip()}"
        )
    return result.stdout


def configure(repo: Path, git_url: str, token: str) -> None:
    """The sim as the `devsim` remote with the token header, LF line endings so Biome sees the same
    files on every OS, and the miner's work folder kept out of git."""
    git(repo, "config", "core.autocrlf", "false")
    git(repo, "config", "core.eol", "lf")
    if sys.platform == "win32":
        git(repo, "config", "core.longpaths", "true")
    remotes = git(repo, "remote").split()
    git(repo, "remote", "set-url" if REMOTE in remotes else "add", REMOTE, git_url)
    git(repo, "config", f"http.{git_url}.extraHeader", f"Authorization: Bearer {token}")
    exclude = Path(git(repo, "rev-parse", "--git-path", "info/exclude").strip())
    exclude = exclude if exclude.is_absolute() else repo / exclude
    lines = exclude.read_text(encoding="utf-8").splitlines() if exclude.is_file() else []
    if f"{WORK_DIR}/" not in lines:
        exclude.parent.mkdir(parents=True, exist_ok=True)
        exclude.write_text("\n".join([*lines, f"{WORK_DIR}/"]) + "\n", encoding="utf-8")


def changed_paths(repo: Path) -> list[str]:
    """Tracked files that differ from HEAD and untracked files git does not ignore."""
    output = git(repo, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames")
    return sorted({entry[3:] for entry in output.split("\0") if len(entry) > 3})


def has_commit(repo: Path, commit: str) -> bool:
    try:
        git(repo, "cat-file", "-e", f"{commit}^{{commit}}")
    except GitError:
        return False
    return bool(commit)


def remote(repo: Path, *args: str) -> str:
    """A fetch or push. A dropped connection is retried; a refusal from the server is not."""
    for _ in range(NETWORK_TRIES - 1):
        try:
            return git(repo, *args)
        except GitError as error:
            if FINAL.search(str(error)):
                raise
            time.sleep(RETRY_SECONDS)
    return git(repo, *args)


def start_round(repo: Path, base: str, branch: str, label: str, start: str | None = None) -> bool:
    """Fetches staging and checks out `branch` at `start`, or at the round's base. Leftover changes
    from an earlier run are stashed, not deleted. Returns whether a stash was made."""
    remote(repo, "fetch", "-q", REMOTE, "staging")
    stashed = bool(changed_paths(repo))
    if stashed:
        git(
            repo, "stash", "push", "-q", "--include-untracked", "-m", f"agent-miner: before {label}"
        )
    git(repo, "checkout", "-q", "-B", branch, start or base)
    return stashed


def undo_outside(repo: Path, keep: str) -> list[str]:
    """Restores every path outside `keep` to HEAD and removes new files there.

    Only `keep` is committed, so the check sees exactly what will be submitted.
    """
    outside = [p for p in changed_paths(repo) if not p.startswith(f"{keep}/")]
    if outside:
        spec = ("--", ".", f":(exclude){keep}")
        git(repo, "restore", "--source=HEAD", "--staged", "--worktree", *spec)
        git(repo, "clean", "-fdq", *spec)
    return outside


def commit(repo: Path, keep: str, message: str, name: str) -> str | None:
    """Commits the changes under `keep` only. Returns the new commit, or None if nothing changed."""
    git(repo, "add", "-A", "--", keep)
    if not git(repo, "diff", "--cached", "--name-only").strip():
        return None
    identity: list[str] = []
    if not git(repo, "config", "user.email", check=False).strip():
        identity = ["-c", f"user.name={name}", "-c", f"user.email={name}@agent-miner.invalid"]
    git(repo, *identity, "commit", "-q", "--no-verify", "-m", message)
    return git(repo, "rev-parse", "HEAD").strip()


def push(repo: Path, ref: str) -> None:
    remote(repo, "push", "-q", "--force", REMOTE, f"HEAD:{ref}")
