import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from suite_harness.patch import parse_patch
from suite_harness.pipeline import Submission
from suite_miner import cli
from suite_miner.patch import PatchError, manifest_change, merge_base, working_tree_patch
from suite_miner.submit import SubmitError
from suite_miner.summary import summarise
from suite_shared.repo import find_root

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
        "claims": [],
        "error": {"code": "MINER_LINT", "message": "lint failed"},
        "status": "failed",
        "value": 0,
        "submission_score": 0,
    }
    text = summarise(report)
    assert "FAIL lint  lint failed:" in text and "MINER_LINT" in text and "score 0" in text


PROJECTS = """projects:
  - id: pdf-toolkit
    paths: [tools/pdf-toolkit/**]
    emission_share: 1.0
    allowed_capabilities: []
    allowed_packages: []
    bundle_budget_kb: 100
"""


@pytest.fixture
def clone(tmp_path: Path) -> Path:
    """A miner's clone on a work branch. `origin/main` is one merge ahead of the local `main`,
    as it is after a fetch."""
    repo = tmp_path / "clone"
    for folder in ("schemas", "product", "docs", "subnet", "tools/pdf-toolkit/src"):
        (repo / folder).mkdir(parents=True)
    shutil.copy(find_root(Path(__file__)) / "schemas/projects.schema.json", repo / "schemas")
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


def work(repo: Path, project: str = "pdf-toolkit") -> Path:
    """Changes inside and outside the tool folder, and the manifest where the guide puts it."""
    (repo / "tools/pdf-toolkit/src/a.ts").write_text("export const a = 2;\n")
    (repo / "tools/pdf-toolkit/src/b.ts").write_bytes("export const b = 'café';\n".encode())
    (repo / "docs/notes.md").write_text("my notes\n")
    manifest = repo / "subnet/manifest.yaml"
    manifest.write_text(f"project: {project}\n")
    return manifest


def checked(monkeypatch: pytest.MonkeyPatch) -> list[Submission]:
    """Replaces the harness behind `miner check` and returns what it was given."""
    seen: list[Submission] = []

    def evaluate(config: Any, submission: Submission) -> dict[str, Any]:
        seen.append(submission)
        return {"gates": [], "claims": [], "status": "scored", "value": 1, "submission_score": 0.1}

    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli, "config_from", lambda args, name: args.main)
    monkeypatch.setattr(cli, "evaluate", evaluate)
    return seen


def test_check_evaluates_the_patch_that_submit_sends(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    manifest = work(clone)
    seen = checked(monkeypatch)
    saved = clone.parent / "saved.patch"
    arguments = ["check", "--manifest", str(manifest), "--repo", str(clone)]
    assert cli.main([*arguments, "--save-patch", str(saved)]) == 0

    [submission] = seen
    inside = ["tools/pdf-toolkit/src/a.ts", "tools/pdf-toolkit/src/b.ts"]
    assert parse_patch(submission.patch).touched_paths == inside
    assert submission.manifest["base_commit"] == git(clone, "rev-parse", "origin/main").strip()
    sent = cli._bundle(clone, "origin/main", manifest)
    assert (sent.patch, sent.manifest) == (submission.patch, submission.manifest)
    assert saved.read_bytes() == submission.patch.encode("utf-8")
    assert "café".encode() in saved.read_bytes() and b"\r" not in saved.read_bytes()
    note = capsys.readouterr().err
    assert "outside tools/pdf-toolkit" in note
    assert "docs/notes.md" in note and "subnet/manifest.yaml" in note


def test_the_working_tree_is_staged_once_for_the_patch_and_what_it_leaves_out(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest = work(clone)
    staged: list[list[str]] = []
    run = subprocess.run

    def counting(command: list[str], **options: Any) -> Any:
        if command[:2] == ["git", "add"]:
            staged.append(command)
        return run(command, **options)

    monkeypatch.setattr(subprocess, "run", counting)
    change = manifest_change(clone, "origin/main", manifest)
    assert len(staged) == 1
    assert change.left_out == ["docs/notes.md", "subnet/manifest.yaml"]
    assert parse_patch(change.patch).touched_paths == [
        "tools/pdf-toolkit/src/a.ts",
        "tools/pdf-toolkit/src/b.ts",
    ]


def test_a_manifest_that_names_no_project_is_left_to_the_harness_to_refuse(
    clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest = work(clone, project="unknown")
    seen = checked(monkeypatch)
    assert cli.main(["check", "--manifest", str(manifest), "--repo", str(clone)]) == 0
    assert "docs/notes.md" in parse_patch(seen[0].patch).touched_paths
    with pytest.raises(SubmitError, match="names no project"):
        cli._bundle(clone, "origin/main", manifest)


def test_check_says_how_to_name_main_when_the_clone_has_no_origin(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    manifest = work(clone)
    git(clone, "update-ref", "-d", "refs/remotes/origin/main")
    seen = checked(monkeypatch)
    assert cli.main(["check", "--manifest", str(manifest), "--repo", str(clone)]) == 1
    assert seen == [] and "pass --main" in capsys.readouterr().err
    assert (
        cli.main(["check", "--manifest", str(manifest), "--repo", str(clone), "--main=main"]) == 0
    )


def test_a_manifest_with_no_change_in_its_tool_folder_is_refused(clone: Path) -> None:
    manifest = clone / "subnet/manifest.yaml"
    manifest.write_text("project: pdf-toolkit\n")
    (clone / "docs/notes.md").write_text("my notes\n")
    with pytest.raises(PatchError, match="No changes under tools/pdf-toolkit"):
        manifest_change(clone, "origin/main", manifest)


def test_only_submit_unlocks_the_coldkey(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """The burn is the one thing a miner's coldkey signs; nothing else asks for its password."""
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
        cli.main(["submit", "--manifest", "manifest.yaml", "--repo", str(tmp_path), *wallet])
    assert unlocked == [False, True]
