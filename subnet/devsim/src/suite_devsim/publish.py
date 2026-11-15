"""Publishing the sim's staging and production builds to a platform release service.

A restart of the dev platform republishes its own working tree, so `reconcile` puts the sim's
builds back: production first (through staging, since promotion copies staging), then staging.
"""

import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from suite_devsim import gitrepo
from suite_devsim.changes import ChangeLog
from suite_devsim.store import Store
from suite_harness.local.base import PACKAGE_INPUTS
from suite_harness.local.commands import REGISTRY
from suite_harness.local.run import command_env, run_command
from suite_releaser.build_id import build_id, digest_tree
from suite_releaser.loop import release_entry
from suite_releaser.version import tool_version

log = logging.getLogger("suite_devsim.publish")


class ReleaseClient(Protocol):
    def state(self) -> dict[str, Any]: ...

    def has_build(self, tool: str, build: str) -> bool: ...

    def upload_build(self, tool: str, build: str, root: Path) -> None: ...

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]: ...

    def promote(self) -> dict[str, Any]: ...


@dataclass(frozen=True, slots=True)
class Build:
    entry: dict[str, Any]
    dist: Path

    @property
    def id(self) -> str:
        return str(self.entry["id"])


def registry(tree: Path) -> list[dict[str, Any]]:
    """Every tool's manifest entry in a built tree, from the structure CLI, cached beside the tree."""
    cached = tree.parent / "registry.json"
    if cached.is_file():
        tools: list[dict[str, Any]] = json.loads(cached.read_text())
        return tools
    out = tree.parent / "registry.out"
    result = run_command(REGISTRY, tree, command_env(), 120, tree.parent / "registry.log", out)
    if not result.ok:
        raise RuntimeError(f"suite registry failed: {result.output[-2000:]}")
    tools = json.loads(out.read_text())["tools"]
    cached.write_text(json.dumps(tools))
    return tools


def _current(state: dict[str, Any], environment: str) -> list[dict[str, Any]]:
    release = state["environments"][environment]["current"]
    return list(release["tools"]) if release else []


class Publisher:
    def __init__(
        self,
        repo: Path,
        store: Store,
        projects: Callable[[], tuple[str, ...]],
        built_tree: Callable[[str], Path | None],
        api: ReleaseClient | None,
        changes: ChangeLog | None = None,
        native: Callable[[str], bool] = lambda _project: False,
    ) -> None:
        """`built_tree(commit)` is the built checkout of a staging commit, or None if not built
        yet. `native(project)` says whether the project is a native tool."""
        self.repo = repo
        self.store = store
        self.projects = projects
        self.built_tree = built_tree
        self.api = api
        self.changes = changes
        self.native = native

    def inputs(self, project: str) -> tuple[str, ...]:
        """The path prefixes outside a tool's folder that also decide its version."""
        return PACKAGE_INPUTS if self.native(project) else ()

    def version(self, commit: str, project: str, tool_dir: str) -> str:
        return tool_version(self.repo, commit, tool_dir, self.inputs(project))

    def builds(self, commit: str) -> dict[str, Build] | None:
        tree = self.built_tree(commit)
        if tree is None:
            return None
        found = {}
        for tool in registry(tree):
            dist = tree / tool["dir"] / "dist"
            if tool["project"] in self.projects() and dist.is_dir():
                build = build_id(digest_tree(dist))
                project, tool_dir = tool["project"], tool["dir"]
                version = self.version(commit, project, tool_dir)
                changes = (
                    self.changes.changes(project, tool_dir, self.inputs(project), commit)
                    if self.changes
                    else None
                )
                entry = release_entry(tool, dist, build, commit, version, changes)
                found[tool["id"]] = Build(entry, dist)
        return found

    def expected(self, commit: str) -> dict[str, str] | None:
        builds = self.builds(commit)
        return None if builds is None else {tool: b.entry["build"] for tool, b in builds.items()}

    @staticmethod
    def shown(state: dict[str, Any], environment: str, tools: dict[str, str]) -> dict[str, str]:
        return {t["id"]: t["build"] for t in _current(state, environment) if t["id"] in tools}

    def publish_staging(self, commit: str, state: dict[str, Any]) -> dict[str, Any]:
        """Uploads the commit's builds and makes a staging release that replaces only the sim's tools."""
        assert self.api is not None
        builds = self.builds(commit)
        if builds is None:
            raise RuntimeError(f"{commit[:9]} is not built yet")
        for build in builds.values():
            if not self.api.has_build(build.id, build.entry["build"]):
                self.api.upload_build(build.id, build.entry["build"], build.dist)
        others = [t for t in _current(state, "staging") if t["id"] not in builds]
        outcome = self.api.publish(commit, others + [b.entry for b in builds.values()])
        release = outcome.get("release") or {}
        self.store.record_published(
            "staging", commit, {t: b.entry["build"] for t, b in builds.items()}, release.get("id")
        )
        return outcome

    def promote(self, commit: str) -> None:
        assert self.api is not None
        outcome = self.api.promote()
        release = outcome.get("release") or {}
        expected = self.expected(commit) or {}
        self.store.record_published("production", commit, expected, release.get("id"))

    def ensure_staging(self, commit: str) -> None:
        """Republishes `commit` to staging unless the release service already shows its builds."""
        assert self.api is not None
        expected = self.expected(commit)
        state = self.api.state()
        if expected is not None and self.shown(state, "staging", expected) != expected:
            self.publish_staging(commit, state)

    def reconcile(self) -> list[str]:
        """Restores production, then staging, when the release service no longer shows their builds."""
        if self.api is None:
            return []
        actions = []
        state = self.api.state()
        production = gitrepo.head(self.repo, "production")
        wanted = self.expected(production)
        if wanted is not None and self.shown(state, "production", wanted) != wanted:
            self.publish_staging(production, state)
            self.promote(production)
            actions.append(f"production restored to {production[:9]}")
            state = self.api.state()
        staging = gitrepo.head(self.repo, "staging")
        wanted = self.expected(staging)
        if wanted is not None and self.shown(state, "staging", wanted) != wanted:
            self.publish_staging(staging, state)
            actions.append(f"staging published at {staging[:9]}")
        for action in actions:
            log.info("Releases: %s", action)
        return actions
