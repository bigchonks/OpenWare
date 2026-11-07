"""What the API-mode agent and its model exchange, whatever the provider."""

from dataclasses import dataclass
from typing import Any, Protocol

from suite_harness.model.client import ToolCall

__all__ = ["ModelError", "Provider", "ToolCall", "ToolResult", "ToolSpec", "Turn"]


@dataclass(frozen=True, slots=True)
class ToolSpec:
    name: str
    description: str
    properties: dict[str, Any]
    required: tuple[str, ...] = ()

    @property
    def schema(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": self.properties,
            "required": list(self.required),
            "additionalProperties": False,
        }


@dataclass(frozen=True, slots=True)
class ToolResult:
    call_id: str
    content: str
    is_error: bool = False


@dataclass(frozen=True, slots=True)
class Turn:
    text: str
    calls: tuple[ToolCall, ...]
    stop: str = ""
    """Why the run must end without running the calls, such as a refusal."""
    truncated: bool = False
    """The reply hit the output limit, so its tool calls may be incomplete."""


class ModelError(Exception):
    """The model could not be reached or answered with an error."""


class Provider(Protocol):
    def send(self, results: list[ToolResult], text: str, timeout: float) -> Turn:
        """Sends tool results, then a user text (either may be empty), and returns the next turn.
        A request that takes longer than `timeout` seconds fails with ModelError.

        The conversation only grows when the call succeeds, so a failed call can be repeated.
        """
        ...
