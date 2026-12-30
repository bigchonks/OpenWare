"""Copies the owner's working tree into the sim's repository: the first snapshot and later updates."""

import shutil
from pathlib import Path

from openware_harness.gates.scope import DEPENDENCY_FILES, PROTECTED_FILES
from openware_harness.git import run_git
from openware_harness.globs import matches
from openware_shared.repo import working_tree_files

OWNER = "Owner <owner@devsim.localhost>"
PENDING = "refs/devsim/owner-update"
"""Where an owner update waits while its base is prepared; staging moves to it only if it passes."""


def secret_name(path: str) -> bool:
    """A second guard after .gitignore: .env and .env.* files, apart from .env.example, stay out."""
    name = path.rsplit("/", 1)[-1]
    return (name == ".env" or name.startswith(".env.")) and name != ".env.example"


def _miners(path: str, tool_dirs: tuple[str, ...]) -> bool:
    """A file in a tool directory that miners may change. The rest of a tool directory, such as its
    package.json and bench/, is the owner's, like everything outside it."""
    in_tool = any(path.startswith(f"{directory}/") for directory in tool_dirs)
    return in_tool and not matches(path, (*DEPENDENCY_FILES, *PROTECTED_FILES))


DRAFTS = "product/drafts"
"""The owner's spec drafts, which stay in the working tree until they go live."""


def owner_files(source: Path, skipped_dirs: tuple[str, ...] = ()) -> tuple[list[str], list[str]]:
    """(files to copy, files refused) from the source working tree, leaving out the files miners
    may change in `skipped_dirs` and the owner's spec drafts."""
    files: list[str] = []
    refused: list[str] = []
    for path in working_tree_files(source):
        if _miners(path, skipped_dirs) or path.startswith(f"{DRAFTS}/"):
            continue
        (refused if secret_name(path) else files).append(path)
    return files, refused


def _source_head(source: Path) -> str:
    return run_git(source, "rev-parse", "--short=12", "HEAD", check=False).strip() or "no commit"


def _copy(source: Path, target: Path, files: list[str]) -> None:
    for path in files:
        destination = target / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / path, destination)
        if (source / path).stat().st_mode & 0o111:
            destination.chmod(0o755)


def snapshot(source: Path, work: Path) -> list[str]:
    """A work tree with one commit holding the source's working tree. Returns the refused files."""
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    files, refused = owner_files(source)
    _copy(source, work, files)
    run_git(work, "init", "--quiet", "--initial-branch=staging")
    run_git(work, "add", "--all")
    message = f"Snapshot of {source} at {_source_head(source)}"
    run_git(work, "commit", "--quiet", f"--author={OWNER}", "-m", message)
    return refused


def retirable(path: str, tool_dirs: tuple[str, ...]) -> bool:
    """Whether the owner may retire `path`: a browser test in a sim project's tool directory."""
    return (
        ".." not in path.split("/")
        and path.endswith(".spec.ts")
        and any(path.startswith(f"{directory}/tests/e2e/") for directory in tool_dirs)
    )


def owner_update(
    source: Path,
    repo: Path,
    scratch: Path,
    tool_dirs: tuple[str, ...],
    retire: tuple[str, ...] = (),
    reset: tuple[str, ...] = (),
) -> str | None:
    """Commits the source's owner files on top of staging, leaving the files miners may change in
    the sim projects' tool directories as miners left them, apart from the browser tests in
    `retire`, which are deleted. Files miners may not change there, such as package.json, take the
    source's copy.
    The tool directories in `reset` go back to the source's copy instead, dropping what miners
    added, and one the source no longer has is deleted.
    The commit goes to PENDING, not staging. Returns it, or None when nothing changed."""
    kept = tuple(d for d in tool_dirs if d not in reset and (source / d).is_dir())
    if scratch.exists():
        shutil.rmtree(scratch)
    scratch.parent.mkdir(parents=True, exist_ok=True)
    run_git(scratch.parent, "clone", "--quiet", "--branch", "staging", str(repo), scratch.name)
    files, _ = owner_files(source, kept)
    wanted = set(files)
    current = [p for p in run_git(scratch, "ls-files", "-z").split("\0") if p]
    for path in current:
        if path not in wanted and not _miners(path, kept):
            (scratch / path).unlink(missing_ok=True)
    _copy(source, scratch, files)
    for path in retire:
        if retirable(path, tool_dirs):
            (scratch / path).unlink(missing_ok=True)
    run_git(scratch, "add", "--all")
    if not run_git(scratch, "status", "--porcelain").strip():
        shutil.rmtree(scratch)
        return None
    message = f"Owner update from {source} at {_source_head(source)}"
    if retire:
        message += "\n\nRetired tests: " + ", ".join(retire)
    if reset:
        message += "\n\nReset to the owner's copy: " + ", ".join(reset)
    run_git(scratch, "commit", "--quiet", f"--author={OWNER}", "-m", message)
    commit = run_git(scratch, "rev-parse", "HEAD").strip()
    run_git(scratch, "push", "--quiet", "--force", "origin", f"{commit}:{PENDING}")
    shutil.rmtree(scratch)
    return commit
