"""Desktop downloads for a release: a native tool's programs, or a browser tool's desktop version.
They are compiled in the packaging sandbox, with no network and no secret, and signed by the
release service, which holds the key (docs/platform.md#desktop-tools)."""

import logging
from collections.abc import Mapping
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from openware_harness.local.base import (
    PACKAGE_INPUTS,
    WINDOW_INPUTS,
    PackageSettings,
    build_runtime,
    has_downloads,
    has_runtime,
    package_native,
    package_outcome,
    package_window,
    runtime_folder,
    window_key,
    window_outputs,
)
from openware_releaser.client import ReleaseApi
from openware_shared.projects import load_projects

log = logging.getLogger("openware_releaser")

SIM_ONLY = "product/devsim.yaml"
NATIVE_INPUTS = tuple(path for path in PACKAGE_INPUTS if path != SIM_ONLY)
"""What a native tool's downloads are built from outside its folder: a change to it is a new
version. The sim's own settings are not among them here."""
WINDOW_TOOL_INPUTS = tuple(path for path in WINDOW_INPUTS if path != SIM_ONLY)
"""The same for a browser tool's desktop version: the shell and the desktop window."""
CHANNELS = ("stable", "preview")


@dataclass(frozen=True, slots=True)
class Downloads:
    """What packaging takes that no commit says: the shell origin of each update channel, which
    installed apps look for updates at, and the systems to build for."""

    sites: tuple[tuple[str, str], ...]
    systems: tuple[str, ...] = ("windows", "linux")

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> "Downloads | None":
        """From OPENWARE_DOWNLOADS=true, OPENWARE_UPDATE_STABLE and OPENWARE_UPDATE_PREVIEW, and
        OPENWARE_DOWNLOAD_SYSTEMS. None, so nothing is packaged, without OPENWARE_DOWNLOADS."""
        if env.get("OPENWARE_DOWNLOADS", "") != "true":
            return None
        sites = tuple(
            (channel, env[name])
            for channel in CHANNELS
            if env.get(name := f"OPENWARE_UPDATE_{channel.upper()}")
        )
        if not sites:
            raise ValueError("OPENWARE_DOWNLOADS needs OPENWARE_UPDATE_STABLE or _PREVIEW")
        systems = tuple(env.get("OPENWARE_DOWNLOAD_SYSTEMS", "windows linux").split())
        return cls(sites, systems)


class Packager:
    """Packages the tools of a built main for download, signed through the release service."""

    def __init__(self, downloads: Downloads, api: ReleaseApi, mirror: Path, cache: Path) -> None:
        self.downloads = downloads
        self.api = api
        self.mirror = mirror
        self.cache = cache

    def settings(self) -> PackageSettings | None:
        """The update sites and the service's public key, read again for each release; None when
        the service holds no key, so nothing can be signed."""
        public_key = self.api.signing_key()
        if public_key is None:
            log.warning("The release service holds no signing key, so nothing is packaged")
            return None
        return PackageSettings("", self.downloads.sites, public_key)

    def package(
        self, commit: str, root: Path, tool: dict[str, Any], version: str, base: PackageSettings
    ) -> bool:
        """Packages one tool of the built main at `commit`: True when its dist folder now holds
        its signed downloads. A browser tool's folder keeps its browser build either way, and
        loses what a packaging that did not finish left in it."""
        projects = load_projects(root)
        project = projects.get(str(tool.get("project", "")))
        if project is None or project.tool_dir != tool["dir"]:
            return False
        settings = replace(base, version=version)
        systems = self.downloads.systems
        if project.native:
            outcome = package_native(
                self.cache, commit, project.id, systems, settings, self.api.sign
            )
        else:
            outcome = self._window(commit, project.id, base, settings)
        packaged = has_downloads(outcome) and package_outcome(self.cache, commit, project.id)
        log.log(
            logging.INFO if packaged else logging.WARNING,
            "%s downloads on %s: %s",
            tool["id"],
            commit[:9],
            "; ".join(outcome.splitlines()),
        )
        if not packaged and not project.native:
            for name in window_outputs(tool["dir"].removeprefix("tools/")):
                (root / tool["dir"] / "dist" / name).unlink(missing_ok=True)
        return bool(packaged)

    def _window(
        self, commit: str, project: str, base: PackageSettings, settings: PackageSettings
    ) -> str:
        """A browser project's desktop version: the desktop window, built once for what it is
        built from, with the tool and the shell in it."""
        systems = self.downloads.systems
        key = window_key(self.mirror, commit, systems, base)
        if key is None:
            return "this commit has no desktop window"
        runtime = build_runtime(self.cache, commit, key, systems, base)
        if not has_runtime(runtime):
            return runtime
        folder = runtime_folder(self.cache, key)
        return package_window(
            self.cache, commit, project, systems, settings, folder, signer=self.api.sign
        )
