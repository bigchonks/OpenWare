from pathlib import Path
from typing import Any, ClassVar

import pytest

from openware_harness.sandbox import packaging
from openware_harness.sandbox.docker import Mount, StepResult


def _tree(root: Path) -> Path:
    for name, text in {
        "rust-toolchain.toml": '[toolchain]\nchannel = "stable"\n',
        "scripts/native-vendor-patch.sh": "one",
        "tools/app/Cargo.toml": "[package]\n",
        "tools/app/Cargo.lock": "one",
        "packages/native-sdk/Cargo.toml": "[package]\n",
        "apps/window/Cargo.toml": "[package]\n",
        "apps/window/Cargo.lock": "window",
        "tools/app/src/main.rs": "fn main() {}",
    }.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(text)
    return root


def test_the_image_is_named_by_the_toolchain_the_lockfiles_and_the_crate_patch(
    tmp_path: Path,
) -> None:
    root = _tree(tmp_path)
    tag = packaging.packaging_tag(root)
    assert tag.startswith("openware-packaging:")
    (root / "tools/app/src/main.rs").write_text("fn main() { changed() }")
    assert packaging.packaging_tag(root) == tag, "a tool's code is no input of the image"
    for name in (
        "tools/app/Cargo.lock",
        "apps/window/Cargo.lock",
        "rust-toolchain.toml",
        "scripts/native-vendor-patch.sh",
    ):
        (root / name).write_text((root / name).read_text() + "\n# changed")
        assert packaging.packaging_tag(root) != tag, name
        tag = packaging.packaging_tag(root)


class FakeContainer:
    made: ClassVar[list["FakeContainer"]] = []

    def __init__(self, image: str, limits: Any, mounts: list[Mount], env: dict[str, str]) -> None:
        self.image, self.mounts, self.env = image, mounts, env
        self.scripts: list[str] = []
        FakeContainer.made.append(self)

    def __enter__(self) -> "FakeContainer":
        return self

    def __exit__(self, *_: object) -> None:
        pass

    def run(self, script: str, timeout: float) -> StepResult:
        self.scripts.append(script)
        return StepResult(0, "linux: packaged app-linux-x86_64.tar.gz, 4 bytes\n")


def test_a_step_sees_the_repository_its_folders_and_its_settings_and_nothing_else(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repo, runtime, scratch, given = tmp_path / "repo", tmp_path / "runtime", tmp_path / "new", []
    (repo / "tools/app").mkdir(parents=True)
    runtime.mkdir()
    monkeypatch.setattr(packaging, "ensure_packaging_image", lambda _: "openware-packaging:x")
    monkeypatch.setattr(packaging, "Container", FakeContainer)
    monkeypatch.setattr(packaging, "give_to_sandbox", given.append)
    monkeypatch.setattr(packaging, "sandbox_user", lambda: (-1, -1))
    log = tmp_path / "logs/step.log"
    result = packaging.run_packaging(
        ("bash", "scripts/window-runtime.sh", "--out", str(scratch), "linux"),
        repo,
        {"OPENWARE_APP_VERSION": "0.1.2", "OPENWARE_WINDOW_RUNTIME": f"{runtime}/"},
        log,
        60,
        writes=(repo / "tools/app", scratch),
        reads=(runtime,),
    )
    assert result.ok and log.read_text().startswith("linux: packaged")
    container = FakeContainer.made[-1]
    assert container.image == "openware-packaging:x"
    assert container.mounts == [
        Mount(repo, "/w/repo", read_only=False),
        Mount(scratch, "/w/write-0", read_only=False),
        Mount(runtime, "/w/read-0"),
    ], "this machine's paths, wherever they are, are not where the sandbox sees them"
    assert container.env == {
        "OPENWARE_APP_VERSION": "0.1.2",
        "OPENWARE_WINDOW_RUNTIME": "/w/read-0/",
        "TMPDIR": "/w/repo/target/tmp",
    }
    assert container.scripts == [
        "mkdir -p /w/repo/target/tmp && cd /w/repo && "
        "bash scripts/window-runtime.sh --out /w/write-0 linux"
    ]
    assert given == [repo, repo / "tools/app", scratch], "build scripts write beside their sources"
