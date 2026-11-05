"""Builds main from source in the harness sandbox image, exactly as the harness builds its base."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.build import sandbox_limits
from suite_harness.sandbox.base import ensure_built, ensure_clone
from suite_harness.sandbox.docker import Container, Mount
from suite_harness.sandbox.image import ensure_image
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.scoring import load_scoring

REGISTRY = "cd /w/repo && node packages/structure/src/cli.ts registry"


@dataclass(frozen=True, slots=True)
class BuiltMain:
    commit: str
    root: Path
    tools: list[dict[str, Any]]

    def dist(self, tool: dict[str, Any]) -> Path:
        return self.root / str(tool["dir"]) / "dist"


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
    return BuiltMain(commit, workspace.repo, tools)
