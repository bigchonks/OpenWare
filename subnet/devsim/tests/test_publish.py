import json
import subprocess
from pathlib import Path
from typing import Any

from devsim.tests.sim_fixture import GIT
from suite_devsim import gitrepo
from suite_devsim.publish import Publisher
from suite_devsim.settings import Settings
from suite_devsim.store import Store
from suite_harness.local.base import PACKAGE_INPUTS
from suite_releaser.build_id import build_id, digest_tree
from suite_releaser.version import tool_version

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
    def __init__(self, staging: list[dict[str, Any]], production: list[dict[str, Any]]) -> None:
        self.current = {"staging": staging, "production": production}
        self.builds: set[tuple[str, str]] = set()
        self.calls: list[str] = []

    def state(self) -> dict[str, Any]:
        return {
            "environments": {
                env: {"current": {"commit": "0" * 40, "tools": tools}}
                for env, tools in self.current.items()
            }
        }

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
    publisher = Publisher(
        settings.repo,
        Store(settings.db),
        lambda: ("pdf-toolkit", "editor"),
        {staging: tree}.get,
        api,
    )

    publisher.ensure_staging(staging)
    assert [t["id"] for t in api.current["staging"]] == ["pdf-toolkit"]

    (tree / "tools/editor/dist").mkdir(parents=True)
    (tree / "tools/editor/dist/editor.tar.gz").write_text("app")
    (tree / "tools/editor/dist/downloads.json").write_text(json.dumps(downloads))
    publisher.ensure_staging(staging)

    entries = {t["id"]: t for t in api.current["staging"]}
    assert entries["editor"]["downloads"] == downloads
    assert "downloads" not in entries["pdf-toolkit"]
    assert api.calls[-2:] == ["upload editor", f"publish {staging[:6]}"]
    assert "version" not in entries["editor"], "packaged without a version"

    (tree / "tools/editor/dist/version.txt").write_text("0.3.7\n")
    publisher.ensure_staging(staging)
    assert next(t for t in api.current["staging"] if t["id"] == "editor")["version"] == "0.3.7"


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
    expected = tool_version(settings.repo, staging, "tools/pdf-toolkit")
    assert entry["version"] == expected and expected.count(".") == 2
    assert entry["changes"] == changes
    assert asked[0] == ("pdf-toolkit", "tools/pdf-toolkit", (), staging)

    native = Publisher(
        settings.repo, Store(settings.db), lambda: (), lambda _: None, api, None, lambda _: True
    )
    assert native.inputs("editor") == PACKAGE_INPUTS
