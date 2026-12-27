"""The harness's exit criteria, run against the corpus: every check fails for its intended reason
and passes what it should. Docker tests: `pytest -m docker harness/tests/corpus`."""

from pathlib import Path
from typing import Any

import pytest
from cases import CASES, IN_UNIT_TESTS, TOOL
from conftest import Corpus, an_hour_ago, change
from corpus_repo import advance_main, build_repo, replace_in

from openware_harness.patch import parse_patch
from openware_harness.workspace import build_candidate
from openware_shared.context import Comparison
from openware_shared.errors import ErrorCode, HarnessError

VERDICTS = sorted(name for name in CASES if name not in ("copy", *IN_UNIT_TESTS))
REPRODUCED = ["good", "partial", "bad-regression", "bad-scope", "faster"]
TOOLBAR = f"{TOOL}/src/app/toolbar.tsx"


def check(report: dict[str, Any], name: str) -> None:
    want = CASES[name]
    error = report["error"] or {}
    assert report["status"] == want.status, error.get("message", "")[-3000:]
    assert error.get("code") == want.code, error.get("message", "")[-3000:]
    if want.status == "scored":
        assert {feature["id"] for feature in report["features"]} == set(want.features)


@pytest.mark.docker
@pytest.mark.parametrize("name", VERDICTS)
def test_corpus_verdicts(corpus: Corpus, name: str) -> None:
    check(corpus.evaluate(name, "a"), name)


@pytest.mark.docker
def test_a_complete_feature_is_worth_its_value_and_a_part_of_one_nothing(corpus: Corpus) -> None:
    good, partial = corpus.evaluate("good", "a"), corpus.evaluate("partial", "a")
    assert {"pdf.rotate.selected", "pdf.rotate.all"} <= set(good["criteria"])
    assert good["raw_value"] == 100 and good["submission_score"] > 0.5
    assert "pdf.split.extract" in partial["criteria"]
    assert partial["value"] == 0
    incomplete = partial["quality"]["details"]["incomplete_features"]
    assert [feature["id"] for feature in incomplete] == ["pdf.split"]


@pytest.mark.docker
def test_a_measured_speedup_is_worth_value_without_being_claimed(corpus: Corpus) -> None:
    report = corpus.evaluate("faster", "a")
    assert [item["benchmark"] for item in report["perf"]] == ["tools/example/bench/adler32.yaml"]
    assert report["perf"][0]["speedup"] > 1.05 and report["value"] > 0
    assert corpus.evaluate("crate-change", "a")["value"] == 0


@pytest.mark.docker
def test_a_faster_command_is_worth_value_and_a_feature_alone_counts_no_speed(
    corpus: Corpus,
) -> None:
    report = corpus.evaluate("quicker-save", "a")
    assert [item["benchmark"] for item in report["perf"]] == ["save"], report["benchmarks"]
    assert 2 < report["perf"][0]["speedup"] < 4 and report["submission_score"] > 0.5
    assert corpus.evaluate("good", "a")["perf"] == []


@pytest.mark.docker
def test_a_slower_command_is_reported_and_costs_nothing(corpus: Corpus) -> None:
    report = corpus.evaluate("slower-save", "a")
    assert (report["status"], report["perf"]) == ("scored", [])
    [save] = [row for row in report["benchmarks"] if row["benchmark"] == "save"]
    assert save["significant"] and save["ratio"] < 0.5


@pytest.mark.docker
def test_copies_of_recent_high_scoring_work_are_scored_down(corpus: Corpus) -> None:
    original = corpus.evaluate("good", "a")
    assert original["submission_score"] >= 0.5
    earlier = Comparison(
        id="good",
        coldkey="someone-else",
        score=original["submission_score"],
        revealed_at=an_hour_ago(),
        fingerprints=frozenset(original["fingerprints"]),
    )
    report = corpus.evaluate("copy", "a", comparisons=(earlier,))
    check(report, "copy")
    similar = report["similarity"]
    assert similar["score"] >= 0.9 and similar["match"] == "good"
    assert similar["multiplier"] == pytest.approx((1 - similar["score"]) / 0.5, abs=1e-3)
    assert report["submission_score"] < original["submission_score"] / 2


def test_conflicts_with_a_newer_main_are_reported(corpus: Corpus, tmp_path: Path) -> None:
    repo, old_main = build_repo(corpus.root / "repo-newer")
    replace_in(
        repo / TOOLBAR, '<div class="toolbar__actions"></div>', '<div class="toolbar__actions" />'
    )
    newer = advance_main(repo, "newer main")
    older = Corpus(repo, old_main, corpus.root)
    with pytest.raises(HarnessError) as conflict:
        build_candidate(repo, tmp_path / "good", newer, old_main, change(repo, old_main, "good"))
    assert conflict.value.code is ErrorCode.MINER_REBASE_CONFLICT
    patch = older.submission("partial").patch
    assert build_candidate(repo, tmp_path / "partial", newer, old_main, patch).main_commit == newer


@pytest.mark.docker
def test_the_winner_check_passes_a_working_change_and_finds_a_new_violation(corpus: Corpus) -> None:
    passed = corpus.evaluate("good", "merge", merge_check=True)
    assert passed["status"] == "scored", passed["error"]
    assert passed["winner_check"]["status"] == "passed"
    failed = corpus.evaluate("bad-a11y", "merge", merge_check=True)
    assert failed["status"] == "failed" and failed["error"]["code"] == "MINER_WINNER_CHECK"
    found = failed["winner_check"]
    assert (found["severity"], found["penalty"]) == ("low", 0.1), found["issues"]
    assert {issue["kind"] for issue in found["issues"]} == {"accessibility"}


@pytest.mark.docker
def test_two_independent_runs_agree(corpus: Corpus) -> None:
    for name in REPRODUCED:
        first, second = corpus.evaluate(name, "repro-1"), corpus.evaluate(name, "repro-2")
        assert (first["status"], first["error"] and first["error"]["code"]) == (
            second["status"],
            second["error"] and second["error"]["code"],
        ), name
        assert first.get("criteria") == second.get("criteria"), name
        assert first["submission_score"] == second["submission_score"], name


def test_every_case_builds_and_stays_in_its_project(corpus: Corpus) -> None:
    outside = {"bad-protected", "bad-scope"}
    for name, case in CASES.items():
        paths = parse_patch(change(corpus.repo, corpus.main, name)).touched_paths
        assert paths, name
        assert name in outside or all(p.startswith(f"tools/{case.project}/") for p in paths), name
