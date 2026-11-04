import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest

GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]


class Repo:
    def __init__(self, path: Path) -> None:
        self.path = path
        subprocess.run([*GIT, "init", "-q", "-b", "main", str(path)], check=True)

    def write(self, rel: str, text: str) -> None:
        target = self.path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)

    def commit(self, message: str = "change") -> str:
        subprocess.run([*GIT, "add", "-A"], cwd=self.path, check=True)
        subprocess.run([*GIT, "commit", "-q", "-m", message], cwd=self.path, check=True)
        return self.head()

    def head(self) -> str:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=self.path, check=True, capture_output=True, text=True
        )
        return out.stdout.strip()

    def diff_of(self, edit: Callable[["Repo"], None]) -> str:
        """The patch an edit would make on top of HEAD, leaving the repository unchanged."""
        edit(self)
        subprocess.run([*GIT, "add", "-A"], cwd=self.path, check=True)
        out = subprocess.run(
            ["git", "diff", "--cached", "--full-index"],
            cwd=self.path, check=True, capture_output=True, text=True,
        )  # fmt: skip
        subprocess.run([*GIT, "reset", "-q", "--hard"], cwd=self.path, check=True)
        subprocess.run([*GIT, "clean", "-qfd"], cwd=self.path, check=True)
        return out.stdout


@pytest.fixture
def repo(tmp_path: Path) -> Repo:
    repo = Repo(tmp_path / "source")
    repo.write("tools/pdf-toolkit/src/main.tsx", "export const a = 1;\n")
    repo.write("README.md", "readme\n")
    repo.commit("init")
    return repo
