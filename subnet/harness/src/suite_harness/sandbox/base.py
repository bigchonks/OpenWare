import fcntl
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.sandbox.docker import Container, Limits, Mount, give_to_sandbox
from suite_harness.workspace import clone
from suite_shared.errors import ErrorCode, HarnessError

# Containers set pnpm to offline and to trust the lockfile (see Container.start): a submission
# never changes the lockfile, and the owner's dependency updates run pnpm's policy check online.
INSTALL_AND_BUILD = """
cd /w/repo
pnpm install --frozen-lockfile --store-dir "$PNPM_STORE"
pnpm turbo run build --output-logs=errors-only --env-mode=loose
mkdir -p .harness
node packages/structure/src/cli.ts metrics --json > .harness/base-metrics.json
"""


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
    """Main at `commit`, cloned once. Safe when several threads or processes share the cache."""
    workspace = BaseWorkspace(commit, cache / "bases" / commit / "repo")
    marker = workspace.directory / "cloned"
    if marker.is_file():
        return workspace
    workspace.directory.mkdir(parents=True, exist_ok=True)
    with (workspace.directory / "clone.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not marker.is_file():
            clone(source, workspace.repo, commit)
            marker.write_text(commit)
    return workspace


def ensure_built(workspace: BaseWorkspace, image: str, limits: Limits) -> BaseWorkspace:
    marker = workspace.directory / "ready.json"
    if marker.is_file() and json.loads(marker.read_text()).get("image") == image:
        return workspace
    with (workspace.directory / "build.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if marker.is_file() and json.loads(marker.read_text()).get("image") == image:
            return workspace
        return _build(workspace, image, limits, marker)


def _build(workspace: BaseWorkspace, image: str, limits: Limits, marker: Path) -> BaseWorkspace:
    give_to_sandbox(workspace.repo)
    mounts = [Mount(workspace.repo, "/w/repo", read_only=False)]
    container = Container(image, limits, mounts=mounts, read_only=False)
    with container:
        result = container.run(INSTALL_AND_BUILD, timeout=3600)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN,
            f"Main {workspace.commit[:9]} does not build:\n{result.output[-6000:]}",
        )
    marker.write_text(json.dumps({"image": image}))
    return workspace
