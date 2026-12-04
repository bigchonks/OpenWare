"""Builds main from source in the harness sandbox image, exactly as the harness builds its base."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_harness.gates.build import sandbox_limits
from openware_harness.sandbox.base import ensure_built, ensure_clone
from openware_harness.sandbox.docker import Container, Mount
from openware_harness.sandbox.image import ensure_image
from openware_releaser.build_id import is_build_path
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import load_projects
from openware_shared.scoring import load_scoring

REGISTRY = "cd /w/repo && node packages/structure/src/cli.ts registry"


@dataclass(frozen=True, slots=True)
class BuiltMain:
    commit: str
    root: Path
    tools: list[dict[str, Any]]
    native: frozenset[str] = frozenset()
    """The folders of the desktop tools. Building main does not package them, so they have no
    build output of their own."""

    def dist(self, tool: dict[str, Any]) -> Path:
        """The tool's build output. The registry was printed by code that ran in the sandbox, so
        the folder it names is checked before anything is read from it: it is `tools/<id>`, as
        the registry itself requires, and does not lead out of the clone. Raises ValueError."""
        tool_id, tool_dir = str(tool["id"]), str(tool["dir"])
        if "/" in tool_id or not is_build_path(tool_id) or tool_dir != f"tools/{tool_id}":
            raise ValueError(f"Tool {tool_id} is registered in {tool_dir}, not tools/{tool_id}")
        dist = self.root / tool_dir / "dist"
        if not dist.resolve().is_relative_to(self.root.resolve()):
            raise ValueError(f"The build output of {tool_id} lies outside the repository")
        return dist


def build_main(mirror: Path, commit: str, cache: Path) -> BuiltMain:
    """Clones main at `commit`, installs and builds it offline, and reads every tool's manifest."""
    workspace = ensure_clone(mirror, commit, cache)
    image = ensure_image(workspace.repo)
    limits = sandbox_limits(load_scoring(workspace.repo).limits)
    ensure_built(workspace, image, limits)
    container = Container(image, limits, mounts=[Mount(workspace.repo, "/w/repo")])
    with container:
        result = container.run(REGISTRY, timeout=300)
    if not result.ok:
        raise HarnessError(
            ErrorCode.VALIDATOR_BASE_BROKEN, f"Cannot read the tool registry: {result.output}"
        )
    tools: list[dict[str, Any]] = json.loads(result.output.strip().splitlines()[-1])["tools"]
    projects = load_projects(workspace.repo).values()
    native = frozenset(project.tool_dir for project in projects if project.native)
    return BuiltMain(commit, workspace.repo, tools, native)
