"""The time all steps on one submission may take together."""

from pathlib import Path

import pytest

from openware_harness.sandbox.budget import TimeBudget, run_within
from openware_harness.sandbox.docker import StepResult
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring


class Box:
    """A container whose steps each need `needs` seconds and are stopped at their time limit."""

    def __init__(self, needs: float) -> None:
        self.needs = needs
        self.limits: list[float] = []

    def run(self, _script: str, timeout: float) -> StepResult:
        self.limits.append(timeout)
        if self.needs > timeout:
            return StepResult(124, "Stopped", True, timeout)
        return StepResult(0, "", False, self.needs)


def test_steps_share_one_budget_and_the_step_that_exceeds_it_fails_the_submission() -> None:
    box, budget = Box(40), TimeBudget(100)
    for _ in range(2):
        assert run_within(budget, box, "step", 60).ok  # type: ignore[arg-type]
    with pytest.raises(HarnessError, match="over 100 seconds in total") as error:
        run_within(budget, box, "step", 60)  # type: ignore[arg-type]
    assert error.value.code is ErrorCode.MINER_TIMEOUT
    assert box.limits == [60, 60, 20], "it is stopped at once, and nothing runs again"


def test_a_steps_own_limit_is_left_to_the_step_that_asked_for_it() -> None:
    result = run_within(TimeBudget(1000), Box(90), "step", 60)  # type: ignore[arg-type]
    assert result.timed_out


def test_work_without_a_budget_has_only_its_own_limit() -> None:
    box = Box(500)
    assert run_within(None, box, "step", 600).ok  # type: ignore[arg-type]
    assert box.limits == [600]


def test_the_total_is_well_above_a_normal_evaluation_and_below_a_report_window() -> None:
    limits = load_scoring(find_root(Path(__file__))).limits
    assert 400 * 2 < limits.submission_seconds < 3600
