import subprocess
from pathlib import Path
from typing import Any

import pytest

from openware_updater.docker import ComposeService


def test_recreates_the_service_from_its_project_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[dict[str, Any]] = []

    def run(args: list[str], **options: Any) -> subprocess.CompletedProcess[str]:
        calls.append({"args": list(args), **options})
        return subprocess.CompletedProcess(args, 0, "", "")

    monkeypatch.setattr("openware_updater.docker.subprocess.run", run)
    ComposeService(tmp_path, "validator").run("registry.test/openware@sha256:" + "1" * 64)
    [call] = calls
    assert call["args"] == ["docker", "compose", "up", "--detach", "--no-deps", "validator"]
    assert call["cwd"] == tmp_path
    assert call["env"]["OPENWARE_IMAGE"] == "registry.test/openware@sha256:" + "1" * 64
