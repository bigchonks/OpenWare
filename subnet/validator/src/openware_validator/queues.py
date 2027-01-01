"""The order a validator tests a round's submissions in, and where it stops."""

from collections.abc import Callable
from dataclasses import dataclass

from openware_shared.claims import claimed, is_settled
from openware_shared.sealing import Bundle
from openware_validator.tasks import Task


@dataclass(frozen=True, slots=True)
class Opened:
    task: Task
    bundle: Bundle


@dataclass
class Queue:
    """One project's submissions in a round, highest claim first."""

    order: list[Opened]
    without_claim: list[Opened]
    """Those that claim nothing, which are never tested."""
    best: float
    """The best score found so far."""
    at: int = 0

    def next(self, is_answered: Callable[[Opened], bool]) -> Opened | None:
        """The next submission to test, or None once none that is left can win."""
        while self.at < len(self.order):
            item = self.order[self.at]
            if is_settled(self.best, claimed(item.bundle.manifest)):
                return None
            self.at += 1
            if not is_answered(item):
                return item
        return None

    def left(self) -> list[Opened]:
        return [*self.order[self.at :], *self.without_claim]
