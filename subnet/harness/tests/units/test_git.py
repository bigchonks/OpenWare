from pathlib import Path

from openware_harness.git import run_git


def test_git_leaves_no_housekeeping_running_in_the_background(tmp_path: Path) -> None:
    assert run_git(tmp_path, "config", "--type=bool", "gc.autoDetach").strip() == "false"
