"""The damaged-file tests in the winner check and in the full test: which failures count."""

from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from openware_harness.local import check
from openware_harness.local.validation import CODE, CodeResult, damaged_file_tests
from openware_harness.local.winner import (
    DAMAGED,
    damaged_failures,
    damaged_issues,
    damaged_on_base,
    kept_damaged,
)
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

FILE = "tests/damaged/demo.test.ts"
FLAC = (FILE, "tone.flac damaged takes no harm", CODE)
WAV = (FILE, "tone.wav damaged takes no harm", CODE)
HANGS = "Error: tone.flac cut to its first 9 bytes (copy 3 of seed openware): no answer\n at x"
CLEAN = CodeResult({FLAC: "passed", WAV: "skipped"}, {})
BROKEN = CodeResult({FLAC: "failed", WAV: "passed"}, {FLAC: HANGS})
LOST = CodeResult({}, {}, ran=False, log="Killed")
PROJECT = Project("demo", ("tools/demo/**",), 0, (), ())


def runs(*answers: CodeResult) -> Callable[[], CodeResult]:
    """Gives each answer in turn; one run more than that fails the test."""
    left = list(answers)
    return lambda: left.pop(0)


def test_only_a_file_that_now_stops_the_tool_twice_is_an_issue() -> None:
    [issue] = damaged_issues(runs(BROKEN, BROKEN), set)
    assert (issue.severity, issue.kind) == ("medium", DAMAGED)
    assert issue.detail == (
        "tone.flac damaged takes no harm: "
        "tone.flac cut to its first 9 bytes (copy 3 of seed openware): no answer"
    )
    assert damaged_issues(runs(BROKEN, CLEAN), set) == [], "passes the second time"
    assert damaged_issues(runs(BROKEN), lambda: {FLAC}) == [], "staging fails it too"
    slow = CodeResult({FLAC: "skipped"}, {})
    assert damaged_issues(runs(BROKEN, slow), set) == [], "answered, only slowly"


def test_staging_runs_only_for_a_winner_that_fails_and_once_per_commit(tmp_path: Path) -> None:
    def never() -> Any:
        raise AssertionError("staging has nothing to say")

    assert damaged_issues(runs(CLEAN), never) == []
    kept = kept_damaged(tmp_path, "c" * 40, "demo")
    assert damaged_on_base(kept, runs(BROKEN)) == {FLAC}
    assert damaged_on_base(kept, never) == {FLAC}, "kept"
    kept.write_text("[[")
    slow = {WAV}
    assert damaged_on_base(kept, runs(CLEAN)) == slow, "a file cut short is made again"


def test_a_run_without_a_result_is_never_the_winners_fault(tmp_path: Path) -> None:
    kept = kept_damaged(tmp_path, "c" * 40, "demo")
    empty = CodeResult({}, {})
    for run, base in (
        (runs(LOST), runs()),
        (runs(empty), runs()),
        (runs(BROKEN, LOST), runs(CLEAN)),
        (runs(BROKEN), runs(LOST)),
    ):
        kept.unlink(missing_ok=True)
        with pytest.raises(HarnessError, match="did not run on") as error:
            damaged_issues(run, lambda base=base: damaged_on_base(kept, base))
        assert not error.value.code.is_miner_fault
    assert not kept.exists(), "a staging run without a result is not kept"


def test_the_full_test_counts_every_file_that_stops_staging_and_names_its_seed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert damaged_failures(runs(CLEAN)) == [] == damaged_failures(runs(BROKEN, CLEAN))
    assert damaged_file_tests(tmp_path, PROJECT) == [], "a project may have none"
    inputs = SimpleNamespace(
        tree=tmp_path, project=PROJECT, work=tmp_path / "work", jobs=2,
        scoring=load_scoring(find_root(Path(__file__))),
    )  # fmt: skip
    seeds: list[str] = []

    def run_validation(_tree: Path, _project: Project, files: list[str], *_: Any, **kw: Any) -> Any:
        assert files == [FILE]
        seeds.append(kw["seed"])
        return BROKEN

    monkeypatch.setattr(check, "run_validation", run_validation)
    run: Any = SimpleNamespace(inputs=inputs)
    check._damaged_files(run)
    assert seeds == [], "nothing to run"
    (tmp_path / "tests/damaged").mkdir(parents=True)
    (tmp_path / FILE).write_text("")
    with pytest.raises(HarnessError, match=r"tone\.flac cut to its first 9 bytes") as error:
        check._damaged_files(run)
    assert error.value.code is ErrorCode.MINER_TESTS
    assert len(seeds) == 2 and seeds[0] == seeds[1], "the second run has the same files"
    assert f"with seed {seeds[0]}" in error.value.message
