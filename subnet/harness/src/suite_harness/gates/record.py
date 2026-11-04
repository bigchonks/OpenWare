import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, TypeVar

from suite_shared.errors import HarnessError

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
            error.gate = error.gate or name
            self.entries.append(
                {
                    "name": name,
                    "status": "failed",
                    "code": error.code.value,
                    "message": error.message,
                    "seconds": round(time.monotonic() - started, 2),
                }
            )
            raise
        self.entries.append(
            {"name": name, "status": "passed", "seconds": round(time.monotonic() - started, 2)}
        )
        return result

    def skip(self, name: str, reason: str) -> None:
        self.entries.append({"name": name, "status": "skipped", "message": reason})
