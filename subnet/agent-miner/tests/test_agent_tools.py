import sys
import time
from pathlib import Path

import pytest

from suite_agent_miner.tools import RepoTools, ToolOutput, clip

FAR = time.monotonic() + 3600


@pytest.fixture
def tools(clone: Path) -> RepoTools:
    return RepoTools(
        clone, "tools/pdf-toolkit", lambda: "check summary", clone / ".agent-miner/c.log"
    )


def call(tools: RepoTools, name: str, **arguments: object) -> ToolOutput:
    return tools.call(name, dict(arguments), FAR)


def test_paths_stay_inside_the_repository(tools: RepoTools) -> None:
    for path in ("../outside.txt", "/etc/passwd", "tools/../../x", ".git/config", ".env", ""):
        assert call(tools, "read_file", path=path).is_error, path
    assert "Use var" in call(tools, "read_file", path="docs\\guide.md").content


def test_writes_go_only_to_the_tool_directory(tools: RepoTools, clone: Path) -> None:
    assert call(tools, "write_file", path="docs/new.md", content="x").is_error
    assert call(
        tools, "write_file", path="tools/pdf-toolkit/node_modules/x.js", content="x"
    ).is_error
    assert call(tools, "write_file", path="tools/pdf-toolkit/dist/x.js", content="x").is_error
    written = call(tools, "write_file", path="tools/pdf-toolkit/src/new/a.ts", content="a\r\nb\n")
    assert not written.is_error
    assert (clone / "tools/pdf-toolkit/src/new/a.ts").read_bytes() == b"a\r\nb\n"


def test_edit_needs_a_unique_match_unless_replace_all(tools: RepoTools, clone: Path) -> None:
    path = "tools/pdf-toolkit/src/main.tsx"
    assert "2 times" in call(tools, "edit_file", path=path, old="= 1;", new="= 3;").content
    assert call(tools, "edit_file", path=path, old="missing", new="x").is_error
    assert not call(tools, "edit_file", path=path, old="const b", new="const c").is_error
    assert not call(
        tools, "edit_file", path=path, old="= 1;", new="= 3;", replace_all=True
    ).is_error
    assert (clone / path).read_text() == "const a = 3;\nconst c = 2;\nconst a2 = 3;\n"


def test_read_numbers_lines_and_pages(tools: RepoTools) -> None:
    shown = call(tools, "read_file", path="tools/pdf-toolkit/src/main.tsx", offset=2, limit=1)
    assert shown.content == "     2\tconst b = 2;\n[1 more lines]"


def test_list_and_search_skip_ignored_files(tools: RepoTools, clone: Path) -> None:
    (clone / "node_modules").mkdir()
    (clone / "node_modules/x.ts").write_text("const a = 1;\n")
    listed = call(tools, "list_files", path=".", depth=2).content.splitlines()
    assert "docs/guide.md" in listed and "tools/pdf-toolkit/" in listed
    assert not any("node_modules" in line or ".env" in line for line in listed)
    found = call(tools, "search", pattern=r"const a\d?", glob="*.tsx").content.splitlines()
    assert found == [
        "tools/pdf-toolkit/src/main.tsx:1: const a = 1;",
        "tools/pdf-toolkit/src/main.tsx:3: const a2 = 1;",
    ]
    assert call(tools, "search", pattern="(").is_error


def test_commands_are_limited(tools: RepoTools) -> None:
    assert call(tools, "run_command", argv=["git", "push"]).is_error
    assert call(tools, "run_command", argv=["pnpm", "add", "left-pad"]).is_error
    assert call(tools, "run_command", argv=["python", "-c", "1"]).is_error
    assert call(tools, "run_command", argv="git status").is_error
    status = call(tools, "run_command", argv=["git", "status", "--short"])
    assert status.content.startswith("exit code 0")


def test_finish_checks_and_bad_arguments(tools: RepoTools) -> None:
    assert call(tools, "finish", summary="Done").finished == "Done"
    assert call(tools, "run_checks").content == "check summary"
    assert call(tools, "read_file", _invalid="{").is_error
    assert call(tools, "write_file", path="tools/pdf-toolkit/a.ts").is_error
    assert call(tools, "nope").is_error


def test_long_results_are_cut_with_a_mark() -> None:
    assert clip("x" * 30, 10) == "x" * 10 + "\n[cut: 20 more characters]"


@pytest.mark.skipif(sys.platform == "win32", reason="symbolic links need extra rights on Windows")
def test_links_out_of_the_repository_are_refused(
    tools: RepoTools, clone: Path, tmp_path: Path
) -> None:
    (tmp_path / "secret.txt").write_text("secret")
    (clone / "tools/pdf-toolkit/link.txt").symlink_to(tmp_path / "secret.txt")
    assert call(tools, "read_file", path="tools/pdf-toolkit/link.txt").is_error
