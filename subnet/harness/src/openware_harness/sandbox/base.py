import json
import shutil
import time
from contextlib import ExitStack, suppress
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_harness.locking import exclusive, try_exclusive
from openware_harness.sandbox.docker import (
    Container,
    Limits,
    Mount,
    give_to_sandbox,
    owner_of,
    remove_owned,
)
from openware_harness.workspace import clone
from openware_shared.errors import ErrorCode, HarnessError

# Containers set pnpm to offline and to trust the lockfile (see Container.start): a submission
# never changes the lockfile, and the owner's dependency updates run pnpm's policy check online.
INSTALL_AND_BUILD = """
cd /w/repo
pnpm install --frozen-lockfile --store-dir "$PNPM_STORE"
pnpm turbo run build --output-logs=errors-only --env-mode=loose
mkdir -p .harness
node packages/structure/src/cli.ts metrics --json > .harness/base-metrics.json
"""


CLONED = "cloned"
USED = "used"
"""In a base's folder: touched each time the base is asked for."""
BASES_KEPT = 10
"""How many bases stay: those asked for last. Each takes one to five gigabytes and every merge makes
one, so a time to keep them would let a day of many merges fill the disk."""
IN_USE_HOURS = 6
"""A base asked for this recently may still be in use, and stays beyond BASES_KEPT."""


@dataclass(frozen=True, slots=True)
class BaseWorkspace:
    """Main at one commit. After `ensure_built`, dependencies are installed and everything is built."""

    commit: str
    repo: Path

    @property
    def node_modules(self) -> Path:
        return self.repo / "node_modules"

    @property
    def directory(self) -> Path:
        return self.repo.parent

    def metrics(self) -> dict[str, Any]:
        path = self.repo / ".harness/base-metrics.json"
        return json.loads(path.read_text()) if path.is_file() else {}


def ensure_clone(source: Path, commit: str, cache: Path) -> BaseWorkspace:
    """Main at `commit`, cloned once. Safe when several threads or processes share the cache.

    Every call notes that the base was asked for, which is what keeps it: a new clone is the
    moment the bases beyond the BASES_KEPT asked for last are removed (`prune_bases`).
    """
    workspace = BaseWorkspace(commit, cache / "bases" / commit / "repo")
    marker = workspace.directory / CLONED
    new = False
    with exclusive(workspace.directory / "clone.lock"):
        if not marker.is_file():
            clone(source, workspace.repo, commit)
            marker.write_text(commit)
            new = True
        (workspace.directory / USED).touch()
    if new:
        prune_bases(cache, keep=commit)
    return workspace


def prune_bases(cache: Path, keep: str) -> list[str]:
    """Removes the clone, the build and the kept test results of every base in the cache beyond
    the BASES_KEPT asked for last, apart from `keep`, and returns their commits.

    Whoever uses a base asks for it with `ensure_clone` first, and no use lasts IN_USE_HOURS, so
    one not asked for that long is in nobody's hands. One removed here is cloned and built again
    if it is asked for after all. A base from before uses were noted counts as asked for now.

    This is tidying beside the work a base was asked for, and the cache is shared with other
    users' processes: a base whose files cannot be opened or removed is left for a later call.
    """
    cutoff = time.time() - IN_USE_HOURS * 3600
    removed: list[str] = []
    clones = [path for path in (cache / "bases").iterdir() if (path / CLONED).is_file()]
    for directory in sorted(clones, key=_asked_for, reverse=True)[BASES_KEPT:]:
        if directory.name == keep:
            continue
        with suppress(OSError):
            if _remove_unused(directory, cutoff):
                removed.append(directory.name)
    return removed


def _asked_for(directory: Path) -> float:
    """When a base was last asked for. One without a note of it gets one, which says now."""
    used = directory / USED
    with suppress(OSError):
        if not used.is_file():
            used.touch()
        return used.stat().st_mtime
    return time.time()


def _remove_unused(directory: Path, cutoff: float) -> bool:
    """Removes one base's clone, build and kept results, if nobody clones or builds it now and
    nobody asked for it since `cutoff`. Gives whether its clone is gone."""
    if not (directory / CLONED).is_file():
        return False
    with ExitStack() as stack:
        locks = (directory / "clone.lock", directory / "build.lock")
        if not all(stack.enter_context(try_exclusive(lock)) for lock in locks):
            return False
        used, cloned = directory / USED, directory / CLONED
        if not cloned.is_file():
            return False
        if used.stat().st_mtime >= cutoff:
            return False
        # Markers first, so that a base removed half way counts as not cloned. The clone's goes
        # last of them: until then the base is whole, and a later call can still remove it.
        for marker in (directory / "ready.json", *directory.glob("validation-*.json"), cloned):
            marker.unlink(missing_ok=True)
        shutil.rmtree(directory / "interface", ignore_errors=True)
        shutil.rmtree(directory / "repo", ignore_errors=True)
        used.unlink(missing_ok=True)
        return not (directory / "repo").exists()


def ensure_built(workspace: BaseWorkspace, image: str, limits: Limits) -> BaseWorkspace:
    marker = workspace.directory / "ready.json"
    if marker.is_file() and json.loads(marker.read_text()).get("image") == image:
        return workspace
    with exclusive(workspace.directory / "build.lock"):
        if marker.is_file() and json.loads(marker.read_text()).get("image") == image:
            return workspace
        return _build(workspace, image, limits, marker)


def _build(workspace: BaseWorkspace, image: str, limits: Limits, marker: Path) -> BaseWorkspace:
    """Builds main in its clone. The caller holds the build lock, so a build container that is
    still running here belongs to a harness that was killed, and would write into the clone
    while this build does: it is removed first."""
    owner = owner_of(workspace.directory)
    remove_owned(owner)
    give_to_sandbox(workspace.repo)
    mounts = [Mount(workspace.repo, "/w/repo", read_only=False)]
    container = Container(image, limits, mounts=mounts, read_only=False, owner=owner)
    with container:
        result = container.run(INSTALL_AND_BUILD, timeout=3600)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"Main {workspace.commit[:9]} does not build:\n{result.output[-6000:]}",
        )
    marker.write_text(json.dumps({"image": image}))
    return workspace
