from pathlib import Path

import pytest

from coordinator.tests.loop_fixture import Loop
from suite_chain.keys import dev_keys
from suite_coordinator.mirror import MirrorWorker
from suite_harness.git import run_git
from suite_shared.images import sign_release

pytestmark = pytest.mark.loop

IMAGE = "registry.test/suite-subnet@sha256:"
ADMIN = {"authorization": "Bearer secret"}


def test_only_newer_owner_signed_images_are_published(tmp_path: Path) -> None:
    loop = Loop(tmp_path, ["Alice"])
    owner = dev_keys("//Owner")
    assert loop.chain.owner == owner.hotkey_ss58

    def release(digit: str, at: str, uri: str | None = None) -> dict[str, object]:
        keys = dev_keys(uri) if uri else owner
        signed = sign_release(IMAGE + digit * 64, 1, at, keys.hotkey_ss58, keys.sign)
        return signed.to_json()

    assert loop.http.get("/v1/image").status_code == 404
    first = release("1", "2026-11-05T09:00:00+00:00")
    assert loop.http.post("/v1/admin/image", json=first).status_code == 401
    assert loop.http.post("/v1/admin/image", json=first, headers=ADMIN).status_code == 200
    assert loop.http.get("/v1/image").json() == first

    forged = release("2", "2026-11-06T09:00:00+00:00", "//Mallory")
    assert loop.http.post("/v1/admin/image", json=forged, headers=ADMIN).status_code == 400
    older = release("3", "2026-11-04T09:00:00+00:00")
    assert loop.http.post("/v1/admin/image", json=older, headers=ADMIN).status_code == 409
    assert len(loop.http.get("/v1/images").json()) == 1


def test_main_is_mirrored_to_the_public_repository_after_each_merge(tmp_path: Path) -> None:
    loop = Loop(tmp_path, ["Alice"])
    public = tmp_path / "public.git"
    run_git(tmp_path, "init", "--quiet", "--bare", str(public))
    mirror = MirrorWorker(loop.coordinator, str(public))
    assert mirror.step() is True
    assert mirror.step() is False
    loop.worker.tick()
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "split",
                ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
            )
        ],
    )
    loop.close_round()
    assert mirror.step() is True
    assert run_git(public, "rev-parse", "refs/heads/main").strip() == loop.main()
