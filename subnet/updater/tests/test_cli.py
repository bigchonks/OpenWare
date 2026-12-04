import json
import os
from pathlib import Path
from typing import Any

import httpx
import pytest

from openware_chain.keys import dev_keys
from openware_shared.images import sign_release
from openware_shared.local_env import load_local_env
from openware_updater import cli

OWNER = dev_keys("//Owner")
IMAGE = "registry.test/openware-subnet@sha256:" + "1" * 64


@pytest.fixture
def release_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A signed release on disk, with the owner's settings unset for the test and put back after it."""
    for name in ("OPENWARE_COORDINATOR_URL", "OPENWARE_ADMIN_TOKEN"):
        monkeypatch.setenv(name, "")
        del os.environ[name]
    release = sign_release(IMAGE, 1, "2026-11-05T09:00:00+00:00", OWNER.hotkey_ss58, OWNER.sign)
    path = tmp_path / "release.json"
    path.write_text(json.dumps(release.to_json()))
    return path


def test_publish_reads_the_coordinator_and_the_token_from_the_env_file(
    tmp_path: Path, release_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_file = tmp_path / ".env.local"
    env_file.write_text(
        "OPENWARE_COORDINATOR_URL=https://coordinator.test/\nOPENWARE_ADMIN_TOKEN=secret\n"
    )
    monkeypatch.setattr(cli, "load_local_env", lambda: load_local_env(env_file))
    posted: list[dict[str, Any]] = []

    def post(url: str, **options: Any) -> httpx.Response:
        posted.append({"url": url, **options})
        return httpx.Response(200, json={}, request=httpx.Request("POST", url))

    monkeypatch.setattr(cli.httpx, "post", post)
    assert cli.main(["publish", str(release_file)]) == 0
    [call] = posted
    assert call["url"] == "https://coordinator.test/v1/admin/image"
    assert call["headers"] == {"Authorization": "Bearer secret"}
    assert call["json"]["image"] == IMAGE


def test_publish_without_a_coordinator_or_token_says_what_to_set(
    release_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli.httpx, "post", lambda *a, **k: pytest.fail("nothing is sent"))
    with pytest.raises(SystemExit, match="OPENWARE_COORDINATOR_URL and OPENWARE_ADMIN_TOKEN"):
        cli.main(["publish", str(release_file)])
    monkeypatch.setenv("OPENWARE_COORDINATOR_URL", "https://coordinator.test")
    with pytest.raises(SystemExit, match=r"subnet/\.env\.local"):
        cli.main(["publish", str(release_file)])
