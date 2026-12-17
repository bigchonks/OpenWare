"""Git with a fixed identity, for the agent miner tests. The stub model endpoint is in
harness/tests/model_stub.py."""

import subprocess
from pathlib import Path

GIT = [
    "git",
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@localhost",
    "-c",
    "commit.gpgsign=false",
]


def git(cwd: Path, *args: str) -> str:
    return subprocess.run([*GIT, *args], cwd=cwd, capture_output=True, text=True, check=True).stdout
