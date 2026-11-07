from pathlib import Path
from typing import Any

import pytest

from suite_harness.local import base, browser
from suite_harness.local.base import ProjectRun, _project_run, _Suite
from suite_harness.local.browser import SuiteResult, title_filter

ACCEPTANCE = "tests/acceptance/p/a.spec.ts"
TOOL = "tools/p/tests/e2e/a/t.spec.ts"


def test_the_title_filter_matches_whole_titles_at_the_end() -> None:
    assert title_filter({"p.a.one", "p.a-two"}) == ("--grep", r"(?:^|\s)(?:p\.a\-two|p\.a\.one)$")


def test_a_base_runs_met_criteria_in_every_browser_and_confirms_expected_failures(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[list[str], tuple[str, ...], Any]] = []
    answers = {
        ("chromium",): {
            (ACCEPTANCE, "p.a.one", "chromium"): "passed",
            (ACCEPTANCE, "p.a.two", "chromium"): "failed",
            (ACCEPTANCE, "p.a.three", "chromium"): "failed",
            (TOOL, "works", "chromium"): "passed",
        },
        ("firefox", "webkit"): {
            (TOOL, "works", "firefox"): "passed",
            (TOOL, "works", "webkit"): "passed",
            (ACCEPTANCE, "p.a.one", "firefox"): "passed",
            (ACCEPTANCE, "p.a.one", "webkit"): "failed",
        },
    }

    def fake(
        *args: Any, browsers: tuple[str, ...] = ("chromium",), titles: Any = None, **_: Any
    ) -> SuiteResult:
        files = list(args[2])
        calls.append((files, browsers, titles))
        found = answers.get(
            browsers, answers[("firefox", "webkit")] if "webkit" in browsers else {}
        )
        outcomes = {
            k: o for k, o in found.items() if k[0] in files and (titles is None or k[1] in titles)
        }
        if titles == {"p.a.two"}:
            outcomes = {(ACCEPTANCE, "p.a.two", "chromium"): "passed"}
        return SuiteResult(outcomes, [], {})

    monkeypatch.setattr(base, "run_suite", fake)
    monkeypatch.setattr(browser, "run_suite", fake)
    suite = _Suite(tmp_path, "p", [ACCEPTANCE, TOOL], (4177, 4178), tmp_path, "p", 60, 1, "c" * 40)
    previous = ProjectRun({(ACCEPTANCE, "p.a.two", "chromium"): "passed"}, [])
    run = _project_run(suite, previous)
    assert run.acceptance("p") == {"p.a.one": "failed", "p.a.two": "passed", "p.a.three": "failed"}
    assert ([TOOL], ("firefox", "webkit"), None) in calls
    assert ([ACCEPTANCE], ("firefox", "webkit"), {"p.a.one", "p.a.two"}) in calls
    assert ([ACCEPTANCE], ("chromium",), {"p.a.two"}) in calls, "met before, so confirmed"
    assert ([ACCEPTANCE], ("webkit",), {"p.a.one"}) in calls, "other browsers are confirmed"
    assert not any(titles and "p.a.three" in titles for _, _, titles in calls)
