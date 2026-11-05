from pathlib import Path

import httpx
import pytest

from suite_chain.keys import Keys, dev_keys
from suite_shared.images import ImageRelease, sign_release
from suite_updater.loop import Updater, UpdaterSettings

OWNER = dev_keys("//Owner")
OLD = "registry.test/suite-subnet@sha256:" + "1" * 64
NEW = "registry.test/suite-subnet@sha256:" + "2" * 64


class FakeService:
    def __init__(self) -> None:
        self.running: str | None = OLD
        self.pulled: list[str] = []

    def pull(self, image: str) -> None:
        self.pulled.append(image)

    def running_image(self) -> str | None:
        return self.running

    def run(self, image: str) -> None:
        self.running = image


def signed(image: str, at: str, keys: Keys = OWNER) -> ImageRelease:
    return sign_release(image, 1, at, keys.hotkey_ss58, keys.sign)


@pytest.fixture
def published(monkeypatch: pytest.MonkeyPatch) -> list[ImageRelease]:
    releases: list[ImageRelease] = []

    def get(url: str, timeout: float) -> httpx.Response:
        request = httpx.Request("GET", url)
        if not releases:
            return httpx.Response(404, request=request)
        return httpx.Response(200, json=releases[-1].to_json(), request=request)

    monkeypatch.setattr("suite_updater.loop.httpx.get", get)
    return releases


def updater(tmp_path: Path, service: FakeService) -> Updater:
    settings = UpdaterSettings(coordinator_url="http://coordinator", state=tmp_path)
    return Updater(settings, lambda: OWNER.hotkey_ss58, service)


def test_runs_each_newer_signed_image_once(tmp_path: Path, published: list[ImageRelease]) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    assert loop.step() is False
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    assert loop.step() is True
    assert (service.running, service.pulled) == (NEW, [NEW])
    assert loop.step() is False


def test_refuses_unsigned_images_and_old_releases(
    tmp_path: Path, published: list[ImageRelease]
) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    loop.step()

    published.append(signed(OLD, "2026-11-04T09:00:00+00:00"))
    assert loop.step() is False
    assert service.running == NEW

    published.append(signed(OLD, "2026-11-06T09:00:00+00:00", dev_keys("//Mallory")))
    with pytest.raises(ValueError, match="not the subnet owner"):
        loop.step()
    assert service.running == NEW


def test_restores_the_applied_image(tmp_path: Path, published: list[ImageRelease]) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    loop.step()
    service.running = OLD
    assert loop.step() is False
    assert service.running == NEW
