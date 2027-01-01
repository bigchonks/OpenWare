"""The screener's mode against the real sandbox, and the submission's own unit tests, which a miner's
check runs and the screen leaves out."""

from dataclasses import replace

import pytest
from cases import CASES, IN_UNIT_TESTS
from conftest import Corpus

from openware_harness.pipeline import evaluate

FAILS = ("bad-types", "bad-scope")


def screen(corpus: Corpus, name: str) -> dict[str, object]:
    config = replace(corpus.config("screen"), screen_only=True)
    return evaluate(config, corpus.submission(name))


@pytest.mark.docker
def test_screen_passes_good_work_without_running_its_tests(corpus: Corpus) -> None:
    report = screen(corpus, "good")
    assert report["status"] == "scored", report["error"]
    assert report["harness"]["mode"] == "screen"  # type: ignore[index]
    names = [g["name"] for g in report["gates"]]  # type: ignore[attr-defined]
    assert {"rebase", "scope", "build"} <= set(names)
    assert not {"unit-tests", "tests", "benchmarks", "winner-check"} & set(names)
    assert report["tests"] == [] and report["submission_score"] == 0.0


@pytest.mark.docker
@pytest.mark.parametrize("name", FAILS)
def test_screen_fails_bad_work(corpus: Corpus, name: str) -> None:
    report = screen(corpus, name)
    assert report["status"] == "failed"
    assert report["error"]["code"] == CASES[name].code  # type: ignore[index]


@pytest.mark.docker
@pytest.mark.parametrize("name", IN_UNIT_TESTS)
def test_a_miners_check_fails_on_its_own_unit_tests(corpus: Corpus, name: str) -> None:
    config = replace(corpus.config("unit-tests"), unit_tests=True)
    report = evaluate(config, corpus.submission(name))
    assert report["status"] == "failed"
    assert report["error"]["code"] == CASES[name].code
