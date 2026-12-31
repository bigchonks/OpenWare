import subprocess
from pathlib import Path

from openware_releaser.loop import release_entry
from openware_releaser.version import packaged_version, tool_version

TOOL = {
    "id": "editor",
    "name": "Editor",
    "description": "",
    "project": "editor",
    "capabilities": [],
    "telemetry_events": [],
}


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
        cwd=repo, capture_output=True, text=True, check=True,
    ).stdout.strip()  # fmt: skip


def commit(repo: Path, files: dict[str, str]) -> str:
    for path, text in files.items():
        (repo / path).parent.mkdir(parents=True, exist_ok=True)
        (repo / path).write_text(text)
    git(repo, "add", "-A")
    git(repo, "commit", "--quiet", "-m", "change")
    return git(repo, "rev-parse", "HEAD")


def test_a_version_is_the_manifest_major_and_minor_then_the_commits_that_changed_the_tool(
    tmp_path: Path,
) -> None:
    git(tmp_path, "init", "--quiet", "--initial-branch=main")
    first = commit(tmp_path, {"tools/web/package.json": '{"version": "1.4.0"}'})
    native = commit(tmp_path, {"tools/desk/Cargo.toml": '[package]\nversion = "0.2.9"\n'})
    elsewhere = commit(tmp_path, {"docs/a.md": "a", "tools/webby/a.ts": "a"})
    assert tool_version(tmp_path, first, "tools/web") == "1.4.1"
    assert tool_version(tmp_path, elsewhere, "tools/web") == "1.4.1", "other files change nothing"
    changed = commit(tmp_path, {"tools/web/src/a.ts": "a"})
    assert tool_version(tmp_path, changed, "tools/web") == "1.4.2"
    assert tool_version(tmp_path, changed, "tools/desk") == "0.2.1"
    assert tool_version(tmp_path, native, "tools/web") == "1.4.1", "a version belongs to a commit"

    inputs = ("scripts/native-", "packages/native-sdk/", "theme.json")
    shared = commit(tmp_path, {"scripts/native-package.sh": "a", "packages/native-sdk/a.rs": "a"})
    assert tool_version(tmp_path, shared, "tools/desk") == "0.2.1"
    assert tool_version(tmp_path, shared, "tools/desk", inputs) == "0.2.2"
    themed = commit(tmp_path, {"theme.json": "{}", "scripts/other.sh": "a"})
    assert tool_version(tmp_path, themed, "tools/desk", inputs) == "0.2.3"
    assert tool_version(tmp_path, themed, "tools/none") == "0.0.0"
    described = commit(tmp_path, {"product/agents/desk.json": "{}"})
    assert tool_version(tmp_path, described, "tools/desk", inputs) == "0.2.4", "it is in the build"
    assert tool_version(tmp_path, described, "tools/web") == "1.4.2"


def test_an_entry_names_the_files_its_tool_opens_when_the_manifest_names_any(
    tmp_path: Path,
) -> None:
    plain = release_entry(TOOL, tmp_path, "b" * 32, "c" * 40)
    assert "opens" not in plain
    assert "opens" not in release_entry(TOOL | {"opens": []}, tmp_path, "b" * 32, "c" * 40)
    opening = release_entry(TOOL | {"opens": [".wav", ".mp3"]}, tmp_path, "b" * 32, "c" * 40)
    assert opening == plain | {"opens": [".wav", ".mp3"]}


def test_a_desktop_entry_takes_the_version_packaging_compiled_in(tmp_path: Path) -> None:
    changes = [
        {"version": "0.1.2", "date": "2026-11-14T00:00:00+00:00", "added": ["A"], "fixed": []}
    ]
    web = release_entry(TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3", changes)
    assert web["version"] == "0.1.3" and web["changes"] == changes
    assert "version" not in release_entry(TOOL, tmp_path, "b" * 32, "c" * 40)

    (tmp_path / "downloads.json").write_text("[]")
    unversioned = release_entry(TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3", packaged=True)
    assert "version" not in unversioned, "a package without a version shows 0.0.0-dev"
    (tmp_path / "version.txt").write_text("0.1.2\n")
    assert packaged_version(tmp_path) == "0.1.2"
    desktop = release_entry(TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3", packaged=True)
    assert desktop["version"] == "0.1.2" and desktop["downloads"] == []
    assert "browser" not in desktop, "a desktop tool has no browser app"
    wrapped = release_entry(
        TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3", packaged=True, browser=True
    )
    assert wrapped == desktop | {"browser": True}, "the downloads are its desktop version"
    for unpackaged in (
        release_entry(TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3"),
        release_entry(TOOL, tmp_path, "b" * 32, "c" * 40, "0.1.3", browser=True),
    ):
        assert unpackaged["version"] == "0.1.3", "only packaging decides a download list"
        assert "downloads" not in unpackaged and "browser" not in unpackaged
    (tmp_path / "version.txt").write_text("0.1.2-dev\n")
    assert packaged_version(tmp_path) is None
