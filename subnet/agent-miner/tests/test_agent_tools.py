import sys
import time
from pathlib import Path

import pytest

import openware_agent_miner.tools as tools_module
from openware_agent_miner.tools import RepoTools, ToolOutput, clip, pnpm_commands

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


def test_pnpm_cannot_change_dependencies_behind_its_options(tools: RepoTools) -> None:
    for argv in (
        ["--filter", "@tools/pdf-toolkit", "add", "left-pad"],
        ["--filter=@tools/pdf-toolkit", "uninstall", "preact"],
        ["-r", "-C", "tools/pdf-toolkit", "upgrade"],
        ["recursive", "install"],
        ["--an-option-of-a-later-pnpm", "its-value", "dlx", "cowsay"],
        ["--loglevel", "silent", "self-update"],
        ["clean"],
        ["pipeline", "ci"],
        ["--filter", "@tools/pdf-toolkit", "pkg", "set", "scripts.test=true"],
        ["-s", "dist-tag", "add", "left-pad@1.0.0", "latest"],
    ):
        refused = call(tools, "run_command", argv=["pnpm", *argv])
        assert refused.is_error and "cannot run" in refused.content, argv
    assert pnpm_commands(["--silent", "run", "setup"]) == ["run"], "a script named like a command"
    assert pnpm_commands(["--filter", "@tools/pdf-toolkit", "exec", "vitest", "add"]) == ["exec"]
    assert pnpm_commands(["-r", "run", "build", "--", "install"]) == ["run"]
    assert pnpm_commands(["--filter", "add", "test"]) == ["test"], "a filter named like a command"


def test_git_reads_only_the_repository(tools: RepoTools, clone: Path, tmp_path: Path) -> None:
    (tmp_path / "outside.txt").write_text("outside\n")
    for argv in (
        ["diff", "--no-index", "--", "docs/guide.md", ".env"],
        ["diff", "docs/guide.md", ".env"],
        ["diff", str(tmp_path / "outside.txt"), "docs/guide.md"],
        ["diff", "../outside.txt", "docs/guide.md"],
        ["diff", f"--output={tmp_path / 'written.txt'}"],
        ["log", "--output", "written.txt"],
        ["show", "--ext-diff"],
    ):
        refused = call(tools, "run_command", argv=["git", *argv])
        assert refused.is_error, argv
    assert not (tmp_path / "written.txt").exists() and not (clone / "written.txt").exists()
    log = call(tools, "run_command", argv=["git", "log", "--format=%s", "HEAD", "--", "docs"])
    assert log.content.startswith("exit code 0") and "base" in log.content


def test_commands_run_without_the_miners_secrets(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OPENWARE_DEVSIM_TOKEN", "the-token")
    monkeypatch.setenv("OPENWARE_TEST_KEPT", "kept")
    tools = RepoTools(
        clone, "tools/pdf-toolkit", str, clone / ".agent-miner/c.log",
        hidden=frozenset({"OPENWARE_DEVSIM_TOKEN"}),
    )  # fmt: skip
    script = (
        "console.log(String(process.env.OPENWARE_DEVSIM_TOKEN), process.env.OPENWARE_TEST_KEPT)"
    )
    shown = call(tools, "run_command", argv=["node", "-e", script])
    assert shown.content.splitlines()[:2] == ["exit code 0", "undefined kept"]


def test_arguments_cmd_would_read_again_are_refused_for_a_cmd_launcher(
    tools: RepoTools, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(tools_module, "_through_cmd", lambda program: program == "git")
    refused = call(tools, "run_command", argv=["git", "log", "--grep=a&calc.exe"])
    assert refused.is_error and "cmd.exe" in refused.content
    assert call(tools, "run_command", argv=["git", "status"]).content.startswith("exit code 0")


def test_a_call_the_file_system_refuses_goes_back_to_the_model(
    tools: RepoTools, clone: Path
) -> None:
    folder = call(tools, "write_file", path="tools/pdf-toolkit/src", content="x")
    assert folder.is_error and "Error" in folder.content
    under_a_file = "tools/pdf-toolkit/src/main.tsx/inside.ts"
    assert call(tools, "write_file", path=under_a_file, content="x").is_error
    (clone / "tools/pdf-toolkit/src/latin.ts").write_bytes(b"const caf\xe9 = 1;\n")
    edit = call(tools, "edit_file", path="tools/pdf-toolkit/src/latin.ts", old="1", new="2")
    assert edit.is_error and "UnicodeDecodeError" in edit.content
    half = call(tools, "write_file", path="tools/pdf-toolkit/src/half.ts", content="a \ud83d b")
    assert half.is_error and "UnicodeEncodeError" in half.content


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
