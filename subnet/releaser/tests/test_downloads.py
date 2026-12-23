import json
import shutil
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from openware_harness.local.base import PackageSettings
from openware_releaser import downloads
from openware_releaser.downloads import Downloads
from openware_releaser.loop import Releaser, ReleaserSettings
from openware_shared.projects import Project
from releaser.tests.test_loop import FakeApi, fake_build, git

KEY = "cd" * 32
PAGES: set[str] = set()
"""The native tools whose packaging also makes a browser page."""
SITES = (("stable", "https://openware.example"), ("preview", "https://staging.openware.example"))


class SigningApi(FakeApi):
    def __init__(self, public_key: str | None = KEY) -> None:
        super().__init__()
        self.public_key = public_key
        self.signed: list[tuple[str, str, str, str]] = []

    def signing_key(self) -> str | None:
        return self.public_key

    def sign(self, tool: str, version: str, system: str, sha256: str) -> str:
        self.signed.append((tool, version, system, sha256))
        return "ab" * 64


def project(tool: str, kind: str) -> Project:
    return Project(tool, (f"tools/{tool}/**",), 0.5, (), (), kind)  # type: ignore[arg-type]


@pytest.fixture
def packaging(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> list[tuple[str, str, PackageSettings]]:
    """Stand-ins for the packaging sandbox: each writes its downloads into the dist folder and
    has them signed as the real functions do, and notes what it packaged with which settings."""
    made: list[tuple[str, str, PackageSettings]] = []
    projects = {"app": project("app", "native"), "web": project("web", "browser")}
    monkeypatch.setattr(downloads, "load_projects", lambda _root: projects)

    def write(commit: str, name: str, settings: PackageSettings, signer: Any) -> str:
        made.append((commit, name, settings))
        dist = tmp_path / "builds" / commit / "tools" / name / "dist"
        if name == "app":
            # As the script does: nothing that came with the commit is left, and the page is made
            # beside the downloads when the tool also builds for the browser.
            shutil.rmtree(dist, ignore_errors=True)
        dist.mkdir(parents=True, exist_ok=True)
        if name in PAGES:
            (dist / "index.html").write_text("page")
        (dist / f"{name}-linux-x86_64.tar.gz").write_text(f"{name} {settings.version}")
        signature = signer(name, settings.version, "linux", "0" * 64)
        listed = [{"os": "linux", "file": f"{name}-linux-x86_64.tar.gz", "signature": signature}]
        (dist / "downloads.json").write_text(json.dumps(listed))
        (dist / "version.txt").write_text(f"{settings.version}\n")
        marker = tmp_path / "builds" / f"packaged-{commit}-{name}"
        outcome = f"linux: packaged {name}-linux-x86_64.tar.gz, 5 bytes"
        marker.write_text(outcome)
        return outcome

    monkeypatch.setattr(
        downloads,
        "package_native",
        lambda _c, commit, name, _s, settings, signer: write(commit, name, settings, signer),
    )
    monkeypatch.setattr(
        downloads,
        "package_window",
        lambda _c, commit, name, _s, settings, _f, signer: write(commit, name, settings, signer),
    )
    monkeypatch.setattr(downloads, "window_key", lambda *_: "window-key")
    monkeypatch.setattr(downloads, "build_runtime", lambda *_: "linux: built window")
    monkeypatch.setattr(
        downloads,
        "package_outcome",
        lambda _c, commit, name: (tmp_path / "builds" / f"packaged-{commit}-{name}").read_text(),
    )
    return made


def releaser(tmp_path: Path, origin: Path, api: SigningApi) -> Releaser:
    settings = ReleaserSettings(
        repo_url=str(origin),
        state=tmp_path / "state",
        cache=tmp_path / "cache",
        downloads=Downloads(SITES, ("linux",)),
    )
    build = fake_build({"app": "1", "web": "1"}, tmp_path / "builds")

    def built_with_native(mirror: Path, main: str, cache: Path) -> Any:
        return replace(build(mirror, main, cache), native=frozenset({"tools/app"}))

    return Releaser(settings, api, built_with_native)


@pytest.fixture
def origin(tmp_path: Path) -> Path:
    work = tmp_path / "origin"
    work.mkdir()
    git(work, "init", "--quiet", "--initial-branch=main")
    for path in ("tools/app/src/main.rs", "tools/web/src/main.ts", "README"):
        (work / path).parent.mkdir(parents=True, exist_ok=True)
        (work / path).write_text(path)
    git(work, "add", ".")
    git(work, "commit", "--quiet", "-m", "one")
    return work


def test_a_native_tool_with_a_browser_page_is_released_for_both(
    tmp_path: Path,
    origin: Path,
    packaging: list[tuple[str, str, PackageSettings]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(globals(), "PAGES", {"app"})
    api = SigningApi()
    assert releaser(tmp_path, origin, api).run_once()
    assert api.staging is not None
    app = next(tool for tool in api.staging["tools"] if tool["id"] == "app")
    assert app["browser"] is True and app["downloads"]


def test_desktop_tools_and_desktop_versions_are_packaged_signed_and_released(
    tmp_path: Path, origin: Path, packaging: list[tuple[str, str, PackageSettings]]
) -> None:
    api = SigningApi()
    loop = releaser(tmp_path, origin, api)
    assert loop.run_once()
    assert api.staging is not None
    by_id = {tool["id"]: tool for tool in api.staging["tools"]}
    assert set(by_id) == {"app", "web"}
    assert by_id["app"]["downloads"][0]["signature"] == "ab" * 64
    assert "browser" not in by_id["app"]
    assert by_id["web"]["browser"] is True and by_id["web"]["downloads"]
    assert {settings.public_key for _, _, settings in packaging} == {KEY}
    assert {settings.sites for _, _, settings in packaging} == {SITES}
    assert sorted(name for _, name, _ in packaging) == ["app", "web"]
    assert sorted(tool for tool, *_ in api.signed) == ["app", "web"]


def test_downloads_stand_until_what_they_are_built_from_changes(
    tmp_path: Path, origin: Path, packaging: list[tuple[str, str, PackageSettings]]
) -> None:
    api = SigningApi()
    loop = releaser(tmp_path, origin, api)
    loop.run_once()
    assert api.staging is not None
    first = {tool["id"]: tool for tool in api.staging["tools"]}
    (origin / "README").write_text("docs only")
    git(origin, "commit", "--quiet", "-am", "docs")
    loop.run_once()
    assert len(packaging) == 2, "nothing either is built from changed"
    assert {tool["id"]: tool for tool in api.staging["tools"]} == first

    (origin / "tools/app/src/main.rs").write_text("fn main() { changed() }")
    git(origin, "commit", "--quiet", "-am", "app")
    loop.run_once()
    assert [name for _, name, _ in packaging[2:]] == ["app"]
    assert packaging[2][2].version != packaging[0][2].version


def test_nothing_is_packaged_while_the_service_holds_no_key(
    tmp_path: Path, origin: Path, packaging: list[tuple[str, str, PackageSettings]]
) -> None:
    api = SigningApi(public_key=None)
    loop = releaser(tmp_path, origin, api)
    loop.run_once()
    assert api.staging is not None
    assert [tool["id"] for tool in api.staging["tools"]] == ["web"], "the desktop tool waits"
    assert "downloads" not in api.staging["tools"][0] and packaging == []


def test_packaging_reads_its_settings_from_the_environment() -> None:
    assert Downloads.from_env({}) is None
    env = {
        "OPENWARE_DOWNLOADS": "true",
        "OPENWARE_UPDATE_STABLE": "https://openware.example",
        "OPENWARE_UPDATE_PREVIEW": "https://staging.openware.example",
    }
    assert Downloads.from_env(env) == Downloads(SITES, ("windows", "linux"))
    assert Downloads.from_env(env | {"OPENWARE_DOWNLOAD_SYSTEMS": "linux"}) == Downloads(
        SITES, ("linux",)
    )
    with pytest.raises(ValueError, match="OPENWARE_UPDATE_STABLE"):
        Downloads.from_env({"OPENWARE_DOWNLOADS": "true"})
