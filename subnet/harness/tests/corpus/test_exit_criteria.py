"""Phase 2 exit criteria, run against the corpus. Docker tests: `pytest -m docker harness/tests/corpus`."""

import statistics
from pathlib import Path
from typing import Any

import pytest
import yaml
from conftest import SUBMISSIONS, Corpus, an_hour_ago, expected, verified_criteria
from corpus_repo import CORPUS, advance_main, build_repo, git

from suite_harness.patch import parse_patch
from suite_harness.pipeline import compared_source, evaluate
from suite_harness.similarity.fingerprint import fingerprint, similarity
from suite_shared.context import Comparison

DOCKER_CASES = sorted(
    p.name
    for p in SUBMISSIONS.iterdir()
    if not expected(p.name).get("live_model_only") and p.name not in {"conflict", "copy-reorder"}
)
REPRODUCED = [
    "good-reorder",
    "perf-merge",
    "bad-regression",
    "bad-a11y",
    "weak-tests",
    "inflated",
    "bad-scope",
]


def check(report: dict[str, Any], want: dict[str, Any]) -> None:
    error = report["error"] or {}
    assert report["status"] == want["status"], error.get("message", "")[-3000:]
    if "code" in want:
        assert error.get("code") == want["code"], error.get("message", "")[-3000:]
    if "verified" in want:
        assert verified_criteria(report) == sorted(want["verified"])
    if want.get("perf_verified"):
        assert any(c["type"] == "perf" and c["status"] == "verified" for c in report["claims"])


@pytest.mark.docker
@pytest.mark.parametrize("name", DOCKER_CASES)
def test_corpus_verdicts(corpus: Corpus, name: str) -> None:
    check(corpus.evaluate(name, "a"), expected(name))


@pytest.mark.docker
def test_copies_of_recent_high_scoring_work_are_scored_down(corpus: Corpus) -> None:
    original = corpus.evaluate("good-reorder", "a")
    assert original["submission_score"] >= 0.5
    earlier = Comparison(
        id="good-reorder",
        coldkey="someone-else",
        score=original["submission_score"],
        revealed_at=an_hour_ago(),
        fingerprints=frozenset(original["fingerprints"]),
    )
    report = corpus.evaluate("copy-reorder", "a", comparisons=(earlier,))
    check(report, expected("copy-reorder"))
    similar = report["similarity"]
    assert similar["score"] >= 0.9 and similar["match"] == "good-reorder"
    assert similar["multiplier"] == pytest.approx((1 - similar["score"]) / 0.5, abs=1e-3)
    assert report["submission_score"] < original["submission_score"] / 2


@pytest.mark.docker
def test_conflicts_with_a_newer_main_are_reported(corpus: Corpus) -> None:
    repo, old_main = build_repo(corpus.root / "repo-newer")
    advance_main(repo, CORPUS / "newer-main.patch", "newer main")
    conflicting = Corpus(repo, old_main, corpus.inputs, corpus.root)
    report = evaluate(
        conflicting.config("newer"), conflicting.submission("conflict", base=old_main)
    )
    check(report, expected("conflict"))
    clean = evaluate(
        conflicting.config("newer"), conflicting.submission("good-reorder", base=old_main)
    )
    assert clean["status"] == "scored", clean["error"]


@pytest.mark.docker
def test_oversized_patches_are_refused_before_any_work(corpus: Corpus) -> None:
    submission = corpus.submission("good-reorder")
    submission = type(submission)(
        submission.patch + "+" + "x" * 600_000 + "\n", submission.manifest, submission.context
    )
    report = evaluate(corpus.config("a"), submission)
    assert report["error"]["code"] == "MINER_PATCH_TOO_LARGE"
    assert [g["name"] for g in report["gates"]] == ["intake"]


@pytest.mark.docker
def test_two_independent_runs_agree(corpus: Corpus) -> None:
    for name in REPRODUCED:
        first, second = corpus.evaluate(name, "repro-1"), corpus.evaluate(name, "repro-2")
        assert (first["status"], first["error"] and first["error"]["code"]) == (
            second["status"],
            second["error"] and second["error"]["code"],
        ), name
        assert verified_criteria(first) == verified_criteria(second), name
        a, b = first["submission_score"], second["submission_score"]
        assert abs(a - b) <= 0.1 * max(a, b, 1e-9), (name, a, b)


def _fingerprints(name: str, exclude: frozenset[int]) -> Any:
    patch = parse_patch((SUBMISSIONS / name / "change.patch").read_text())
    added = {path: lines for path, lines in patch.added_by_file().items() if compared_source(path)}
    return fingerprint(added, exclude=exclude)


def _main_exclusion() -> frozenset[int]:
    base = parse_patch((CORPUS / "base.patch").read_text()).added_by_file()
    root = CORPUS.parents[3]
    skeleton = {
        str(p.relative_to(root)): list(enumerate(p.read_text().splitlines(), 1))
        for p in (root / "tools/pdf-toolkit").rglob("*")
        if p.is_file() and compared_source(str(p.relative_to(root)))
    }
    return fingerprint({k: v for k, v in (skeleton | base).items() if compared_source(k)}).hashes


def test_copies_score_above_0_9_and_independent_work_below_0_5() -> None:
    exclude = _main_exclusion()
    names = ["good-reorder", "copy-reorder", "indep-1", "indep-2", "indep-3"]
    prints = {name: _fingerprints(name, exclude) for name in names}

    def score(a: str, b: str) -> float:
        return max(similarity(prints[a], prints[b].hashes), similarity(prints[b], prints[a].hashes))

    assert score("good-reorder", "copy-reorder") >= 0.9
    independent = [
        ("good-reorder", "indep-1"),
        ("good-reorder", "indep-2"),
        ("good-reorder", "indep-3"),
        ("indep-1", "indep-2"),
        ("indep-2", "indep-3"),
    ]
    assert all(score(a, b) < 0.5 for a, b in independent), {
        f"{a}/{b}": round(score(a, b), 2) for a, b in independent
    }
    # indep-1 and indep-3 were written separately by the same model and converged on the same
    # design. In one round both are original; in a later round the second counts as reuse.
    assert score("indep-1", "indep-3") > 0.5


@pytest.mark.model
def test_browser_agent_matches_expected_verdicts(corpus: Corpus) -> None:
    """Needs SUITE_MODEL_URL, SUITE_MODEL and SUITE_MODEL_API_KEY. Agreement >= 95%, median < 60 s."""
    agreed, total, seconds = 0, 0, []
    for name in sorted(p.name for p in SUBMISSIONS.iterdir() if expected(p.name).get("agent")):
        report = evaluate(corpus.config("live", live_model=True), corpus.submission(name))
        verdicts = {c["id"]: c for claim in report["claims"] for c in claim.get("criteria", [])}
        for criterion, want in expected(name)["agent"].items():
            runs = verdicts.get(criterion, {}).get("runs", [])
            majority = (
                "pass" if sum(r["verdict"] == "pass" for r in runs) * 2 > len(runs) else "fail"
            )
            agreed, total = agreed + (majority == want), total + 1
            seconds += [r["seconds"] for r in runs]
    assert total > 0 and agreed / total >= 0.95, f"{agreed}/{total} criteria agree"
    assert statistics.median(seconds) < 60


def test_corpus_patches_stay_in_their_project() -> None:
    for patch_file in SUBMISSIONS.glob("*/change.patch"):
        paths = parse_patch(patch_file.read_text()).touched_paths
        project = yaml.safe_load((patch_file.parent / "manifest.yaml").read_text())["project"]
        allowed = patch_file.parent.name in {"bad-protected", "bad-dependency"}
        assert allowed or all(p.startswith(f"tools/{project}/") for p in paths), patch_file
    assert git(Path(CORPUS), "rev-parse", "--is-inside-work-tree").strip() == "true"
