import os
import time
from pathlib import Path

import pytest

from openware_harness.git import (
    GitError,
    clear_stale_locks,
    commit_for_main,
    fetch_mirror,
    run_git,
)


@pytest.fixture
def source(tmp_path: Path) -> Path:
    """A repository with one commit on main, and a bare one beside it that has it too."""
    repo = tmp_path / "source"
    repo.mkdir()
    run_git(repo, "init", "--quiet", "--initial-branch=main")
    run_git(repo, "commit", "--quiet", "--allow-empty", "-m", "first")
    run_git(tmp_path, "clone", "--quiet", "--mirror", str(repo), "bare.git")
    return repo


def commit(repo: Path) -> str:
    run_git(repo, "commit", "--quiet", "--allow-empty", "-m", "next")
    return run_git(repo, "rev-parse", "HEAD").strip()


def lock(bare: Path, name: str, age: float) -> Path:
    path = bare / name
    path.touch()
    os.utime(path, (time.time() - age,) * 2)
    return path


def test_git_leaves_no_housekeeping_running_in_the_background(tmp_path: Path) -> None:
    assert run_git(tmp_path, "config", "--type=bool", "gc.autoDetach").strip() == "false"


def test_a_commit_for_a_check_has_a_fixed_date_and_one_for_main_the_real_one(source: Path) -> None:
    saved = "--format=%an <%ae>|%at|%cn <%ce>|%ct|%s"
    assert run_git(source, "log", "-1", saved).split("|")[1::2] == ["946684800", "946684800"]
    before = int(time.time())
    made = commit_for_main(source, "Round 1: press", "5Miner <5Miner@miners.invalid>")
    assert made == run_git(source, "rev-parse", "HEAD").strip()
    author, written, saver, kept, subject = run_git(source, "log", "-1", saved).strip().split("|")
    assert author == "5Miner <5Miner@miners.invalid>"
    assert saver == "Openware <merges@openware.invalid>"
    assert subject == "Round 1: press"
    assert before <= int(written) == int(kept) <= time.time()
    # A later commit for a check is back at the fixed date.
    commit(source)
    assert run_git(source, "log", "-1", "--format=%ct").strip() == "946684800"


def test_a_push_works_again_once_the_locks_of_a_killed_git_are_gone(source: Path) -> None:
    bare = source.with_name("bare.git")
    lock(bare, "refs/heads/main.lock", 120)
    lock(bare, "packed-refs.lock", 120)
    commit(source)
    with pytest.raises(GitError):
        run_git(source, "push", "--quiet", str(bare), "main")
    assert sorted(clear_stale_locks(bare)) == ["packed-refs.lock", "refs/heads/main.lock"]
    run_git(source, "push", "--quiet", str(bare), "main")


def test_a_lock_in_use_stays_unless_every_git_has_ended(source: Path) -> None:
    bare = source.with_name("bare.git")
    fresh = lock(bare, "refs/heads/main.lock", 0)
    assert clear_stale_locks(bare) == [] and fresh.exists()
    assert clear_stale_locks(bare, older_than=0) == ["refs/heads/main.lock"]


def test_a_mirror_is_made_whole_and_kept_up_to_date(source: Path, tmp_path: Path) -> None:
    mirror = tmp_path / "state" / "mirror.git"
    # A clone that a restart cut short.
    partial = tmp_path / "state" / "mirror.git.partial"
    partial.mkdir(parents=True)
    (partial / "HEAD").write_text("half")
    fetch_mirror(mirror, str(source))
    assert not partial.exists()

    newest = commit(source)
    lock(mirror, "refs/heads/main.lock", 120)
    fetch_mirror(mirror, str(source))
    assert run_git(mirror, "rev-parse", "refs/heads/main").strip() == newest


def test_a_mirror_that_cannot_be_made_leaves_nothing_that_looks_like_one(tmp_path: Path) -> None:
    mirror = tmp_path / "mirror.git"
    with pytest.raises(GitError):
        fetch_mirror(mirror, str(tmp_path / "missing"))
    assert not mirror.exists()
