"""Keeps a validator on the image the subnet owner signed."""

import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Protocol

import httpx

from suite_chain.keys import verify
from suite_shared.images import ImageRelease, check_release

log = logging.getLogger("suite_updater")


class Service(Protocol):
    def pull(self, image: str) -> None: ...
    def running_image(self) -> str | None: ...
    def run(self, image: str) -> None: ...


@dataclass(frozen=True, slots=True)
class UpdaterSettings:
    coordinator_url: str
    state: Path
    interval_seconds: float = 60


class Updater:
    def __init__(
        self, settings: UpdaterSettings, owner_hotkey: Callable[[], str], service: Service
    ) -> None:
        self.settings = settings
        self.owner_hotkey = owner_hotkey
        self.service = service
        self.state_file = settings.state / "applied.json"

    def published(self) -> ImageRelease | None:
        url = f"{self.settings.coordinator_url.rstrip('/')}/v1/image"
        response = httpx.get(url, timeout=30)
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return ImageRelease.from_json(response.json())

    def applied(self) -> ImageRelease | None:
        if not self.state_file.is_file():
            return None
        return ImageRelease.from_json(json.loads(self.state_file.read_text()))

    def _save(self, release: ImageRelease) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps(release.to_json()))

    def step(self) -> bool:
        """Runs the newest owner-signed image. Returns True when the service moved to a new image.

        A release older than the one applied is refused, so a replayed old signature cannot roll a
        validator back. The applied image is restored if the container runs anything else.
        """
        release = self.published()
        current = self.applied()
        if release is not None:
            check_release(release, self.owner_hotkey(), verify)
        newer = release is not None and (
            current is None
            or datetime.fromisoformat(release.created_at)
            > datetime.fromisoformat(current.created_at)
        )
        if newer and release is not None:
            self.service.pull(release.image)
            self.service.run(release.image)
            self._save(release)
            log.info("Now running %s (weights version %d)", release.image, release.weights_version)
            return True
        if current is not None and self.service.running_image() != current.image:
            self.service.run(current.image)
            log.info("Restored %s", current.image)
        return False

    def run(self) -> None:
        while True:
            try:
                self.step()
            except Exception:
                log.exception("Update check failed; retrying")
            time.sleep(self.settings.interval_seconds)
