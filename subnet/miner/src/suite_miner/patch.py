"""The change a contribution manifest stands for: what `miner check` evaluates and what
`miner submit` sends, built in one place so the two cannot differ."""

import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.local.changes import merge_base, working_tree_change, working_tree_patch
from suite_shared.errors import HarnessError
from suite_shared.projects import load_project
from suite_shared.repo import read_yaml

__all__ = ["Change", "PatchError", "manifest_change", "merge_base", "working_tree_patch"]


class PatchError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Change:
    manifest: dict[str, Any]
    """The manifest with `base_commit` filled in."""
    patch: str
    tool_dir: str | None
    """The folder the patch is limited to. None when the manifest names no project of the
    repository: the patch then covers the whole tree, for the harness to say what is wrong."""
    left_out: list[str]
    """Changed paths outside the tool folder. A submission never carries them."""


def manifest_change(repo: Path, main: str, manifest_path: Path) -> Change:
    """The working tree against the manifest's base commit, limited to the tool folder of the
    manifest's project. Without a base commit in the manifest, the base is where the branch left
    `main`. Raises PatchError."""
    manifest = read_yaml(manifest_path)
    if not isinstance(manifest, dict):
        raise PatchError(f"{manifest_path} is not a contribution manifest")
    try:
        tool_dir: str | None = load_project(repo, str(manifest.get("project"))).tool_dir
    except HarnessError:
        tool_dir = None
    given = manifest.get("base_commit")
    try:
        manifest["base_commit"] = base = given or merge_base(repo, main)
        if tool_dir is None:
            return Change(manifest, working_tree_patch(repo, base), None, [])
        patch, changed = working_tree_change(repo, base, (tool_dir,))
    except subprocess.CalledProcessError as error:
        reason = str(error.stderr).strip()
        if given:
            raise PatchError(
                f"git cannot compare the working tree with the manifest's base_commit: {reason}"
            ) from error
        raise PatchError(
            f"git cannot find where this branch left {main}: {reason}\n"
            f"Fetch {main}, or pass --main with the branch or commit that counts as main"
        ) from error
    if not patch.strip():
        raise PatchError(f"No changes under {tool_dir}")
    return Change(
        manifest, patch, tool_dir, [p for p in changed if not p.startswith(f"{tool_dir}/")]
    )
