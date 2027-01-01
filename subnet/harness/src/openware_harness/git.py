import os
import re
import shutil
import subprocess
import time
from contextlib import suppress
from pathlib import Path

from openware_shared.errors import ErrorCode, HarnessError

_SAFE_CONFIG = [
    "-c", "core.hooksPath=/dev/null",
    "-c", "core.autocrlf=false",
    "-c", "core.fsmonitor=false",
    "-c", "commit.gpgsign=false",
    "-c", "gc.autoDetach=false",
    "-c", "user.name=harness",
    "-c", "user.email=harness@localhost",
]  # fmt: skip

_FIXED_DATE = "2000-01-01T00:00:00Z"
"""The date of every commit made for a check, so that the same files give the same commit."""

OPENWARE = ("Openware", "merges@openware.invalid")
"""Who saves the commits that go to main."""


def _env() -> dict[str, str]:
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": "/nonexistent",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_AUTHOR_DATE": _FIXED_DATE,
        "GIT_COMMITTER_DATE": _FIXED_DATE,
        "LC_ALL": "C",
    }


def run_git(
    cwd: Path,
    *args: str,
    check: bool = True,
    stdin: str | None = None,
    env: dict[str, str] | None = None,
) -> str:
    """Runs git with user and system config, hooks and signing switched off.

    Output is returned byte for byte, as UTF-8: a diff carries file content, where a carriage
    return is part of a line and must not come back as a line break.
    """
    result = subprocess.run(
        ["git", *_SAFE_CONFIG, *args],
        cwd=cwd,
        env={**_env(), **(env or {})},
        input=None if stdin is None else stdin.encode(),
        capture_output=True,
        check=False,
    )
    stdout = result.stdout.decode(errors="replace")
    if check and result.returncode != 0:
        raise GitError(args, result.stderr.decode(errors="replace").strip() or stdout.strip())
    return stdout


def commit_for_main(
    repo: Path, message: str, author: str = f"{OPENWARE[0]} <{OPENWARE[1]}>"
) -> str:
    """Turns the last commit, made for a check, into the one that goes to main: with this message
    and author, saved by Openware now. Returns its id."""
    name, email = OPENWARE
    now = f"@{int(time.time())} +0000"
    run_git(
        repo,
        "commit",
        "--quiet",
        "--amend",
        "--allow-empty",
        f"--author={author}",
        f"--date={now}",
        "-m",
        message,
        env={"GIT_COMMITTER_NAME": name, "GIT_COMMITTER_EMAIL": email, "GIT_COMMITTER_DATE": now},
    )
    return run_git(repo, "rev-parse", "HEAD").strip()


STALE_LOCK_SECONDS = 60.0
"""Git holds a lock in a bare repository for an instant, so one this old has lost its git."""


def clear_stale_locks(bare: Path, older_than: float = STALE_LOCK_SECONDS) -> list[str]:
    """Removes the lock files a git that was killed left in a bare repository, as when the server
    restarts during a push. Git never removes them itself and refuses every later push. Returns
    their names."""
    removed = []
    cutoff = time.time() - older_than
    for lock in [*bare.glob("*.lock"), *bare.glob("refs/**/*.lock")]:
        with suppress(FileNotFoundError):
            if lock.stat().st_mtime <= cutoff:
                lock.unlink()
                removed.append(lock.relative_to(bare).as_posix())
    return removed


def fetch_mirror(mirror: Path, url: str) -> None:
    """Brings the bare copy of the repository at `url` up to date, and makes it first when there is
    none. The copy takes its place once it is whole, so one a restart cut short is made again."""
    if not mirror.exists():
        mirror.parent.mkdir(parents=True, exist_ok=True)
        partial = mirror.with_name(f"{mirror.name}.partial")
        shutil.rmtree(partial, ignore_errors=True)
        run_git(mirror.parent, "clone", "--quiet", "--mirror", url, partial.name)
        partial.rename(mirror)
    clear_stale_locks(mirror)
    run_git(mirror, "fetch", "--quiet", "--prune", "origin", "+refs/heads/*:refs/heads/*")


# Up to the last "@" before the path: git and curl read a password that holds an unencoded "@".
_URL_CREDENTIALS = re.compile(r"(?<=://)[^/\s]*@")


def without_credentials(text: str) -> str:
    """`text` with the user and password of every URL in it replaced, so that a remote such as
    https://user:token@host/repo can be logged."""
    return _URL_CREDENTIALS.sub("***@", text)


def changed_files(repo: Path, start: str, end: str) -> list[str]:
    """The files that differ between two commits, by their exact names."""
    output = run_git(repo, "diff", "--name-only", "--no-renames", "-z", start, end)
    return [path for path in output.split("\0") if path]


class GitError(HarnessError):
    """A failed git command. Its message and `output` carry no URL credentials: errors are logged
    and reported, and remotes are often given with an access token."""

    def __init__(self, args: tuple[str, ...], output: str) -> None:
        output = without_credentials(output)
        command = without_credentials(" ".join(args))
        super().__init__(ErrorCode.VALIDATOR_REPO, f"git {command} failed: {output}")
        self.output = output
