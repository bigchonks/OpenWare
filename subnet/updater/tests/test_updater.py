from pathlib import Path

import httpx
import pytest

from openware_chain.keys import Keys, dev_keys
from openware_shared.images import ImageRelease, sign_release
from openware_updater.loop import Updater, UpdaterSettings

OWNER = dev_keys("//Owner")
OLD = "registry.test/openware-subnet@sha256:" + "1" * 64
NEW = "registry.test/openware-subnet@sha256:" + "2" * 64


class FakeService:
    """`unpullable` images fail to pull, as one the registry does not hold would."""

    def __init__(self) -> None:
        self.running: str | None = OLD
        self.pulled: list[str] = []
        self.unpullable: set[str] = set()
        self.kept: list[str] = []
        self.cleanup_fails = False

    def pull(self, image: str) -> None:
        if image in self.unpullable:
            raise RuntimeError(f"docker pull {image} failed")
        self.pulled.append(image)

    def running_image(self) -> str | None:
        return self.running

    def run(self, image: str) -> None:
        self.running = image

    def remove_older(self, image: str) -> None:
        if self.cleanup_fails:
            raise RuntimeError("docker image ls failed")
        self.kept.append(image)


def signed(image: str, at: str, keys: Keys = OWNER) -> ImageRelease:
    return sign_release(image, 1, at, keys.hotkey_ss58, keys.sign)


@pytest.fixture
def published(monkeypatch: pytest.MonkeyPatch) -> list[ImageRelease]:
    """The releases the coordinator has published, newest last. It is unreachable while the
    newest is `DOWN`."""
    releases: list[ImageRelease] = []

    def get(url: str, timeout: float) -> httpx.Response:
        request = httpx.Request("GET", url)
        if releases and releases[-1] is DOWN:
            raise httpx.ConnectError("connection refused", request=request)
        if not releases:
            return httpx.Response(404, request=request)
        return httpx.Response(200, json=releases[-1].to_json(), request=request)

    monkeypatch.setattr("openware_updater.loop.httpx.get", get)
    return releases


DOWN = signed(OLD, "2026-11-01T00:00:00+00:00")


def updater(tmp_path: Path, service: FakeService) -> Updater:
    settings = UpdaterSettings(coordinator_url="http://coordinator", state=tmp_path)
    return Updater(settings, lambda: OWNER.hotkey_ss58, service)


def test_runs_each_newer_signed_image_once(tmp_path: Path, published: list[ImageRelease]) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    assert loop.step() is False
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    assert loop.step() is True
    assert (service.running, service.pulled, service.kept) == (NEW, [NEW], [NEW])
    assert loop.step() is False


def test_an_update_counts_although_the_older_images_stay(
    tmp_path: Path, published: list[ImageRelease]
) -> None:
    service = FakeService()
    service.cleanup_fails = True
    loop = updater(tmp_path, service)
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    assert loop.step() is True
    applied = loop.applied()
    assert applied is not None and applied.image == NEW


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


def test_restores_the_applied_image_when_the_published_release_cannot_be_applied(
    tmp_path: Path, published: list[ImageRelease]
) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    published.append(signed(NEW, "2026-11-05T09:00:00+00:00"))
    loop.step()

    service.running = None
    published.append(DOWN)
    with pytest.raises(httpx.ConnectError):
        loop.step()
    assert service.running == NEW, "restored although the coordinator is unreachable"

    service.running = OLD
    published.append(signed(OLD, "2026-11-06T09:00:00+00:00", dev_keys("//Mallory")))
    with pytest.raises(ValueError, match="not the subnet owner"):
        loop.step()
    assert service.running == NEW, "restored although the published release is refused"

    service.running = OLD
    newest = "registry.test/openware-subnet@sha256:" + "3" * 64
    service.unpullable = {newest}
    published.append(signed(newest, "2026-11-07T09:00:00+00:00"))
    with pytest.raises(RuntimeError, match="docker pull"):
        loop.step()
    assert service.running == NEW, "restored although the newer image cannot be pulled"
    applied = loop.applied()
    assert applied is not None and applied.image == NEW


def test_a_save_that_is_interrupted_keeps_the_applied_release(
    tmp_path: Path, published: list[ImageRelease], monkeypatch: pytest.MonkeyPatch
) -> None:
    service = FakeService()
    loop = updater(tmp_path, service)
    first = signed(NEW, "2026-11-05T09:00:00+00:00")
    published.append(first)
    loop.step()

    def killed(_descriptor: int) -> None:
        raise OSError("power loss")

    newest = "registry.test/openware-subnet@sha256:" + "3" * 64
    published.append(signed(newest, "2026-11-07T09:00:00+00:00"))
    with monkeypatch.context() as patch, pytest.raises(OSError, match="power loss"):
        patch.setattr("openware_shared.files.os.fsync", killed)
        loop.step()
    assert loop.applied() == first, "applied.json still holds a whole release"
    assert updater(tmp_path, service).step() is True
