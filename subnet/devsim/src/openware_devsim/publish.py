"""Publishing the sim's staging builds to a platform release service, on the one site the sim has.

The release service takes a release on staging and copies it to production, which the site shows,
so every publish is followed by a promotion. A restart of the dev platform republishes its own
working tree, and `reconcile` puts the sim's builds back.
"""

import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from openware_devsim import gitrepo
from openware_devsim.changes import ChangeLog
from openware_devsim.store import Store
from openware_harness.local.base import PACKAGE_INPUTS, WINDOW_INPUTS
from openware_harness.local.commands import REGISTRY
from openware_harness.local.run import command_env, run_command
from openware_releaser.build_id import build_id, digest_tree
from openware_releaser.loop import DOWNLOADS_FILE, OPENWARE_APP_ID, has_page, release_entry
from openware_releaser.version import tool_version

log = logging.getLogger("openware_devsim.publish")
COMMIT = re.compile(r"[0-9a-f]{40}")


class ReleaseClient(Protocol):
    def state(self) -> dict[str, Any]: ...

    def has_build(self, tool: str, build: str) -> bool: ...

    def upload_build(self, tool: str, build: str, root: Path) -> None: ...

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]: ...

    def promote(self) -> dict[str, Any]: ...

    def set_schedule(self, enabled: bool, hours_utc: list[int]) -> dict[str, Any]: ...

    def signing_key(self) -> str | None: ...

    def sign(self, tool: str, version: str, system: str, sha256: str) -> str: ...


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
    # The log goes with the base's logs: a command may write the folder of its log.
    log = tree.parent / "logs" / "registry.log"
    result = run_command(REGISTRY, tree, command_env(), 120, log, out)
    if not result.ok:
        raise RuntimeError(f"openware registry failed: {result.output[-2000:]}")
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
        packaged: Callable[[str, str], bool] = lambda _commit, _project: False,
    ) -> None:
        """`built_tree(commit)` is the built checkout of a staging commit, or None if not built
        yet. `native(project)` says whether the project is a native tool, and
        `packaged(commit, project)` whether packaging has written the project's downloads into
        the commit's built checkout: a native tool's programs, or a browser tool's desktop
        version."""
        self.repo = repo
        self.store = store
        self.projects = projects
        self.built_tree = built_tree
        self.api = api
        self.changes = changes
        self.native = native
        self.packaged = packaged
        self._left_out: set[tuple[str, str, str]] = set()
        """The builds already reported as left out, so each is logged once, not at every check."""

    def inputs(self, project: str) -> tuple[str, ...]:
        """The path prefixes outside a tool's folder that also decide its version: what its
        downloads are built from, which for a browser tool are the shell and the desktop window."""
        return PACKAGE_INPUTS if self.native(project) else WINDOW_INPUTS

    def version(self, commit: str, project: str, tool_dir: str) -> str:
        return tool_version(self.repo, commit, tool_dir, self.inputs(project))

    def builds(self, commit: str) -> dict[str, Build] | None:
        """The sim's tools in the commit's built tree, each with its release entry. A tool whose
        build output cannot be read or is not allowed is left out, so the release keeps the entry
        that tool had and every other tool is still published."""
        tree = self.built_tree(commit)
        if tree is None:
            return None
        found = {}
        projects = self.projects()
        for tool in registry(tree):
            dist = tree / tool["dir"] / "dist"
            if tool["project"] in projects and dist.is_dir():
                project, tool_dir = tool["project"], tool["dir"]
                native = self.native(project)
                packaged = self.packaged(commit, project)
                if native and not packaged:
                    # No build step writes a native tool's dist folder: until packaging has,
                    # anything in it came with the commit and was never built. A browser tool
                    # is published without its desktop version until then.
                    continue
                version = self.version(commit, project, tool_dir)
                changes = (
                    self.changes.changes(project, tool_dir, self.inputs(project), commit)
                    if self.changes
                    else None
                )
                try:
                    build = build_id(digest_tree(dist))
                    entry = release_entry(
                        tool, dist, build, commit, version, changes,
                        packaged=packaged, browser=not native or has_page(dist),
                    )  # fmt: skip
                    if not isinstance(entry.get("downloads", []), list):
                        raise ValueError(f"{DOWNLOADS_FILE} is not a list")
                except (ValueError, OSError) as error:
                    self._leave_out(commit, tool["id"], str(error))
                    continue
                found[tool["id"]] = Build(entry, dist)
        return found

    def _leave_out(self, commit: str, tool: str, reason: str) -> None:
        if (commit, tool, reason) not in self._left_out:
            self._left_out.add((commit, tool, reason))
            log.warning(
                "%s on %s is left out of the release, which keeps the build it had: %s",
                tool, commit[:9], reason,
            )  # fmt: skip

    def expected(self, commit: str) -> dict[str, str] | None:
        builds = self.builds(commit)
        return None if builds is None else {tool: b.entry["build"] for tool, b in builds.items()}

    def _gone(self, commit: str, state: dict[str, Any], environment: str) -> set[str]:
        """The apps the environment lists that the commit no longer has. The Openware app is no
        tool of the repository, and its own publisher looks after its entry."""
        tree = self.built_tree(commit)
        if tree is None:
            return set()
        known = {tool["id"] for tool in registry(tree)} | {OPENWARE_APP_ID}
        return {t["id"] for t in _current(state, environment)} - known

    @staticmethod
    def shown(state: dict[str, Any], environment: str, tools: dict[str, str]) -> dict[str, str]:
        return {t["id"]: t["build"] for t in _current(state, environment) if t["id"] in tools}

    def publish_staging(self, commit: str, state: dict[str, Any]) -> dict[str, Any]:
        """Uploads the commit's builds and makes a staging release that replaces only the sim's tools and
        leaves out the apps the commit no longer has."""
        assert self.api is not None
        builds = self.builds(commit)
        if builds is None:
            raise RuntimeError(f"{commit[:9]} is not built yet")
        for build in builds.values():
            if not self.api.has_build(build.id, build.entry["build"]):
                self.api.upload_build(build.id, build.entry["build"], build.dist)
        # Read again now that the uploads are done: they take a while, and an entry another
        # publisher added meanwhile, such as the Openware app's, must stay in the release.
        state = self.api.state()
        current = {t["id"]: t for t in _current(state, "staging")}
        gone = self._gone(commit, state, "staging")
        others = [t for t in current.values() if t["id"] not in builds and t["id"] not in gone]
        entries = [self._first_made(b.entry, current.get(t), commit) for t, b in builds.items()]
        outcome = self.api.publish(commit, others + entries)
        release = outcome.get("release") or {}
        self.store.record_published(
            "staging", commit, {t: b.entry["build"] for t, b in builds.items()}, release.get("id")
        )
        return outcome

    def _first_made(
        self, entry: dict[str, Any], shown: dict[str, Any] | None, commit: str
    ) -> dict[str, Any]:
        """The entry naming the commit its build was first made from: the one staging shows for
        the same build, when that commit is in the history of `commit`. Staging can also show an
        entry another publisher stamped, with a commit this repository has never seen."""
        if shown is None or shown.get("build") != entry["build"]:
            return entry
        earlier = shown.get("commit")
        if not isinstance(earlier, str) or not COMMIT.fullmatch(earlier):
            return entry
        if not gitrepo.is_ancestor(self.repo, earlier, commit):
            return entry
        return {**entry, "commit": earlier}

    def promote(self, commit: str) -> None:
        """Copies the staging release, which holds `commit`'s builds, to production as it is."""
        assert self.api is not None
        outcome = self.api.promote()
        release = outcome.get("release") or {}
        expected = self.expected(commit) or {}
        self.store.record_published("production", commit, expected, release.get("id"))

    def reconcile(self) -> list[str]:
        """Publishes the staging head and promotes it whenever the site does not show its builds."""
        if self.api is None:
            return []
        actions = []
        state = self.api.state()
        schedule = state.get("schedule") or {}
        if schedule.get("enabled"):
            # The sim promotes every publish itself, as it is. The service's own promotion would
            # hold back every build without a passing security review, and only the coordinator
            # writes those reviews, which does not run here.
            self.api.set_schedule(False, list(schedule.get("hours_utc", [])))
            actions.append("scheduled promotion turned off")
        staging = gitrepo.head(self.repo, "staging")
        wanted = self.expected(staging)
        if wanted is None:
            return self._log(actions)
        if self.shown(state, "staging", wanted) != wanted or self._gone(staging, state, "staging"):
            self.publish_staging(staging, state)
            state = self.api.state()
        if self.shown(state, "production", wanted) != wanted or self._gone(
            staging, state, "production"
        ):
            self.promote(staging)
            actions.append(f"published {staging[:9]}")
        return self._log(actions)

    @staticmethod
    def _log(actions: list[str]) -> list[str]:
        for action in actions:
            log.info("Releases: %s", action)
        return actions
