"""Watches main, builds each new commit and publishes changed tool builds to staging."""

import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.git import run_git
from suite_releaser.build_id import build_id, digest_tree
from suite_releaser.builder import BuiltMain, build_main
from suite_releaser.client import ReleaseApi
from suite_releaser.version import packaged_version, tool_version

log = logging.getLogger("suite_releaser")

RELEASE_FIELDS = ("id", "name", "description", "project", "capabilities", "telemetry_events")
DOWNLOADS_FILE = "downloads.json"
"""The list of downloads that packaging a desktop tool leaves in its build output."""


def release_entry(
    tool: dict[str, Any],
    dist: Path,
    build: str,
    commit: str,
    version: str | None = None,
    changes: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """A tool's entry in a release: its manifest fields, its build, its version and what changed
    in its latest versions and, for a desktop tool, the downloads its build output lists. A
    desktop tool's version is the one packaging compiled into it, not `version`."""
    entry = {**{field: tool[field] for field in RELEASE_FIELDS}, "build": build, "commit": commit}
    listing = dist / DOWNLOADS_FILE
    if listing.is_file():
        entry["downloads"] = json.loads(listing.read_text(encoding="utf-8"))
        version = packaged_version(dist)
    if version:
        entry["version"] = version
    if changes:
        entry["changes"] = changes
    return entry


@dataclass(frozen=True, slots=True)
class ReleaserSettings:
    repo_url: str
    state: Path
    cache: Path
    interval_seconds: float = 15


class Releaser:
    def __init__(
        self,
        settings: ReleaserSettings,
        api: ReleaseApi,
        build: Callable[[Path, str, Path], BuiltMain] = build_main,
    ) -> None:
        self.settings = settings
        self.api = api
        self.build = build
        self.mirror = settings.state / "mirror.git"
        self.state_file = settings.state / "releaser.json"

    def _saved(self) -> dict[str, Any]:
        if not self.state_file.is_file():
            return {}
        saved: dict[str, Any] = json.loads(self.state_file.read_text())
        return saved

    def fetch_main(self) -> str:
        if not self.mirror.exists():
            self.mirror.parent.mkdir(parents=True, exist_ok=True)
            run_git(
                self.mirror.parent,
                "clone",
                "--quiet",
                "--mirror",
                self.settings.repo_url,
                self.mirror.name,
            )
        run_git(self.mirror, "fetch", "--quiet", "--prune", "origin", "+refs/heads/*:refs/heads/*")
        return run_git(self.mirror, "rev-parse", "refs/heads/main").strip()

    def release(self, built: BuiltMain) -> dict[str, Any]:
        """Uploads builds that changed and makes the staging release for `built`."""
        staging = self.api.state()["environments"]["staging"]["current"]
        previous = {tool["id"]: tool for tool in (staging or {}).get("tools", [])}
        entries = []
        for tool in built.tools:
            dist = built.dist(tool)
            if not dist.is_dir():
                log.warning("%s has no build output at %s; leaving it out", tool["id"], dist)
                continue
            build = build_id(digest_tree(dist))
            earlier = previous.get(tool["id"])
            unchanged = earlier is not None and earlier["build"] == build
            if not unchanged and not self.api.has_build(tool["id"], build):
                self.api.upload_build(tool["id"], build, dist)
            commit = earlier["commit"] if unchanged and earlier else built.commit
            version = tool_version(self.mirror, commit, tool["dir"])
            entries.append(release_entry(tool, dist, build, commit, version))
        return self.api.publish(built.commit, entries)

    def run_once(self) -> bool:
        """Returns True when a new commit on main was released."""
        main = self.fetch_main()
        if self._saved().get("commit") == main:
            return False
        outcome = self.release(self.build(self.mirror, main, self.settings.cache))
        self.state_file.write_text(json.dumps({"commit": main}))
        release = outcome["release"]
        action = "Released" if outcome["created"] else "No tool changed in"
        log.info("%s %s as staging %s", action, main[:9], release["id"])
        return True

    def run(self) -> None:
        while True:
            try:
                self.run_once()
            except Exception:
                log.exception("Release attempt failed; retrying")
            time.sleep(self.settings.interval_seconds)
