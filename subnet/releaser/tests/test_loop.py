import subprocess
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from openware_releaser.build_id import build_id, digest_tree
from openware_releaser.builder import BuiltMain
from openware_releaser.client import ReleaseApi, ReleaseApiError
from openware_releaser.loop import Releaser, ReleaserSettings

TOOL_FIELDS = {"description": "", "capabilities": ["ui.theme"], "telemetry_events": []}
BUILT: list[str] = []
"""The commits the current test's releaser built, in order."""


class FakeApi(ReleaseApi):
    """Keeps builds and the staging release in memory, checking build ids as the Worker does.
    `refused` gives the status it answers an upload of a tool's build with; 0 is unreachable."""

    def __init__(self) -> None:
        self.builds: dict[tuple[str, str], list[str]] = {}
        self.staging: dict[str, Any] | None = None
        self.uploads: list[str] = []
        self.refused: dict[str, int] = {}

    def state(self) -> dict[str, Any]:
        return {"environments": {"staging": {"current": self.staging}}}

    def has_build(self, tool: str, build: str) -> bool:
        return (tool, build) in self.builds

    def upload_build(self, tool: str, build: str, root: Path) -> None:
        if tool in self.refused:
            raise ReleaseApiError(self.refused[tool], f"{tool} is refused")
        assert build_id(digest_tree(root)) == build
        self.builds[(tool, build)] = [d.path for d in digest_tree(root)]
        self.uploads.append(tool)

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]:
        assert all(self.has_build(t["id"], t["build"]) for t in tools)
        created = self.staging is None or self.staging["tools"] != tools
        if created:
            self.staging = {"id": f"release-{commit[:7]}", "commit": commit, "tools": tools}
        return {"release": self.staging, "created": created}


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
        BUILT.append(main)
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


class Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


def releaser(
    tmp_path: Path,
    origin: Path,
    api: FakeApi,
    versions: dict[str, str],
    clock: Clock | None = None,
) -> Releaser:
    settings = ReleaserSettings(
        repo_url=str(origin), state=tmp_path / "state", cache=tmp_path / "cache"
    )
    BUILT.clear()
    return Releaser(settings, api, fake_build(versions, tmp_path / "builds"), clock or Clock())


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


def test_a_tool_whose_build_cannot_be_released_does_not_hold_the_others_back(
    tmp_path: Path, origin: Path
) -> None:
    api = FakeApi()
    versions = {"alpha": "1", "beta": "1"}
    loop = releaser(tmp_path, origin, api, versions)
    loop.run_once()
    assert api.staging is not None
    before = {tool["id"]: tool for tool in api.staging["tools"]}

    versions.update(alpha="2", beta="2", gamma="1", delta="1")
    second = commit(origin, "two")
    leaking = tmp_path / "builds" / second / "tools/beta/dist"
    leaking.mkdir(parents=True)
    (leaking / "environ").symlink_to("/proc/self/environ")
    api.refused = {"gamma": 413}
    assert loop.run_once() is True
    by_id = {tool["id"]: tool for tool in api.staging["tools"]}
    assert by_id["alpha"]["commit"] == second and by_id["delta"]["commit"] == second
    assert by_id["beta"] is before["beta"], "the entry staging had, exactly as it was"
    assert "gamma" not in by_id, "nothing earlier to stay at"
    assert api.uploads[2:] == ["alpha", "delta"]
    assert loop.run_once() is False


def test_a_desktop_tool_is_left_out_whatever_its_dist_folder_holds(
    tmp_path: Path, origin: Path
) -> None:
    api = FakeApi()
    loop = releaser(tmp_path, origin, api, {"alpha": "1", "desk": "1"})
    main = loop.fetch_main()
    built = loop.build(loop.mirror, main, tmp_path / "cache")
    committed = built.root / "tools/desk/dist"
    (committed / "downloads.json").write_text('[{"os": "windows", "file": "setup.exe"}]')
    (committed / "version.txt").write_text("999999.999999.999999\n")

    released = loop.release(replace(built, native=frozenset({"tools/desk"})))

    assert [tool["id"] for tool in released["release"]["tools"]] == ["alpha"]
    assert api.uploads == ["alpha"]


def test_the_openware_app_the_owner_published_stays_in_each_release(
    tmp_path: Path, origin: Path
) -> None:
    api = FakeApi()
    versions = {"alpha": "1"}
    loop = releaser(tmp_path, origin, api, versions)
    app = {"id": "openware", "build": "a" * 32, "commit": "c" * 40, "downloads": []}
    api.builds[("openware", app["build"])] = []
    api.staging = {"id": "by-hand", "commit": "c" * 40, "tools": [app]}

    loop.run_once()
    versions["alpha"] = "2"
    commit(origin, "two")
    loop.run_once()

    assert api.staging is not None
    assert [tool["id"] for tool in api.staging["tools"]] == ["alpha", "openware"]
    assert api.staging["tools"][1] is app


def test_a_failure_that_is_not_about_a_build_holds_no_tool_back_and_is_tried_again(
    tmp_path: Path, origin: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api, clock = FakeApi(), Clock()
    loop = releaser(tmp_path, origin, api, {"alpha": "1"}, clock)

    def no_git(*_: object) -> str:
        raise OSError("Cannot allocate memory")

    with monkeypatch.context() as patched:
        patched.setattr("openware_releaser.loop.tool_version", no_git)
        with pytest.raises(OSError, match="allocate"):
            loop.run_once()
    assert api.staging is None, "nothing is released without the tool"
    clock.now += 30
    assert loop.run_once() is True
    assert api.staging is not None and [t["id"] for t in api.staging["tools"]] == ["alpha"]


@pytest.mark.parametrize("status", [500, 401])
def test_a_failed_release_is_tried_again_ever_more_slowly_until_main_moves(
    tmp_path: Path, origin: Path, status: int
) -> None:
    api, clock = FakeApi(), Clock()
    api.refused = {"beta": status}
    loop = releaser(tmp_path, origin, api, {"alpha": "1", "beta": "1"}, clock)
    first = git(origin, "rev-parse", "HEAD")
    for wait in (30, 60, 120, 240, 480, 600, 600):
        with pytest.raises(ReleaseApiError):
            loop.run_once()
        clock.now += wait - 1
        assert loop.run_once() is False, f"waits {wait} s"
        clock.now += 1
    assert api.staging is None and len(BUILT) == 7 and set(BUILT) == {first}

    second = commit(origin, "two")
    with pytest.raises(ReleaseApiError):
        loop.run_once()
    assert BUILT[-1] == second, "a new commit is tried at once"
    clock.now += 30
    api.refused = {}
    assert loop.run_once() is True and api.staging is not None


def test_an_unreachable_release_service_is_tried_again_on_the_next_pass(
    tmp_path: Path, origin: Path
) -> None:
    api = FakeApi()
    api.refused = {"alpha": 0}
    loop = releaser(tmp_path, origin, api, {"alpha": "1"})
    for _ in range(3):
        with pytest.raises(ReleaseApiError):
            loop.run_once()
    assert len(BUILT) == 3
    api.refused = {}
    assert loop.run_once() is True


def side_commit(origin: Path) -> str:
    """A commit the mirror holds that is not in main's history."""
    git(origin, "checkout", "--quiet", "-b", "side")
    made = commit(origin, "side")
    git(origin, "checkout", "--quiet", "main")
    return made


@pytest.mark.parametrize("stamped", ["0" * 40, "f" * 40, "side", "--output=/tmp/x", None])
def test_an_unchanged_build_whose_staging_entry_names_a_commit_off_main_takes_the_built_commit(
    tmp_path: Path, origin: Path, stamped: str | None
) -> None:
    """Staging can be published by hand from any tree, which stamps whatever commit it was at."""
    api = FakeApi()
    loop = releaser(tmp_path, origin, api, {"alpha": "1"})
    loop.run_once()
    assert api.staging is not None
    api.staging["tools"][0]["commit"] = side_commit(origin) if stamped == "side" else stamped
    second = commit(origin, "two")
    assert loop.run_once() is True
    assert api.staging["tools"][0]["commit"] == second
    assert api.uploads == ["alpha"]


def test_build_output_is_read_only_from_the_tool_folder_inside_the_clone(tmp_path: Path) -> None:
    root, outside = tmp_path / "repo", tmp_path / "outside"
    (root / "tools/alpha/dist").mkdir(parents=True)
    (outside / "dist").mkdir(parents=True)
    (root / "tools/beta").symlink_to(outside, target_is_directory=True)
    built = BuiltMain("c" * 40, root, [])
    assert built.dist({"id": "alpha", "dir": "tools/alpha"}) == root / "tools/alpha/dist"
    for tool in (
        {"id": "alpha", "dir": "../outside"},
        {"id": "alpha", "dir": "tools/alpha/../../../outside"},
        {"id": "..", "dir": "tools/.."},
        {"id": "beta", "dir": "tools/beta"},
    ):
        with pytest.raises(ValueError, match=r"registered in|outside the repository"):
            built.dist(tool)
