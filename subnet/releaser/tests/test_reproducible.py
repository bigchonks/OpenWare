"""Phase 5 exit criterion: a tool's release build is byte-identical to the harness sandbox's build
of the same commit. Builds the working tree twice, from scratch each time; needs Docker."""

import shutil
from pathlib import Path

import pytest

from e2e.scenario import build_full_repo
from openware_harness.gates.build import (
    DOCKER_PATHS,
    build_candidate_tree,
    candidate_steps,
    crate_names,
)
from openware_harness.gates.record import GateLog
from openware_harness.sandbox.image import ensure_image
from openware_harness.sandbox.trees import Tree, copy_tree
from openware_releaser.build_id import build_id, digest_tree
from openware_releaser.builder import build_main
from openware_shared.scoring import load_scoring

pytestmark = pytest.mark.docker


def harness_build(root: Path, tool: dict[str, str], work: Path) -> Path:
    """The tool built as the harness builds a submission, with its WebAssembly rebuilt too."""
    source = copy_tree(root, work / "trees" / tool["id"])
    tool_dir = source / tool["dir"]
    shutil.rmtree(tool_dir / "dist", ignore_errors=True)
    for package in tool_dir.glob("crates/*/pkg"):
        shutil.rmtree(package)
    steps = [
        step
        for step in candidate_steps(tool["id"], crate_names(tool_dir), True, DOCKER_PATHS)
        if step.name in ("metrics", "wasm", "build")
    ]
    limits = load_scoring(root).limits
    tree = Tree("repo", source, root / "node_modules", limits.disk_mb)
    output = build_candidate_tree(
        tree, ensure_image(root), limits, steps, GateLog(), work / "artifacts" / tool["id"]
    )
    return output.artifacts / tool["dir"] / "dist"


def test_release_builds_match_harness_builds(tmp_path: Path) -> None:
    bare, commit = build_full_repo(tmp_path / "repo")
    built = build_main(bare, commit, tmp_path / "cache")
    assert {tool["id"] for tool in built.tools} >= {"example", "pdf-toolkit"}
    for tool in built.tools:
        release = build_id(digest_tree(built.dist(tool)))
        harness = build_id(digest_tree(harness_build(built.root, tool, tmp_path / "harness")))
        assert release == harness, tool["id"]
