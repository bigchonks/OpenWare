import os
import subprocess
from pathlib import Path

from suite_shared.errors import ErrorCode, HarnessError

_SAFE_CONFIG = [
    "-c", "core.hooksPath=/dev/null",
    "-c", "core.autocrlf=false",
    "-c", "core.fsmonitor=false",
    "-c", "commit.gpgsign=false",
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
    """Runs git with user and system config, hooks and signing switched off."""
    result = subprocess.run(
        ["git", *_SAFE_CONFIG, *args],
        cwd=cwd,
        env=_env(),
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
    )
    if check and result.returncode != 0:
        raise GitError(args, result.stderr.strip() or result.stdout.strip())
    return result.stdout


class GitError(HarnessError):
    def __init__(self, args: tuple[str, ...], output: str) -> None:
        super().__init__(ErrorCode.VALIDATOR_REPO, f"git {' '.join(args)} failed: {output}")
        self.output = output
