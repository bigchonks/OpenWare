import sys
from pathlib import Path

import pytest
from agent_fixture import git

import openware_agent_miner.repo as repo_module
from openware_agent_miner.repo import (
    REMOTE,
    TOKEN_CONFIG,
    GitError,
    changed_paths,
    clear_index,
    commit,
    configure,
    move_work,
    push,
    remote,
    start_round,
    undo_outside,
    work_copy,
)
from openware_agent_miner.workflow import carry_onto
from openware_harness.local.changes import working_tree_patch


def test_changes_outside_the_tool_directory_are_undone(clone: Path) -> None:
    (clone / "docs/guide.md").write_text("changed\n")
    (clone / "docs/new.md").write_text("new\n")
    (clone / "stray.txt").write_text("x\n")
    (clone / "docs/staged.md").write_text("s\n")
    git(clone, "add", "docs/staged.md")
    (clone / "tools/pdf-toolkit/src/feature.ts").write_text("export {};\n")
    (clone / ".agent-miner").mkdir()
    (clone / ".git/info/exclude").write_text(".agent-miner/\n")
    (clone / ".agent-miner/prompt.md").write_text("p")
    undone = undo_outside(clone, "tools/pdf-toolkit")
    assert undone == ["docs/guide.md", "docs/new.md", "docs/staged.md", "stray.txt"]
    assert changed_paths(clone) == ["tools/pdf-toolkit/src/feature.ts"]
    assert (clone / "docs/guide.md").read_text().startswith("# Guide")
    assert (clone / ".agent-miner/prompt.md").is_file() and (clone / ".env").is_file()


def test_commit_takes_only_the_tool_directory(clone: Path) -> None:
    assert commit(clone, "tools/pdf-toolkit", "nothing", "pc") is None
    (clone / "tools/pdf-toolkit/src/feature.ts").write_text("export {};\n")
    (clone / "docs/guide.md").write_text("changed\n")
    made = commit(clone, "tools/pdf-toolkit", "Round 1", "pc")
    assert made is not None
    assert git(clone, "show", "--name-only", "--format=", made).split() == [
        "tools/pdf-toolkit/src/feature.ts"
    ]
    assert changed_paths(clone) == ["docs/guide.md"]


def test_configure_and_start_a_round(clone: Path, tmp_path: Path) -> None:
    server = tmp_path / "server.git"
    git(tmp_path, "clone", "-q", "--bare", str(clone), str(server))
    git(server, "branch", "staging", "main")
    configure(clone, str(server), "secret")
    assert git(clone, "remote", "get-url", REMOTE).strip() == str(server)
    assert (
        git(clone, "config", f"http.{server}.extraHeader").strip() == "Authorization: Bearer secret"
    )
    assert git(clone, "config", "core.autocrlf").strip() == "false"
    configure(clone, str(server), "secret")
    assert (clone / ".git/info/exclude").read_text().count(".agent-miner/") == 1
    base = git(clone, "rev-parse", "HEAD").strip()
    (clone / "tools/pdf-toolkit/src/left.ts").write_text("left over\n")
    assert start_round(clone, base, "devsim/pdf-toolkit", "round 2") is True
    assert git(clone, "branch", "--show-current").strip() == "devsim/pdf-toolkit"
    assert changed_paths(clone) == []
    assert "agent-miner: before round 2" in git(clone, "stash", "list")
    assert start_round(clone, base, "devsim/pdf-toolkit", "round 3") is False

    copy = tmp_path / "copies" / "pdf-toolkit"
    work_copy(clone, copy)
    work_copy(clone, copy)
    assert start_round(copy, base, None, "round 4") is False
    assert git(copy, "rev-parse", "HEAD").strip() == base
    assert git(copy, "branch", "--show-current").strip() == ""
    (copy / ".agent-miner").mkdir()
    (copy / ".agent-miner/round.json").write_text("{}")
    (copy / "tools/pdf-toolkit/src/copy.ts").write_text("export {};\n")
    assert changed_paths(copy) == ["tools/pdf-toolkit/src/copy.ts"]
    made = commit(copy, "tools/pdf-toolkit", "Round 4", "pc")
    push(copy, "refs/heads/miners/pc/pdf-toolkit")
    assert git(server, "rev-parse", "miners/pc/pdf-toolkit").strip() == made
    assert git(clone, "branch", "--show-current").strip() == "devsim/pdf-toolkit"
    (tmp_path / "copies" / "other").mkdir()
    (tmp_path / "copies" / "other" / "file").write_text("x")
    with pytest.raises(GitError, match="is not a copy of the clone"):
        work_copy(clone, tmp_path / "copies" / "other")


def test_the_token_is_kept_in_a_private_file_and_in_no_command_line(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    url, token = 'https://sim.example/a "b"\\c/git/repo.git', 'se"cr\\et'
    git(clone, "config", f"http.{url}.extraHeader", "Authorization: Bearer old")
    ran: list[tuple[str, ...]] = []
    real = repo_module.git

    def recorded(repo: Path, *args: str, check: bool = True) -> str:
        ran.append(args)
        return real(repo, *args, check=check)

    monkeypatch.setattr(repo_module, "git", recorded)
    configure(clone, url, token)
    configure(clone, url, token)
    assert ran and not any(token in argument for args in ran for argument in args)
    kept = clone / ".git" / TOKEN_CONFIG
    assert token not in (clone / ".git/config").read_text()
    assert git(clone, "config", "--get-all", f"http.{url}.extraHeader").splitlines() == [
        f"Authorization: Bearer {token}"
    ]
    assert git(clone, "config", "--local", "--get-all", "include.path").split() == [TOKEN_CONFIG]
    if sys.platform != "win32":
        assert kept.stat().st_mode & 0o777 == 0o600
    copy = clone.parent / "copies" / "pdf-toolkit"
    work_copy(clone, copy)
    assert token in git(copy, "config", f"http.{url}.extraHeader"), "copies share the header"


def test_a_dropped_connection_is_retried_but_a_refusal_is_not(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []
    errors = iter(["curl 56 Recv failure: Connection reset by peer", "(pre-receive hook declined)"])

    def flaky(_repo: Path, *args: str, check: bool = True) -> str:
        calls.append(args[0])
        if len(calls) in (1, 3):
            raise GitError(f"git {args[0]} failed: {next(errors)}")
        return "ok"

    monkeypatch.setattr(repo_module, "git", flaky)
    monkeypatch.setattr(repo_module, "RETRY_SECONDS", 0)
    assert remote(tmp_path, "fetch") == "ok"
    with pytest.raises(GitError, match="declined"):
        remote(tmp_path, "push")
    assert calls == ["fetch", "fetch", "push"]


def test_a_file_the_agent_left_as_intent_to_add_does_not_stop_a_move_or_a_stash(
    clone: Path,
) -> None:
    base = git(clone, "rev-parse", "HEAD").strip()
    (clone / "docs/guide.md").write_text("# Guide\\nnewer\\n")
    git(clone, "commit", "-qam", "newer")
    newer = git(clone, "rev-parse", "HEAD").strip()
    git(clone, "checkout", "-q", "-B", "devsim/pdf-toolkit", base)
    edit = clone / "tools/pdf-toolkit/src/features/edit/index.ts"
    edit.parent.mkdir(parents=True)
    edit.write_text("export const edit = 1;\\n")
    git(clone, "add", "-N", str(edit))
    patch = working_tree_patch(clone, base, ("tools/pdf-toolkit",))
    assert move_work(clone, newer, "devsim/pdf-toolkit", "moving", patch, "tools/pdf-toolkit")
    assert git(clone, "rev-parse", "HEAD").strip() == newer and edit.is_file()
    git(clone, "add", "-N", str(edit))
    clear_index(clone)
    git(clone, "stash", "push", "-q", "--include-untracked", "-m", "leftover")
    assert not edit.exists() and "leftover" in git(clone, "stash", "list")


def test_work_goes_on_from_a_merged_push_when_the_owner_changed_the_tool_too(clone: Path) -> None:
    tool, branch = "tools/pdf-toolkit", "devsim/pdf-toolkit"
    base = git(clone, "rev-parse", "HEAD").strip()
    git(clone, "checkout", "-q", "-B", branch)
    split = clone / tool / "src/split.ts"
    split.write_text("export const split = 1;\n")
    git(clone, "add", "-A")
    git(clone, "commit", "-qm", "pushed")
    pushed = git(clone, "rev-parse", "HEAD").strip()
    git(clone, "checkout", "-q", "--detach")
    (clone / tool / "tsconfig.json").write_text("{}\n")
    git(clone, "add", "-A")
    git(clone, "commit", "-qm", "merged, with a change of the owner's")
    merged = git(clone, "rev-parse", "HEAD").strip()
    git(clone, "checkout", "-q", branch)
    split.write_text("export const split = 2;\n")
    git(clone, "commit", "-qam", "held")
    held = git(clone, "rev-parse", "HEAD").strip()

    assert carry_onto(clone, branch, tool, base, merged, pushed)
    assert git(clone, "rev-parse", "HEAD").strip() == merged
    assert split.read_text() == "export const split = 2;\n"
    assert (clone / tool / "tsconfig.json").is_file()

    git(clone, "checkout", "-q", "-f", "-B", branch, held)
    git(clone, "checkout", "-q", "--detach", base)
    split.write_text("export const other = 3;\n")
    git(clone, "add", "-A")
    git(clone, "commit", "-qm", "another's split")
    clash = git(clone, "rev-parse", "HEAD").strip()
    git(clone, "checkout", "-q", branch)
    assert not carry_onto(clone, branch, tool, base, clash, pushed), "the push never merged there"
    assert split.read_text() == "export const other = 3;\n"
