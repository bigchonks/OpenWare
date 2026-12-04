"""The change a submission carries: what `miner check` evaluates and what `miner submit` sends,
built in one place so the two cannot differ."""

import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_harness.local.changes import merge_base, working_tree_change, working_tree_patch
from openware_shared.errors import HarnessError
from openware_shared.projects import load_project

__all__ = ["Change", "PatchError", "merge_base", "project_change", "working_tree_patch"]


class PatchError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Change:
    manifest: dict[str, Any]
    """The submission's manifest: its project and the commit it was written on."""
    patch: str
    tool_dir: str | None
    """The folder the patch is limited to. None when `project` is no project of the repository:
    the patch then covers the whole tree, for the harness to say what is wrong."""
    left_out: list[str]
    """Changed paths outside the tool folder. A submission never carries them."""


def project_change(repo: Path, main: str, project: str, base: str | None = None) -> Change:
    """The working tree against its base commit, limited to the tool folder of `project`. Without
    `base`, the base is where the branch left `main`. Raises PatchError."""
    try:
        tool_dir: str | None = load_project(repo, project).tool_dir
    except HarnessError:
        tool_dir = None
    try:
        commit = base or merge_base(repo, main)
        manifest = {"project": project, "base_commit": commit}
        if tool_dir is None:
            return Change(manifest, working_tree_patch(repo, commit), None, [])
        patch, changed = working_tree_change(repo, commit, (tool_dir,))
    except subprocess.CalledProcessError as error:
        reason = str(error.stderr).strip()
        if base:
            raise PatchError(
                f"git cannot compare the working tree with the base commit {base}: {reason}"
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
