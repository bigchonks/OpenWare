import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, TypeVar

from openware_shared.errors import HarnessError

T = TypeVar("T")


@dataclass
class GateLog:
    """The gates a submission went through, in order, for the score report."""

    entries: list[dict[str, Any]] = field(default_factory=list)

    def run(self, name: str, check: Callable[[], T]) -> T:
        started = time.monotonic()
        try:
            result = check()
        except HarnessError as error:
            self.add(name, time.monotonic() - started, error)
            raise
        self.add(name, time.monotonic() - started)
        return result

    def add(self, name: str, seconds: float, error: HarnessError | None = None) -> None:
        """Records a gate that ran elsewhere, such as in a pool of parallel steps."""
        if error is None:
            self.entries.append({"name": name, "status": "passed", "seconds": round(seconds, 2)})
            return
        error.gate = error.gate or name
        self.entries.append(
            {
                "name": name,
                "status": "failed",
                "code": error.code.value,
                "message": error.message,
                "seconds": round(seconds, 2),
            }
        )

    def skip(self, name: str, reason: str) -> None:
        self.entries.append({"name": name, "status": "skipped", "message": reason})
