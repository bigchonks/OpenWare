from pathlib import Path

from openware_coordinator.merging import _note_refusals, pushed_merges, refusals
from openware_harness.git import run_git


def test_merges_on_main_are_read_from_the_last_line_of_each_commit_message(tmp_path: Path) -> None:
    run_git(tmp_path, "init", "--quiet", "--initial-branch=main")

    def commit(message: str) -> str:
        run_git(tmp_path, "commit", "--quiet", "--allow-empty", "-m", message)
        return run_git(tmp_path, "rev-parse", "HEAD").strip()

    before = commit("Round 1: example from hot\n\nSubmission: 1-example-hot")
    first = commit("Round 2: example from hot\n\nSubmission: 2-example-hot")
    commit("Revert 1-example-hot\n\nReason: Submission: 1-example-hot broke export")
    second = commit("Round 2: pdf-toolkit from hot\n\nSubmission: 2-pdf-toolkit-hot")

    assert pushed_merges(tmp_path, before) == {
        "2-example-hot": first,
        "2-pdf-toolkit-hot": second,
    }
    assert pushed_merges(tmp_path, second) == {}


def test_a_projects_refusals_are_kept_for_the_round_that_noted_them(tmp_path: Path) -> None:
    refused = [{"submission_id": "2-example-hot", "reason": "r", "severity": "low", "penalty": 0.1}]
    _note_refusals(tmp_path, 1, "example", [{"submission_id": "1-example-hot", "reason": "r"}])
    _note_refusals(tmp_path, 2, "example", refused)
    assert refusals(tmp_path, 2, "example") == refused
    assert refusals(tmp_path, 1, "example") == [], "an earlier round's note is dropped"
    assert refusals(tmp_path, 2, "pdf-toolkit") == []
