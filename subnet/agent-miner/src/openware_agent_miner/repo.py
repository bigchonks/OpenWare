"""Git in the miner's clone: set-up, starting a round on its base, moving work onto a newer base,
undoing changes outside the tool directory, committing and pushing to the miner's ref. git runs
directly, without a shell."""

import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

from openware_agent_miner.files import write_whole

REMOTE = "devsim"
SUBNET_REMOTE = "openware"
"""The public subnet's repository; its miners start from main."""
BRANCH_CONFIG = "agent-miner.source"
"""The git setting that names the remote and branch a clone's rounds start from."""
WORK_DIR = ".agent-miner"
TOKEN_CONFIG = "agent-miner.config"  # noqa: S105 - a file name, not a token
"""The file in the git folder that holds the token header."""
GIT_SECONDS = 300
# A stalled connection, such as through a tunnel, fails after a minute below 1 KB/s instead of hanging.
NETWORK = ("-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60")
NETWORK_TRIES = 3
RETRY_SECONDS = 5
# The server refused (closed round, another miner's ref, bad token) or git timed out: retrying won't help.
FINAL = re.compile(r"rejected|declined|denied|returned error: 4\d\d|took over")
# Copies of the clone share its refs and stash, so fetches, stashes and new copies take turns.
_SHARED = threading.Lock()


class GitError(Exception):
    pass


class RefusedError(GitError):
    """The server will not take this, now or on another try in the same round."""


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
    """The sim as the `devsim` remote with the token header, for work that starts from staging."""
    _set_up(repo, REMOTE, "staging", git_url)
    _keep_token(repo, git_url, token)


def configure_public(repo: Path, git_url: str) -> None:
    """The public repository as the `openware` remote, for work that starts from main."""
    _set_up(repo, SUBNET_REMOTE, "main", git_url)


def source(repo: Path) -> tuple[str, str]:
    """The remote and the branch the clone's rounds start from."""
    kept = git(repo, "config", "--get", BRANCH_CONFIG, check=False).split()
    return (kept[0], kept[1]) if len(kept) == 2 else (REMOTE, "staging")


def _set_up(repo: Path, name: str, branch: str, git_url: str) -> None:
    """The remote, LF line endings so Biome sees the same files on every OS, and the miner's work
    folder kept out of git."""
    git(repo, "config", "core.autocrlf", "false")
    git(repo, "config", "core.eol", "lf")
    if sys.platform == "win32":
        git(repo, "config", "core.longpaths", "true")
    remotes = git(repo, "remote").split()
    git(repo, "remote", "set-url" if name in remotes else "add", name, git_url)
    git(repo, "config", BRANCH_CONFIG, f"{name} {branch}")
    exclude = Path(git(repo, "rev-parse", "--git-path", "info/exclude").strip())
    exclude = exclude if exclude.is_absolute() else repo / exclude
    lines = exclude.read_text(encoding="utf-8").splitlines() if exclude.is_file() else []
    if f"{WORK_DIR}/" not in lines:
        exclude.parent.mkdir(parents=True, exist_ok=True)
        exclude.write_text("\n".join([*lines, f"{WORK_DIR}/"]) + "\n", encoding="utf-8")


def _quoted(value: str) -> str:
    """`value` as git writes a quoted string in a config file."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'


def _keep_token(repo: Path, git_url: str, token: str) -> None:
    """Puts the token header for the sim's address in a file of its own that the repository's
    config includes and only the user can read, so the token is in no command line. The header
    an earlier version wrote into the config itself is taken out."""
    folder = Path(git(repo, "rev-parse", "--git-common-dir").strip())
    header = f"Authorization: Bearer {token}"
    write_whole(
        (folder if folder.is_absolute() else repo / folder) / TOKEN_CONFIG,
        f"[http {_quoted(git_url)}]\n\textraHeader = {_quoted(header)}\n",
    )
    git(repo, "config", "--local", "--unset-all", f"http.{git_url}.extraHeader", check=False)
    included = git(repo, "config", "--local", "--get-all", "include.path", check=False)
    if TOKEN_CONFIG not in included.splitlines():
        git(repo, "config", "--local", "--add", "include.path", TOKEN_CONFIG)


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


def is_final(error: GitError) -> bool:
    """Whether the server refused or git timed out, so that trying again at once cannot help."""
    return isinstance(error, RefusedError) or FINAL.search(str(error)) is not None


def remote(repo: Path, *args: str, tries: int = NETWORK_TRIES) -> str:
    """A fetch or push. A dropped connection is retried, up to `tries` attempts in all; a refusal
    from the server is not."""
    for _ in range(tries - 1):
        try:
            return git(repo, *args)
        except GitError as error:
            if is_final(error):
                raise
            time.sleep(RETRY_SECONDS)
    return git(repo, *args)


def clear_index(repo: Path) -> None:
    """Puts git's index back to HEAD and leaves every change in the tree. An agent can leave a file
    in the index as intent-to-add (`git add -N`), which `git stash` cannot save; the miner never
    relies on what is staged, as it commits the tool directory with its own `git add`."""
    git(repo, "reset", "-q")


def fetch(repo: Path) -> None:
    """Fetches the branch rounds start from, so the newest round's base is here."""
    with _SHARED:
        remote(repo, "fetch", "-q", *source(repo))


def holds_work_on(repo: Path, base: str, keep: str, branch: str | None, pushed: str | None) -> bool:
    """Whether the tree is the miner's work on `base`: on `branch` (when the clone has one), with
    commits since `base` only under `keep`, and holding `pushed`, the last commit pushed on it."""
    current = git(repo, "symbolic-ref", "-q", "--short", "HEAD", check=False).strip()
    if branch is not None and current != branch:
        return False
    try:
        for commit in (base, *([pushed] if pushed else [])):
            git(repo, "merge-base", "--is-ancestor", commit, "HEAD")
    except GitError:
        return False
    changed = git(repo, "diff", "--name-only", "--no-renames", base, "HEAD").splitlines()
    return all(path.startswith(f"{keep}/") for path in changed if path)


def folder_tree(repo: Path, commit: str, folder: str) -> str | None:
    """The tree id of `folder` at `commit`; None when it has no such folder."""
    found = git(repo, "rev-parse", "-q", "--verify", f"{commit}:{folder}", check=False).strip()
    return found or None


def has_patch(repo: Path, patch: str) -> bool:
    """Whether the tree has all of `patch` already: it could be taken out again."""
    found = repo / WORK_DIR / "merged.patch"
    found.parent.mkdir(exist_ok=True)
    found.write_bytes(patch.encode("utf-8"))
    try:
        git(repo, "apply", "--reverse", "--check", str(found))
    except GitError:
        return False
    return True


def move_work(repo: Path, base: str, branch: str | None, label: str, patch: str, keep: str) -> bool:
    """Checks out `base`, already fetched, and applies `patch`, the work under `keep` from an
    earlier base, three-way where it does not apply as it is. Returns False when it conflicts: the
    tree is then at `base` without the work, which stays in the stash."""
    with _SHARED:
        clear_index(repo)
        stashed = bool(changed_paths(repo))
        if stashed:
            message = f"agent-miner: before {label}"
            git(repo, "stash", "push", "-q", "--include-untracked", "-m", message)
        git(repo, "checkout", "-q", *(("-B", branch) if branch else ("--detach",)), base)
        if not patch.strip():
            return True
        moved = repo / WORK_DIR / "moved.patch"
        moved.parent.mkdir(exist_ok=True)
        moved.write_bytes(patch.encode("utf-8"))
        try:
            git(repo, "apply", "--3way", str(moved))
        except GitError:
            git(repo, "reset", "-q", "--hard")
            git(repo, "clean", "-fdq", "--", keep)
            return False
        git(repo, "reset", "-q")
        if stashed:
            git(repo, "stash", "drop", "-q")
        return True


def start_round(
    repo: Path, base: str, branch: str | None, label: str, start: str | None = None
) -> bool:
    """Fetches the newest code and checks out `branch` at `start`, or at the round's base; with no branch,
    as in a project's copy, the commit itself. Leftover changes from an earlier run are stashed,
    not deleted. Returns whether a stash was made."""
    with _SHARED:
        remote(repo, "fetch", "-q", *source(repo))
        clear_index(repo)
        stashed = bool(changed_paths(repo))
        if stashed:
            message = f"agent-miner: before {label}"
            git(repo, "stash", "push", "-q", "--include-untracked", "-m", message)
        target = ("-B", branch) if branch else ("--detach",)
        git(repo, "checkout", "-q", *target, start or base)
    return stashed


def work_copy(repo: Path, path: Path) -> None:
    """A git worktree of the clone at `path`, for a project worked on beside others. It shares the
    clone's history and settings, and is made once and kept between rounds; start_round checks out
    the round's commit in it."""
    with _SHARED:
        git(repo, "worktree", "prune")
        if (path / ".git").is_file():
            return
        if path.exists() and any(path.iterdir()):
            raise GitError(
                f"{path} is not a copy of the clone; delete it and the miner makes it again"
            )
        path.parent.mkdir(parents=True, exist_ok=True)
        git(repo, "worktree", "add", "-q", "--detach", str(path))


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


def discard(repo: Path, folder: str) -> None:
    """Puts `folder` back as it was at HEAD, the last commit pushed or the round's start: changes
    are thrown away and new files removed."""
    git(repo, "restore", "--source=HEAD", "--staged", "--worktree", "--", folder)
    git(repo, "clean", "-fdq", "--", folder)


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


def head(repo: Path) -> str:
    return git(repo, "rev-parse", "HEAD").strip()


def push(repo: Path, ref: str, commit: str = "HEAD", *, tries: int = NETWORK_TRIES) -> None:
    remote(repo, "push", "-q", "--force", REMOTE, f"{commit}:{ref}", tries=tries)
