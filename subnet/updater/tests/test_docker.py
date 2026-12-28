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


def test_removes_the_older_images_of_the_same_name(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    name = "registry.test/openware"
    now, old, in_use = (f"sha256:{digit * 64}" for digit in "123")
    calls: list[list[str]] = []

    def run(args: list[str], **options: Any) -> subprocess.CompletedProcess[str]:
        calls.append(list(args))
        if args[2] == "ls":
            return subprocess.CompletedProcess(args, 0, f"{now}\n{old}\n{in_use}\n<none>\n", "")
        code = 1 if args[-1].endswith(in_use) else 0
        return subprocess.CompletedProcess(args, code, "", "a container is using it")

    monkeypatch.setattr("openware_updater.docker.subprocess.run", run)
    ComposeService(tmp_path, "validator").remove_older(f"{name}@{now}")
    assert calls[0][-1] == name, "only images of this name"
    removed = [["docker", "image", "rm", f"{name}@{digest}"] for digest in (old, in_use)]
    assert calls[1:] == removed, "never the current one, and never by force"
