"""Builds throwaway repositories from the working tree for the harness exit-criteria tests."""

import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
CORPUS = Path(__file__).resolve().parent
GIT = [
    "git",
    "-c",
    "user.name=corpus",
    "-c",
    "user.email=corpus@localhost",
    "-c",
    "commit.gpgsign=false",
]


def git(repo: Path, *args: str, stdin: str | None = None) -> str:
    result = subprocess.run(
        [*GIT, *args], cwd=repo, input=stdin, capture_output=True, text=True, check=True
    )
    return result.stdout


def working_tree_files() -> list[str]:
    output = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout  # fmt: skip
    return [path for path in output.split("\0") if path and (ROOT / path).is_file()]


def build_repo(target: Path) -> tuple[Path, str]:
    """The working tree as one commit, then the corpus base patch and the corpus's frozen PDF spec
    as main. Returns (repo, main)."""
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    for path in working_tree_files():
        destination = target / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, destination)
    git(target, "init", "-q", "-b", "main")
    git(target, "add", "-A")
    git(target, "commit", "-q", "-m", "working tree")
    git(target, "apply", "--index", str(CORPUS / "base.patch"))
    shutil.copyfile(CORPUS / "spec.yaml", target / "product/spec/pdf-toolkit.yaml")
    git(target, "add", "product/spec/pdf-toolkit.yaml")
    git(target, "commit", "-q", "-m", "corpus base")
    return target, git(target, "rev-parse", "HEAD").strip()


def advance_main(repo: Path, patch: Path, message: str) -> str:
    git(repo, "apply", "--index", str(patch))
    git(repo, "commit", "-q", "-m", message)
    return git(repo, "rev-parse", "HEAD").strip()
