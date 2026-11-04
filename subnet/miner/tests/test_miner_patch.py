import subprocess
from pathlib import Path

from suite_harness.patch import parse_patch
from suite_miner.patch import merge_base, working_tree_patch
from suite_miner.summary import summarise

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
