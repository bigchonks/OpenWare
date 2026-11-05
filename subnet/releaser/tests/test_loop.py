import subprocess
from pathlib import Path
from typing import Any

import pytest

from suite_releaser.build_id import build_id, digest_tree
from suite_releaser.builder import BuiltMain
from suite_releaser.client import ReleaseApi
from suite_releaser.loop import Releaser, ReleaserSettings

TOOL_FIELDS = {"description": "", "capabilities": ["ui.theme"], "telemetry_events": []}


class FakeApi(ReleaseApi):
    """Keeps builds and the staging release in memory, checking build ids as the Worker does."""

    def __init__(self) -> None:
        self.builds: dict[tuple[str, str], list[str]] = {}
        self.staging: dict[str, Any] | None = None
        self.uploads: list[str] = []
        self.disabled: list[str] = []

    def state(self) -> dict[str, Any]:
        return {"environments": {"staging": {"current": self.staging}}}

    def has_build(self, tool: str, build: str) -> bool:
        return (tool, build) in self.builds

    def upload_build(self, tool: str, build: str, root: Path) -> None:
        assert build_id(digest_tree(root)) == build
        self.builds[(tool, build)] = [d.path for d in digest_tree(root)]
        self.uploads.append(tool)

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]:
        assert all(self.has_build(t["id"], t["build"]) for t in tools)
        created = self.staging is None or self.staging["tools"] != tools
        if created:
            self.staging = {"id": f"release-{commit[:7]}", "commit": commit, "tools": tools}
        return {"release": self.staging, "created": created}

    def set_disabled(self, tools: list[str]) -> None:
        self.disabled = tools


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=repo, capture_output=True, text=True, check=True,
    ).stdout.strip()  # fmt: skip


@pytest.fixture
def origin(tmp_path: Path) -> Path:
    work = tmp_path / "origin"
    work.mkdir()
    git(work, "init", "--quiet", "--initial-branch=main")
    (work / "README").write_text("one")
    git(work, "add", ".")
    git(work, "commit", "--quiet", "-m", "one")
    return work


def commit(origin: Path, text: str) -> str:
    (origin / "README").write_text(text)
    git(origin, "commit", "--quiet", "-am", text)
    return git(origin, "rev-parse", "HEAD")


def fake_build(versions: dict[str, str], root: Path):
    def build(_mirror: Path, main: str, _cache: Path) -> BuiltMain:
        tools = []
        for tool, version in versions.items():
            dist = root / main / "tools" / tool / "dist"
            dist.mkdir(parents=True, exist_ok=True)
            (dist / "index.html").write_text(f"{tool} {version}")
            tools.append(
                {"id": tool, "name": tool, "project": tool, "dir": f"tools/{tool}", **TOOL_FIELDS}
            )
        return BuiltMain(main, root / main, tools)

    return build


def releaser(tmp_path: Path, origin: Path, api: FakeApi, versions: dict[str, str]) -> Releaser:
    settings = ReleaserSettings(
        repo_url=str(origin), state=tmp_path / "state", cache=tmp_path / "cache"
    )
    return Releaser(settings, api, fake_build(versions, tmp_path / "builds"))


def test_releases_each_new_commit_once_and_uploads_only_changed_builds(
    tmp_path: Path, origin: Path
) -> None:
    api = FakeApi()
    versions = {"alpha": "1", "beta": "1"}
    loop = releaser(tmp_path, origin, api, versions)
    first = git(origin, "rev-parse", "HEAD")

    assert loop.run_once() is True
    assert sorted(api.uploads) == ["alpha", "beta"]
    assert api.staging is not None and api.staging["commit"] == first
    assert loop.run_once() is False

    versions["beta"] = "2"
    second = commit(origin, "two")
    assert loop.run_once() is True
    assert api.uploads[2:] == ["beta"]
    by_id = {tool["id"]: tool for tool in api.staging["tools"]}
    assert by_id["alpha"]["commit"] == first
    assert by_id["beta"]["commit"] == second


def test_a_commit_that_changes_no_build_keeps_the_release(tmp_path: Path, origin: Path) -> None:
    api = FakeApi()
    loop = releaser(tmp_path, origin, api, {"alpha": "1"})
    loop.run_once()
    release = api.staging
    commit(origin, "docs only")
    assert loop.run_once() is True
    assert api.staging is release
    assert api.uploads == ["alpha"]


def test_copies_turned_off_tools_from_the_coordinator(
    tmp_path: Path, origin: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api = FakeApi()
    loop = releaser(tmp_path, origin, api, {"alpha": "1"})
    object.__setattr__(loop.settings, "coordinator_url", "http://coordinator")

    class Response:
        def raise_for_status(self) -> "Response":
            return self

        def json(self) -> dict[str, list[str]]:
            return {"disabled_tools": ["alpha"]}

    monkeypatch.setattr("suite_releaser.loop.httpx.get", lambda *_a, **_k: Response())
    loop.run_once()
    assert api.disabled == ["alpha"]
