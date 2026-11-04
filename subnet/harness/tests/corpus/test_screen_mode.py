"""The screener's mode against the real sandbox: cheap gates only, the same failures as a full run."""

from dataclasses import replace

import pytest
from conftest import Corpus

from suite_harness.pipeline import evaluate


def screen(corpus: Corpus, name: str) -> dict[str, object]:
    config = replace(corpus.config("screen"), screen_only=True)
    return evaluate(config, corpus.submission(name))


@pytest.mark.docker
def test_screen_passes_good_work_without_running_browsers_or_claims(corpus: Corpus) -> None:
    report = screen(corpus, "good-reorder")
    assert report["status"] == "scored", report["error"]
    assert report["harness"]["mode"] == "screen"  # type: ignore[index]
    names = [g["name"] for g in report["gates"]]  # type: ignore[attr-defined]
    assert {"rebase", "scope", "build"} <= set(names)
    assert not {"tests", "claim-tests", "browser-agent", "benchmarks"} & set(names)
    assert report["claims"] == [] and report["submission_score"] == 0.0


@pytest.mark.docker
@pytest.mark.parametrize(
    ("name", "code"), [("bad-types", "MINER_TYPECHECK"), ("bad-scope", "MINER_SCOPE")]
)
def test_screen_fails_what_the_full_run_fails(corpus: Corpus, name: str, code: str) -> None:
    report = screen(corpus, name)
    assert report["status"] == "failed"
    assert report["error"]["code"] == code  # type: ignore[index]
