import os
import re
import subprocess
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


def run_git(cwd: Path, *args: str, check: bool = True, stdin: str | None = None) -> str:
    """Runs git with user and system config, hooks and signing switched off.

    Output is returned byte for byte, as UTF-8: a diff carries file content, where a carriage
    return is part of a line and must not come back as a line break.
    """
    result = subprocess.run(
        ["git", *_SAFE_CONFIG, *args],
        cwd=cwd,
        env=_env(),
        input=None if stdin is None else stdin.encode(),
        capture_output=True,
        check=False,
    )
    stdout = result.stdout.decode(errors="replace")
    if check and result.returncode != 0:
        raise GitError(args, result.stderr.decode(errors="replace").strip() or stdout.strip())
    return stdout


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
