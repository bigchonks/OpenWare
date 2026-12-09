import json
import subprocess
from pathlib import Path
from typing import Any

from devsim.tests.sim_fixture import GIT
from openware_devsim import gitrepo
from openware_devsim.promote import Promoter
from openware_devsim.publish import Publisher
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_harness.local.base import PACKAGE_INPUTS, WINDOW_INPUTS
from openware_releaser.build_id import build_id, digest_tree
from openware_releaser.version import tool_version

OTHER = {
    "id": "example",
    "name": "Example",
    "description": "",
    "project": "example",
    "capabilities": [],
    "telemetry_events": [],
    "build": "e" * 32,
    "commit": "0" * 40,
}


class FakeReleases:
    def __init__(
        self,
        staging: list[dict[str, Any]],
        production: list[dict[str, Any]],
        public_key: str | None = None,
    ) -> None:
        self.current = {"staging": staging, "production": production}
        self.public_key = public_key
        """The public half of the service's signing key, when it holds one."""
        self.builds: set[tuple[str, str]] = set()
        self.calls: list[str] = []
        self.schedule: dict[str, Any] | None = None
        """The promotion schedule, when the service's state names one."""

    def state(self) -> dict[str, Any]:
        found: dict[str, Any] = {
            "environments": {
                env: {"current": {"commit": "0" * 40, "tools": tools}}
                for env, tools in self.current.items()
            }
        }
        return found if self.schedule is None else found | {"schedule": dict(self.schedule)}

    def set_schedule(self, enabled: bool, hours_utc: list[int]) -> dict[str, Any]:
        self.schedule = {"enabled": enabled, "hours_utc": hours_utc}
        self.calls.append(f"schedule {'on' if enabled else 'off'}")
        return {"schedule": self.schedule}

    def has_build(self, tool: str, build: str) -> bool:
        return (tool, build) in self.builds

    def upload_build(self, tool: str, build: str, root: Path) -> None:
        self.builds.add((tool, build))
        self.calls.append(f"upload {tool}")

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]:
        self.current["staging"] = tools
        self.calls.append(f"publish {commit[:6]}")
        return {"release": {"id": f"r-{commit[:6]}"}, "created": True}

    def promote(self) -> dict[str, Any]:
        self.current["production"] = list(self.current["staging"])
        self.calls.append("promote")
        return {"release": {"id": "p"}, "promoted": True}

    def signing_key(self) -> str | None:
        return self.public_key

    def sign(self, tool: str, version: str, system: str, sha256: str) -> str:
        self.calls.append(f"sign {tool} {version} {system}")
        return "ab" * 64


def built(root: Path, content: str) -> Path:
    """A built tree as prepare_base leaves it, with the registry already cached."""
    tree = root / "repo"
    (tree / "tools/pdf-toolkit/dist").mkdir(parents=True)
    (tree / "tools/pdf-toolkit/dist/index.html").write_text(content)
    entry = {
        "id": "pdf-toolkit",
        "name": "PDF toolkit",
        "description": "d",
        "project": "pdf-toolkit",
        "capabilities": [],
        "telemetry_events": [],
        "dir": "tools/pdf-toolkit",
    }
    (root / "registry.json").write_text(json.dumps([entry]))
    return tree


def test_reconcile_restores_production_through_staging_then_staging(
    settings: Settings, tmp_path: Path
) -> None:
    production = gitrepo.head(settings.repo, "production")
    clone = tmp_path / "clone"
    subprocess.run(
        [*GIT, "clone", "-q", "--branch", "staging", str(settings.repo), str(clone)], check=True
    )
    subprocess.run([*GIT, "commit", "-q", "--allow-empty", "-m", "merge"], cwd=clone, check=True)
    subprocess.run([*GIT, "push", "-q", "origin", "HEAD:staging"], cwd=clone, check=True)
    staging = gitrepo.head(settings.repo, "staging")
    trees = {production: built(tmp_path / "prod", "old"), staging: built(tmp_path / "stag", "new")}
    stale = OTHER | {"id": "pdf-toolkit", "project": "pdf-toolkit", "build": "f" * 32}
    api = FakeReleases([OTHER, stale], [OTHER, stale])
    store = Store(settings.db)
    publisher = Publisher(settings.repo, store, lambda: ("pdf-toolkit",), trees.get, api)

    actions = publisher.reconcile()

    prod_build = build_id(digest_tree(trees[production] / "tools/pdf-toolkit/dist"))
    staging_build = build_id(digest_tree(trees[staging] / "tools/pdf-toolkit/dist"))
    assert actions == [
        f"production restored to {production[:9]}",
        f"staging published at {staging[:9]}",
    ]
    assert api.calls == [
        "upload pdf-toolkit",
        f"publish {production[:6]}",
        "promote",
        "upload pdf-toolkit",
        f"publish {staging[:6]}",
    ]
    assert {t["id"]: t["build"] for t in api.current["production"]} == {
        "example": OTHER["build"],
        "pdf-toolkit": prod_build,
    }
    assert {t["id"]: t["build"] for t in api.current["staging"]} == {
        "example": OTHER["build"],
        "pdf-toolkit": staging_build,
    }
    assert next(t for t in api.current["staging"] if t["id"] == "pdf-toolkit")["commit"] == staging
    assert publisher.reconcile() == []
    assert [row["environment"] for row in store.published("staging")] == ["staging", "staging"]


def test_without_a_build_nothing_is_published(settings: Settings) -> None:
    api = FakeReleases([OTHER], [OTHER])
    publisher = Publisher(
        settings.repo, Store(settings.db), lambda: ("pdf-toolkit",), lambda _: None, api
    )
    assert publisher.reconcile() == []
    assert api.calls == []


def test_a_packaged_desktop_tool_is_published_with_the_downloads_its_build_lists(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    tree = built(tmp_path / "stag", "new")
    downloads = [
        {"os": "linux", "arch": "x86_64", "file": "editor.tar.gz", "size": 3, "sha256": "a" * 64}
    ]
    registry = json.loads((tmp_path / "stag/registry.json").read_text())
    desktop = registry[0] | {"id": "editor", "project": "editor", "dir": "tools/editor"}
    (tmp_path / "stag/registry.json").write_text(json.dumps([*registry, desktop]))
    api = FakeReleases([], [])
    packaged: set[tuple[str, str]] = set()
    publisher = Publisher(
        settings.repo,
        Store(settings.db),
        lambda: ("pdf-toolkit", "editor"),
        {staging: tree}.get,
        api,
        native=lambda project: project == "editor",
        packaged=lambda commit, project: (commit, project) in packaged,
    )

    publisher.ensure_staging(staging)
    assert [t["id"] for t in api.current["staging"]] == ["pdf-toolkit"]

    (tree / "tools/editor/dist").mkdir(parents=True)
    (tree / "tools/editor/dist/editor.tar.gz").write_text("app")
    (tree / "tools/editor/dist/downloads.json").write_text(json.dumps(downloads))
    publisher.ensure_staging(staging)
    assert [t["id"] for t in api.current["staging"]] == ["pdf-toolkit"], (
        "a dist folder that packaging did not write came with the commit"
    )

    packaged.add((staging, "editor"))
    publisher.ensure_staging(staging)

    entries = {t["id"]: t for t in api.current["staging"]}
    assert entries["editor"]["downloads"] == downloads
    assert "downloads" not in entries["pdf-toolkit"]
    assert api.calls[-2:] == ["upload editor", f"publish {staging[:6]}"]
    assert "version" not in entries["editor"], "packaged without a version"

    (tree / "tools/editor/dist/version.txt").write_text("0.3.7\n")
    publisher.ensure_staging(staging)
    assert next(t for t in api.current["staging"] if t["id"] == "editor")["version"] == "0.3.7"


def test_a_browser_tool_cannot_name_downloads_or_its_version_in_its_build(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    tree = built(tmp_path / "stag", "new")
    dist = tree / "tools/pdf-toolkit/dist"
    (dist / "downloads.json").write_text('[{"os": "windows", "file": "setup.exe"}]')
    (dist / "version.txt").write_text("999999.999999.999999\n")
    api = FakeReleases([], [])
    publisher = Publisher(
        settings.repo, Store(settings.db), lambda: ("pdf-toolkit",), {staging: tree}.get, api
    )
    publisher.ensure_staging(staging)
    entry = api.current["staging"][0]
    assert "downloads" not in entry and "browser" not in entry
    version = tool_version(settings.repo, staging, "tools/pdf-toolkit", WINDOW_INPUTS)
    assert entry["version"] == version


def test_a_browser_tool_gets_its_desktop_version_once_packaging_wrote_the_downloads(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    tree = built(tmp_path / "stag", "new")
    dist = tree / "tools/pdf-toolkit/dist"
    api = FakeReleases([], [])
    packaged: set[tuple[str, str]] = set()
    publisher = Publisher(
        settings.repo,
        Store(settings.db),
        lambda: ("pdf-toolkit",),
        {staging: tree}.get,
        api,
        packaged=lambda commit, project: (commit, project) in packaged,
    )
    publisher.ensure_staging(staging)
    alone = api.current["staging"][0]
    assert "downloads" not in alone and "browser" not in alone, "the browser app does not wait"

    downloads = [
        {"os": "windows", "arch": "x86_64", "file": "pdf-toolkit-windows-x86_64.exe", "size": 3,
         "sha256": "a" * 64, "signature": "b" * 128}
    ]  # fmt: skip
    (dist / "pdf-toolkit-windows-x86_64.exe").write_text("app")
    (dist / "downloads.json").write_text(json.dumps(downloads))
    (dist / "version.txt").write_text("0.0.7\n")
    packaged.add((staging, "pdf-toolkit"))
    publisher.ensure_staging(staging)
    entry = api.current["staging"][0]
    assert entry["downloads"] == downloads and entry["browser"] is True
    assert entry["version"] == "0.0.7", "the version the downloads were signed with"
    assert entry["build"] == build_id(digest_tree(dist)) != alone["build"]
    assert api.calls == [
        "upload pdf-toolkit",
        f"publish {staging[:6]}",
        "upload pdf-toolkit",
        f"publish {staging[:6]}",
    ]
    publisher.ensure_staging(staging)
    assert len(api.calls) == 4, "a packaged head is published once more and then stands"


def test_an_entry_carries_the_tools_version_and_its_latest_changes(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    changes = [
        {"version": "0.0.1", "date": "2026-11-14T00:00:00+00:00", "added": ["A"], "fixed": []}
    ]
    asked: list[tuple[str, str, tuple[str, ...], str]] = []

    class Changes:
        def changes(self, project: str, tool_dir: str, inputs: Any, commit: str) -> Any:
            asked.append((project, tool_dir, tuple(inputs), commit))
            return changes

    api = FakeReleases([], [])
    publisher = Publisher(
        settings.repo,
        Store(settings.db),
        lambda: ("pdf-toolkit",),
        {staging: built(tmp_path / "stag", "new")}.get,
        api,
        Changes(),  # type: ignore[arg-type]
    )
    publisher.ensure_staging(staging)
    entry = api.current["staging"][0]
    expected = tool_version(settings.repo, staging, "tools/pdf-toolkit", WINDOW_INPUTS)
    assert entry["version"] == expected and expected.count(".") == 2
    assert entry["changes"] == changes
    assert asked[0] == ("pdf-toolkit", "tools/pdf-toolkit", WINDOW_INPUTS, staging)
    assert publisher.inputs("pdf-toolkit") == WINDOW_INPUTS, "the shell and the desktop window"

    native = Publisher(
        settings.repo, Store(settings.db), lambda: (), lambda _: None, api, None, lambda _: True
    )
    assert native.inputs("editor") == PACKAGE_INPUTS


def test_the_sim_turns_scheduled_promotion_off_since_it_promotes_after_its_own_test(
    settings: Settings,
) -> None:
    api = FakeReleases([OTHER], [OTHER])
    api.schedule = {"enabled": True, "hours_utc": [9, 21]}
    publisher = Publisher(
        settings.repo, Store(settings.db), lambda: ("pdf-toolkit",), lambda _: None, api
    )
    assert publisher.reconcile() == ["scheduled promotion turned off"]
    assert api.schedule == {"enabled": False, "hours_utc": [9, 21]}, "the hours stay as set"
    assert publisher.reconcile() == [] and api.calls == ["schedule off"]

    api.schedule["enabled"] = True  # as after a platform restart, or an owner who turns it on
    assert publisher.reconcile() == ["scheduled promotion turned off"]


def _next_commit(settings: Settings, tmp_path: Path) -> str:
    clone = tmp_path / "clone"
    if not clone.is_dir():
        subprocess.run(
            [*GIT, "clone", "-q", "--branch", "staging", str(settings.repo), str(clone)], check=True
        )
    subprocess.run([*GIT, "commit", "-q", "--allow-empty", "-m", "merge"], cwd=clone, check=True)
    subprocess.run([*GIT, "push", "-q", "origin", "HEAD:staging"], cwd=clone, check=True)
    return gitrepo.head(settings.repo, "staging")


def test_an_unchanged_build_keeps_the_commit_it_was_first_made_from(
    settings: Settings, tmp_path: Path
) -> None:
    first = gitrepo.head(settings.repo, "staging")
    second = _next_commit(settings, tmp_path)
    third = _next_commit(settings, tmp_path)
    trees = {
        first: built(tmp_path / "first", "same"),
        second: built(tmp_path / "second", "same"),
        third: built(tmp_path / "third", "changed"),
    }
    api = FakeReleases([], [])
    publisher = Publisher(
        settings.repo, Store(settings.db), lambda: ("pdf-toolkit",), trees.get, api
    )

    def published(commit: str) -> dict[str, Any]:
        publisher.publish_staging(commit, api.state())
        return api.current["staging"][0]

    assert published(first)["commit"] == first
    entry = published(second)
    assert entry["commit"] == first, "the build is the one made from the first commit"
    version = tool_version(settings.repo, second, "tools/pdf-toolkit", WINDOW_INPUTS)
    assert entry["version"] == version
    assert published(third)["commit"] == third

    api.current["staging"][0]["commit"] = second
    assert published(first)["commit"] == first, "a later commit is not where an earlier one began"
    api.current["staging"][0]["commit"] = "f" * 40
    assert published(second)["commit"] == second, "nor is a commit this repository lacks"
    api.current["staging"][0]["commit"] = "another publisher's"
    assert published(second)["commit"] == second


def test_a_tool_whose_build_output_cannot_be_read_is_left_out_and_keeps_its_entry(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    tree = built(tmp_path / "stag", "new")
    registry = json.loads((tmp_path / "stag/registry.json").read_text())
    desktop = registry[0] | {"id": "editor", "project": "editor", "dir": "tools/editor"}
    (tmp_path / "stag/registry.json").write_text(json.dumps([*registry, desktop]))
    (tree / "tools/editor/dist").mkdir(parents=True)
    (tree / "tools/editor/dist/downloads.json").write_text("not json")
    (tree / "tools/pdf-toolkit/dist/a b.txt").write_text("a name no build path may have")
    (tree / "tools/pdf-toolkit/dist/index.html").write_text("new")
    earlier = OTHER | {"id": "editor", "project": "editor", "build": "a" * 32}
    api = FakeReleases([OTHER, earlier], [OTHER])
    publisher = Publisher(
        settings.repo,
        Store(settings.db),
        lambda: ("pdf-toolkit", "editor"),
        {staging: tree}.get,
        api,
        native=lambda project: project == "editor",
        packaged=lambda *_: True,
    )
    assert publisher.builds(staging) == {}, "neither tool's output can be read"
    assert publisher.reconcile() == []

    (tree / "tools/pdf-toolkit/dist/a b.txt").unlink()
    (tree / "tools/editor/dist/downloads.json").write_text('{"os": "linux"}')
    assert set(publisher.builds(staging) or {}) == {"pdf-toolkit"}, "a list of downloads is a list"
    publisher.ensure_staging(staging)
    entries = {t["id"]: t for t in api.current["staging"]}
    assert entries["editor"] == earlier, "the tool that cannot be read keeps what it had"
    assert entries["pdf-toolkit"]["commit"] == staging and set(entries) == {
        "example",
        "editor",
        "pdf-toolkit",
    }


def test_a_promotion_that_fails_in_any_way_is_ended_and_says_why(
    settings: Settings, monkeypatch: Any
) -> None:
    store = Store(settings.db)
    publisher = Publisher(settings.repo, store, lambda: (), lambda _: None, None)
    promoter = Promoter(settings, store, lambda _: None, publisher)  # type: ignore[arg-type,return-value]

    def unreadable(commit: str, work: Path) -> dict[str, Any]:
        raise KeyError("priority")

    monkeypatch.setattr(promoter, "bigger_test", unreadable)
    promotion = store.add_promotion()
    promoter.run(promotion)
    found = store.promotion(promotion)
    assert found is not None
    assert (found["status"], found["message"]) == ("error", "KeyError: 'priority'")
    assert found["finished_at"] is not None


def test_an_entry_another_publisher_adds_during_the_uploads_stays_in_the_release(
    settings: Settings, tmp_path: Path
) -> None:
    staging = gitrepo.head(settings.repo, "staging")
    tree = built(tmp_path / "stag", "new")
    openware = OTHER | {"id": "openware", "project": "openware", "build": "5" * 32}

    class Restarted(FakeReleases):
        """A release service that started empty: the platform puts the Openware app back while
        the sim uploads its own builds."""

        def upload_build(self, tool: str, build: str, root: Path) -> None:
            super().upload_build(tool, build, root)
            self.current["staging"] = [*self.current["staging"], openware]

    api = Restarted([], [])
    publisher = Publisher(
        settings.repo, Store(settings.db), lambda: ("pdf-toolkit",), {staging: tree}.get, api
    )
    publisher.ensure_staging(staging)
    assert {t["id"] for t in api.current["staging"]} == {"pdf-toolkit", "openware"}
