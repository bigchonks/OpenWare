from pathlib import Path

import pytest

from suite_harness.claims.agent_job import harness_source
from suite_harness.config import HarnessConfig
from suite_harness.gates.verify import BrowserRun, check_merged_suite
from suite_harness.sandbox.docker import StepResult
from suite_shared.errors import ErrorCode, HarnessError


def browser(outcomes: dict[str, str]) -> BrowserRun:
    return BrowserRun(outcomes, [], None, StepResult(0, ""))


def test_merged_suite_fails_on_any_test_main_does_not_already_fail() -> None:
    base = browser({"old.spec.ts": "passed", "flaky.spec.ts": "failed"})
    check_merged_suite(base, browser({"old.spec.ts": "passed", "new.spec.ts": "passed"}))
    check_merged_suite(base, browser({"flaky.spec.ts": "failed", "new.spec.ts": "passed"}))
    with pytest.raises(HarnessError) as failure:
        check_merged_suite(base, browser({"old.spec.ts": "passed", "new.spec.ts": "failed"}))
    assert failure.value.code == ErrorCode.MINER_TESTS
    assert "new.spec.ts" in str(failure.value)


@pytest.mark.parametrize(
    ("options", "mode"),
    [
        ({}, "full"),
        ({"screen_only": True}, "screen"),
        ({"merge_check": True}, "merge"),
        ({"evidence_script": Path("e.json")}, "scripted"),
        ({"evidence_script": Path("e.json"), "merge_check": True}, "scripted"),
        ({"evidence_script": Path("e.json"), "screen_only": True}, "screen"),
    ],
)
def test_reports_name_the_mode_that_produced_them(options: dict[str, object], mode: str) -> None:
    config = HarnessConfig(repo=Path("r"), work=Path("w"), cache=Path("c"), **options)  # type: ignore[arg-type]
    assert config.mode == mode


def test_harness_source_is_staged_once_under_the_cache(tmp_path: Path) -> None:
    first = harness_source(tmp_path)
    assert first.parent == tmp_path / "harness-source"
    assert (first / "harness/src/suite_harness/agent/run.py").is_file()
    assert (first / "shared/src/suite_shared/errors.py").is_file()
    assert not list(first.rglob("__pycache__"))
    assert harness_source(tmp_path) == first
    assert [p.name for p in first.parent.iterdir()] == [first.name]
