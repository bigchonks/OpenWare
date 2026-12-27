"""The total time one submission may take, over all the steps that work on it."""

from dataclasses import dataclass

from openware_harness.sandbox.docker import Container, StepResult
from openware_shared.errors import ErrorCode, HarnessError


@dataclass
class TimeBudget:
    """Counts the steps run on the submission. Work on main, such as its build and its own
    validation run, is not charged to it."""

    seconds: float
    used: float = 0.0


def run_within(
    budget: TimeBudget | None, container: Container, script: str, timeout: float
) -> StepResult:
    """Runs a step for at most `timeout` seconds, or what is left of `budget` when that is less.
    Raises MINER_TIMEOUT when the budget is what ran out."""
    if budget is None:
        return container.run(script, timeout=timeout)
    left = max(1.0, budget.seconds - budget.used)
    result = container.run(script, timeout=min(timeout, left))
    budget.used += result.seconds
    if result.timed_out and left < timeout:
        raise HarnessError(
            ErrorCode.MINER_TIMEOUT,
            f"The submission took over {budget.seconds:.0f} seconds in total",
        )
    return result
