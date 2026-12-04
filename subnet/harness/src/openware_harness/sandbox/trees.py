import os
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from openware_harness.sandbox.docker import Mount
from openware_shared.errors import ErrorCode, HarnessError

_SKIPPED_ANYWHERE = {".git", ".turbo", "test-results", "playwright-report"}
# Only at the root: vendored crates contain source directories named target.
_SKIPPED_AT_ROOT = {"target", "node_modules"}


@dataclass(frozen=True, slots=True)
class Tree:
    """A repository tree to copy into a container at /w/<name>, with the base's dependencies."""

    name: str
    source: Path
    node_modules: Path
    disk_mb: int

    @property
    def path(self) -> str:
        return f"/w/{self.name}"

    def mounts(self) -> list[Mount]:
        return [
            Mount(self.source, f"/src/{self.name}"),
            Mount(self.node_modules, f"{self.path}/node_modules"),
        ]

    def tmpfs(self) -> tuple[str, int]:
        return (self.path, self.disk_mb)

    def copy_script(self) -> str:
        return (
            f"shopt -s dotglob && cp -R --no-dereference --preserve=mode,timestamps "
            f"/src/{self.name}/* {self.path}/"
        )


def _ignore_from(root: Path, extra: frozenset[str]) -> Callable[[str, list[str]], set[str]]:
    def ignore(directory: str, names: list[str]) -> set[str]:
        skipped = {name for name in names if name in _SKIPPED_ANYWHERE}
        if Path(directory) == root:
            skipped |= {name for name in names if name in _SKIPPED_AT_ROOT | extra}
        return skipped

    return ignore


def copy_tree(base: Path, target: Path, without: frozenset[str] = frozenset()) -> Path:
    """Copies a base workspace without .git, build caches, the root node_modules, or the top-level
    directories named in `without`."""
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(base, target, symlinks=True, ignore=_ignore_from(base, without))
    return target


def overlay(target: Path, source: Path, paths: list[str]) -> None:
    """Makes `paths` in `target` match `source`: copies files that exist there, deletes the rest.

    A path that a link in `target` leads somewhere else is refused. A tool's installed packages
    are links to other folders of the workspace, so a file written below one would replace a file
    the path does not name. A file is refused too where `target` holds a folder, as a built
    tool does at `dist`. Raises HarnessError.
    """
    root = target.resolve()
    for path in paths:
        destination = target / path
        # Resolved rather than tested for links: on Windows pnpm links packages with junctions.
        if os.path.normcase(destination.resolve()) != os.path.normcase(root / path):
            raise HarnessError(
                ErrorCode.MINER_PATCH_UNSAFE, f"{path} lies behind a link in the workspace"
            )
        origin = source / path
        if origin.is_file() and not origin.is_symlink():
            if destination.is_dir():
                raise HarnessError(
                    ErrorCode.MINER_PATCH_UNSAFE, f"{path} is a folder in the workspace"
                )
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(origin, destination)
        elif destination.is_file() or destination.is_symlink():
            destination.unlink()
