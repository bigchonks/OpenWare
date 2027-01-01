import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from openware_harness.patch import parse_patch
from openware_harness.pipeline import Submission
from openware_miner import cli
from openware_miner.patch import PatchError, merge_base, project_change, working_tree_patch
from openware_miner.submit import SubmitError
from openware_miner.summary import summarise
from openware_shared.repo import find_root
from openware_shared.sealing import Bundle

GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, check=True, capture_output=True, text=True
    ).stdout


def test_patch_covers_new_and_changed_files_without_touching_the_index(tmp_path: Path) -> None:
    git(tmp_path, "init", "-q", "-b", "main")
    (tmp_path / "a.ts").write_text("export const a = 1;\n")
    git(tmp_path, "add", "-A")
    git(tmp_path, "commit", "-qm", "init")
    git(tmp_path, "checkout", "-q", "-b", "work")
    (tmp_path / "a.ts").write_text("export const a = 2;\n")
    (tmp_path / "b.ts").write_text("export const b = 1;\n")
    staged_before = git(tmp_path, "diff", "--cached", "--name-only")

    patch = working_tree_patch(tmp_path, merge_base(tmp_path, "main"))

    assert parse_patch(patch).touched_paths == ["a.ts", "b.ts"]
    assert git(tmp_path, "diff", "--cached", "--name-only") == staged_before
    assert "?? b.ts" in git(tmp_path, "status", "--porcelain")


def test_summary_names_failures_and_the_score() -> None:
    report = {
        "gates": [{"name": "lint", "status": "failed", "message": "lint failed:\nunused variable"}],
        "tests": [],
        "error": {"code": "MINER_LINT", "message": "lint failed"},
        "status": "failed",
        "value": 0,
        "submission_score": 0,
    }
    text = summarise(report)
    assert "FAIL lint  lint failed:" in text and "MINER_LINT" in text and "score 0" in text


def _row(spec_id: str | None, base: str, candidate: str) -> dict[str, Any]:
    return {
        "file": "tests/validation/pdf-toolkit/rotate.test.ts",
        "title": spec_id or "pages.rotate takes bad input",
        "project": "code",
        "spec_id": spec_id,
        "base": base,
        "candidate": candidate,
    }


def test_summary_names_a_much_slower_command_without_a_cost() -> None:
    row = {
        "metric": "cpu ms",
        "significant": True,
        "base_median": 916.3,
        "candidate_median": 2171.8,
    }
    report = {
        "gates": [],
        "benchmarks": [
            row | {"benchmark": "save", "ratio": 0.4219},
            row | {"benchmark": "open", "ratio": 0.9},
        ],
        "status": "scored",
        "value": 100,
        "submission_score": 0.8333,
    }
    text = summarise(report)
    assert "save: 2.4x slower, 916 ms on main and 2172 ms now (costs nothing)" in text
    assert "open" not in text


def test_summary_says_what_the_validation_tests_found() -> None:
    incomplete = {
        "id": "pdf.split",
        "passing": 1,
        "total": 2,
        "failing": ["pdf.split.ranges"],
    }
    report = {
        "gates": [{"name": "tests", "status": "passed"}],
        "tests": [
            _row("pdf.rotate.selected", "failed", "passed"),
            _row("pdf.split.extract", "failed", "passed"),
            _row("pdf.split.ranges", "failed", "failed"),
            _row("pdf.workspace.open", "passed", "failed"),
            _row(None, "failed", "passed"),
        ],
        "features": [
            {"id": "pdf.rotate", "priority": 2, "value": 50.0, "criteria": ["pdf.rotate.selected"]}
        ],
        "bugs": [],
        "perf": [],
        "quality": {"details": {"incomplete_features": [incomplete], "waiting_features": []}},
        "error": None,
        "status": "scored",
        "value": 50.0,
        "submission_score": 0.7143,
    }
    lines = summarise(report).splitlines()
    assert "  met  pdf.rotate.selected" in lines and "  met  pdf.split.extract" in lines
    assert "  LOST pdf.workspace.open" in lines
    assert "  2 of 4 criteria and bugs pass" in lines
    assert "  feature pdf.rotate: complete, value 50.0" in lines
    assert (
        "  feature pdf.split: not complete, 1 of 2 criteria pass, missing pdf.split.ranges" in lines
    )
    assert lines[-1] == "Status scored, value 50.0, score 0.7143"


PROJECTS = """projects:
  - id: pdf-toolkit
    paths: [tools/pdf-toolkit/**]
    emission_share: 1.0
    allowed_capabilities: []
    allowed_packages: []
"""


@pytest.fixture
def clone(tmp_path: Path) -> Path:
    """A miner's clone on a work branch. `origin/main` is one merge ahead of the local `main`,
    as it is after a fetch."""
    repo = tmp_path / "clone"
    for folder in ("schemas", "product", "docs", "tools/pdf-toolkit/src"):
        (repo / folder).mkdir(parents=True)
    for name in (
        "schemas/projects.schema.json",
        "schemas/scoring.schema.json",
        "product/scoring.yaml",
    ):
        shutil.copy(find_root(Path(__file__)) / name, repo / name)
    (repo / "product/projects.yaml").write_text(PROJECTS)
    (repo / "docs/notes.md").write_text("notes\n")
    (repo / "tools/pdf-toolkit/src/a.ts").write_text("export const a = 1;\n")
    git(repo, "init", "-q", "-b", "main")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "init")
    git(repo, "checkout", "-q", "-b", "work")
    (repo / "docs/merged.md").write_text("another miner's merge\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "merge")
    git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
    return repo


def work(repo: Path) -> None:
    """Changes inside and outside the tool folder."""
    (repo / "tools/pdf-toolkit/src/a.ts").write_text("export const a = 2;\n")
    (repo / "tools/pdf-toolkit/src/b.ts").write_bytes("export const b = 'café';\n".encode())
    (repo / "docs/notes.md").write_text("my notes\n")


def checked(monkeypatch: pytest.MonkeyPatch) -> list[Submission]:
    """Replaces the harness behind `miner check` and returns what it was given."""
    seen: list[Submission] = []

    def evaluate(config: Any, submission: Submission) -> dict[str, Any]:
        seen.append(submission)
        return {"gates": [], "tests": [], "status": "scored", "value": 1, "submission_score": 0.1}

    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli, "config_from", lambda args, name: args.main)
    monkeypatch.setattr(cli, "evaluate", evaluate)
    return seen


def test_check_evaluates_the_patch_that_submit_sends(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    work(clone)
    seen = checked(monkeypatch)
    saved = clone.parent / "saved.patch"
    arguments = ["check", "--project", "pdf-toolkit", "--repo", str(clone)]
    arguments += ["--cache", str(clone.parent / "cache")]
    assert cli.main([*arguments, "--save-patch", str(saved)]) == 0

    [submission] = seen
    inside = ["tools/pdf-toolkit/src/a.ts", "tools/pdf-toolkit/src/b.ts"]
    assert parse_patch(submission.patch).touched_paths == inside
    main = git(clone, "rev-parse", "origin/main").strip()
    assert submission.manifest == {"project": "pdf-toolkit", "base_commit": main}
    sent = cli._bundle(clone, "origin/main", "pdf-toolkit", None, clone.parent / "cache")
    assert (sent.project, sent.patch) == ("pdf-toolkit", submission.patch)
    assert sent.manifest == submission.manifest | {"score": round(1 / 21, 4)}, "what check found"
    assert saved.read_bytes() == submission.patch.encode("utf-8")
    assert "café".encode() in saved.read_bytes() and b"\r" not in saved.read_bytes()
    note = capsys.readouterr().err
    assert "outside tools/pdf-toolkit" in note and "docs/notes.md" in note


def test_a_base_commit_can_be_named(clone: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    work(clone)
    seen = checked(monkeypatch)
    first = git(clone, "rev-parse", "main").strip()
    arguments = ["check", "--project", "pdf-toolkit", "--repo", str(clone)]
    arguments += ["--cache", str(clone.parent / "cache")]
    assert cli.main([*arguments, "--base", first]) == 0
    assert seen[0].manifest == {"project": "pdf-toolkit", "base_commit": first}
    with pytest.raises(PatchError, match="base commit 0000000"):
        project_change(clone, "origin/main", "pdf-toolkit", "0000000")


def test_the_working_tree_is_staged_once_for_the_patch_and_what_it_leaves_out(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    work(clone)
    staged: list[list[str]] = []
    run = subprocess.run

    def counting(command: list[str], **options: Any) -> Any:
        if command[:2] == ["git", "add"]:
            staged.append(command)
        return run(command, **options)

    monkeypatch.setattr(subprocess, "run", counting)
    change = project_change(clone, "origin/main", "pdf-toolkit")
    assert len(staged) == 1
    assert change.left_out == ["docs/notes.md"]
    assert parse_patch(change.patch).touched_paths == [
        "tools/pdf-toolkit/src/a.ts",
        "tools/pdf-toolkit/src/b.ts",
    ]


def test_an_unknown_project_is_left_to_the_harness_to_refuse(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    work(clone)
    seen = checked(monkeypatch)
    cache = ["--cache", str(clone.parent / "cache")]
    assert cli.main(["check", "--project", "unknown", "--repo", str(clone), *cache]) == 0
    assert "docs/notes.md" in parse_patch(seen[0].patch).touched_paths
    with pytest.raises(SubmitError, match="unknown is no project"):
        cli._bundle(clone, "origin/main", "unknown", None, clone.parent / "cache")


def test_check_says_how_to_name_main_when_the_clone_has_no_origin(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    work(clone)
    git(clone, "update-ref", "-d", "refs/remotes/origin/main")
    seen = checked(monkeypatch)
    arguments = ["check", "--project", "pdf-toolkit", "--repo", str(clone)]
    arguments += ["--cache", str(clone.parent / "cache")]
    assert cli.main(arguments) == 1
    assert seen == [] and "pass --main" in capsys.readouterr().err
    assert cli.main([*arguments, "--main=main"]) == 0


def test_a_project_with_no_change_in_its_tool_folder_is_refused(clone: Path) -> None:
    (clone / "docs/notes.md").write_text("my notes\n")
    with pytest.raises(PatchError, match="No changes under tools/pdf-toolkit"):
        project_change(clone, "origin/main", "pdf-toolkit")


def test_no_command_unlocks_the_coldkey(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """The hotkey signs everything a miner sends, so no command asks for the coldkey's password."""
    unlocked: list[bool] = []

    class WalletReadError(Exception):
        pass

    def wallet_keys(name: str, hotkey: str, path: Path | None, coldkey: bool = False) -> Any:
        unlocked.append(coldkey)
        raise WalletReadError

    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli, "wallet_keys", wallet_keys)
    wallet = ["--wallet-name", "miner", "--coordinator", "http://coordinator.test"]
    with pytest.raises(WalletReadError):
        cli.main(["status", *wallet])
    with pytest.raises(WalletReadError):
        cli.main(["submit", "--project", "pdf-toolkit", "--repo", str(tmp_path), *wallet])
    assert unlocked == [False, False]


def test_only_a_change_that_was_checked_as_it_is_can_be_submitted(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    work(clone)
    checked(monkeypatch)
    cache = clone.parent / "cache"

    def bundle() -> Bundle:
        return cli._bundle(clone, "origin/main", "pdf-toolkit", None, cache)

    with pytest.raises(SubmitError, match="has not been checked as it is now"):
        bundle()
    check = ["check", "--project", "pdf-toolkit", "--repo", str(clone), "--cache", str(cache)]
    assert cli.main(check) == 0 and bundle().manifest["score"] > 0
    (clone / "tools/pdf-toolkit/src/a.ts").write_text("export const a = 3;\n")
    with pytest.raises(SubmitError, match="has not been checked as it is now"):
        bundle()
    worthless = {"gates": [], "tests": [], "status": "scored", "value": 0, "submission_score": 0.0}
    monkeypatch.setattr(cli, "evaluate", lambda config, submission: worthless)
    assert cli.main(check) == 0
    with pytest.raises(SubmitError, match="nothing of worth"):
        bundle()
