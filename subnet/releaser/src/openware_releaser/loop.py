"""Watches main, builds each new commit and publishes changed tool builds to staging."""

import json
import logging
import re
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_harness.git import GitError, run_git
from openware_harness.local.base import PackageSettings
from openware_releaser.build_id import build_id, digest_tree
from openware_releaser.builder import BuiltMain, build_main
from openware_releaser.client import ReleaseApi, ReleaseApiError
from openware_releaser.downloads import (
    NATIVE_INPUTS,
    WINDOW_TOOL_INPUTS,
    Downloads,
    Packager,
)
from openware_releaser.version import packaged_version, tool_version
from openware_shared.files import write_atomic

log = logging.getLogger("openware_releaser")

RELEASE_FIELDS = ("id", "name", "description", "project", "capabilities", "telemetry_events")
DOWNLOADS_FILE = "downloads.json"
"""The list of downloads that packaging leaves in a tool's build output."""
OPENWARE_APP_ID = "openware"
"""The Openware app's entry, which the owner packages and publishes by hand (docs/platform.md#the-
openware-app). Main never builds it, so each release keeps the entry staging has."""
BUILD_REFUSALS = (400, 404, 413)
"""What the release service answers when it will not take a build, however often it is sent."""
MAX_RETRY_SECONDS = 600.0
_COMMIT = re.compile(r"[0-9a-f]{40}")


class UnreleasableError(Exception):
    """A tool's build that cannot be released, however often it is tried."""


@contextmanager
def _build_output() -> Iterator[None]:
    """Makes what fails inside the fault of one tool's build: output that cannot be read or is
    not allowed, or a build the release service refuses. Any other answer of the release service
    says nothing about the build and passes through."""
    try:
        yield
    except (ValueError, OSError) as error:
        raise UnreleasableError(str(error)) from error
    except ReleaseApiError as error:
        if error.status not in BUILD_REFUSALS:
            raise
        raise UnreleasableError(str(error)) from error


def has_page(dist: Path) -> bool:
    """Whether a packaged native tool's build holds its browser page beside its downloads."""
    return (dist / "index.html").is_file()


def release_entry(
    tool: dict[str, Any],
    dist: Path,
    build: str,
    commit: str,
    version: str | None = None,
    changes: list[dict[str, Any]] | None = None,
    *,
    packaged: bool = False,
    browser: bool = False,
) -> dict[str, Any]:
    """A tool's entry in a release: its manifest fields, its build, its version and what changed
    in its latest versions and, for a packaged tool, the downloads its build output lists. The
    file types its manifest says it opens are copied when it names any. A packaged tool's
    version is the one its downloads were signed with, not `version`.

    `packaged` says that packaging wrote the downloads into `dist`. Only then are the download
    list and the version read from it: in any other build they would be files the tool brought
    along, which decide nothing about a release. `browser` says the tool runs in the browser, so
    its downloads are its desktop version and the entry says so."""
    entry = {**{field: tool[field] for field in RELEASE_FIELDS}, "build": build, "commit": commit}
    if tool.get("opens"):
        entry["opens"] = tool["opens"]
    listing = dist / DOWNLOADS_FILE
    if packaged and listing.is_file():
        entry["downloads"] = json.loads(listing.read_text(encoding="utf-8"))
        version = packaged_version(dist)
        if browser:
            entry["browser"] = True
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
    downloads: Downloads | None = None
    """Where installed apps look for updates and the systems to build for. Without it, desktop
    tools are left out and browser tools have no desktop version."""


class Releaser:
    def __init__(
        self,
        settings: ReleaserSettings,
        api: ReleaseApi,
        build: Callable[[Path, str, Path], BuiltMain] = build_main,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.settings = settings
        self.api = api
        self.build = build
        self.clock = clock
        self.mirror = settings.state / "mirror.git"
        self.state_file = settings.state / "releaser.json"
        self.failed: str | None = None
        """The commit whose release failed last, which is not tried again before `retry_at`."""
        self.retry_seconds = 0.0
        self.retry_at = 0.0
        self.packager = (
            Packager(settings.downloads, api, self.mirror, settings.cache)
            if settings.downloads is not None
            else None
        )
        self.package_settings: PackageSettings | None = None
        """The update sites and public key this release packages with; None packages nothing."""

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

    def _on_main(self, commit: object, main: str) -> bool:
        """Whether `commit` is in the history of `main`. A staging entry names whatever commit
        its publisher gave, which may be one this mirror has never seen."""
        if not isinstance(commit, str) or not _COMMIT.fullmatch(commit):
            return False
        try:
            run_git(self.mirror, "merge-base", "--is-ancestor", commit, main)
        except GitError:
            return False
        return True

    def _entry(
        self, built: BuiltMain, tool: dict[str, Any], earlier: dict[str, Any] | None
    ) -> dict[str, Any] | None:
        """The tool's entry for the release of `built`, after uploading its build if staging
        does not hold it yet. None when the tool has no build output. Raises UnreleasableError.

        With packaging on, a tool's downloads are made when what they are built from changed,
        which its version counts; otherwise the entry staging has stands, downloads and all."""
        native = tool["dir"] in built.native
        settings = self.package_settings
        if native and settings is None:
            # Nothing packages a desktop tool then, so whatever its dist folder holds came with
            # the commit and was never built.
            log.info("%s is a desktop tool, and nothing is packaged", tool["id"])
            return None
        packaged, version = False, None
        if settings is not None and self.packager is not None:
            inputs = NATIVE_INPUTS if native else WINDOW_TOOL_INPUTS
            version = tool_version(self.mirror, built.commit, tool["dir"], inputs)
            if (
                earlier is not None
                and earlier.get("version") == version
                and earlier.get("downloads")
            ):
                return earlier
            packaged = self.packager.package(built.commit, built.root, tool, version, settings)
            if native and not packaged:
                raise UnreleasableError(f"{tool['id']} could not be packaged")
        with _build_output():
            dist = built.dist(tool)
            if not dist.is_dir():
                log.warning("%s has no build output at %s; leaving it out", tool["id"], dist)
                return None
            build = build_id(digest_tree(dist))
            unchanged = earlier is not None and earlier.get("build") == build
            if not unchanged and not self.api.has_build(tool["id"], build):
                self.api.upload_build(tool["id"], build, dist)
        commit = built.commit
        if earlier is not None and unchanged and self._on_main(earlier.get("commit"), commit):
            # An unchanged build keeps the commit that made it, and with it its version.
            commit = earlier["commit"]
        version = version or tool_version(self.mirror, commit, tool["dir"])
        with _build_output():
            return release_entry(
                tool,
                dist,
                build,
                commit,
                version,
                packaged=packaged,
                browser=not native or has_page(dist),
            )

    def release(self, built: BuiltMain) -> dict[str, Any]:
        """Uploads builds that changed and makes the staging release for `built`.

        A tool whose build output cannot be released stays at the build staging already has,
        so it does not hold the other tools back. Only the build itself counts, when its output
        cannot be read or the release service refuses it: an unreachable or failing release
        service, like any other failure, fails the whole attempt, which is retried.
        """
        staging = self.api.state()["environments"]["staging"]["current"]
        previous = {tool["id"]: tool for tool in (staging or {}).get("tools", [])}
        self.package_settings = self.packager.settings() if self.packager is not None else None
        entries = []
        for tool in built.tools:
            earlier = previous.get(tool["id"])
            try:
                entry = self._entry(built, tool, earlier)
            except UnreleasableError as error:
                kept = "staying at its previous build" if earlier else "leaving it out"
                log.error("%s cannot be released, %s: %s", tool["id"], kept, error)
                entry = earlier
            if entry is not None:
                entries.append(entry)
        app = previous.get(OPENWARE_APP_ID)
        if app is not None and all(entry["id"] != OPENWARE_APP_ID for entry in entries):
            entries.append(app)
        return self.api.publish(built.commit, entries)

    def _wait_before_retrying(self, main: str, error: Exception) -> None:
        """After a failed release of `main`, sets when it may be tried again: twice as long
        after each failure, up to ten minutes. An unreachable release service is tried again on
        the next pass, since nothing was built or sent in vain."""
        if isinstance(error, ReleaseApiError) and error.status == 0:
            self.retry_seconds = 0.0
        else:
            again = self.failed == main and self.retry_seconds > 0
            longer = self.retry_seconds * 2 if again else self.settings.interval_seconds * 2
            self.retry_seconds = min(longer, MAX_RETRY_SECONDS)
        self.failed = main
        self.retry_at = self.clock() + self.retry_seconds
        if self.retry_seconds:
            log.warning(
                "Not releasing %s again for %.0f s unless main moves", main[:9], self.retry_seconds
            )

    def run_once(self) -> bool:
        """Returns True when a new commit on main was released. A commit whose release failed is
        left alone until its wait is over; a newer commit is released at once."""
        main = self.fetch_main()
        if self._saved().get("commit") == main:
            return False
        if main == self.failed and self.clock() < self.retry_at:
            return False
        try:
            outcome = self.release(self.build(self.mirror, main, self.settings.cache))
        except Exception as error:
            self._wait_before_retrying(main, error)
            raise
        self.failed = None
        write_atomic(self.state_file, json.dumps({"commit": main}))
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
