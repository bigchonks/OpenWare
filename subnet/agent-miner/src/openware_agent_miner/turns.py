"""What the API-mode agent and its model exchange, whatever the provider."""

from dataclasses import dataclass
from typing import Any, Protocol

from openware_harness.model.client import ToolCall

__all__ = [
    "ModelError",
    "Provider",
    "ToolCall",
    "ToolResult",
    "ToolSpec",
    "Turn",
    "encodable",
    "passing",
]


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
    context_tokens: int | None = None
    """How many tokens the conversation holds with this reply, when the provider says."""
    usage: str = ""
    """The request's token counts as the provider reports them, for the agent's log."""


class ModelError(Exception):
    """The model could not be reached or answered with an error."""

    def __init__(
        self,
        message: str,
        *,
        retryable: bool = True,
        retry_after: float | None = None,
        overflow: bool = False,
    ) -> None:
        super().__init__(message)
        self.retryable = retryable
        """Whether the same request can succeed later, as after a dropped connection or from an
        overloaded server, and not after a refused key or a request the server finds invalid."""
        self.retry_after = retry_after
        """The seconds the server asked to wait before the next try, if it said."""
        self.overflow = overflow
        """The conversation no longer fits the model; only a new one can go on."""


def passing(status: int) -> bool:
    """Whether an HTTP error status can pass by itself: a timeout, a conflict, a rate limit or a
    fault of the server. Any other, such as a refused key or an invalid request, will not."""
    return status in (408, 409, 429) or status >= 500


def encodable(value: Any) -> Any:
    """`value` with every half of a character pair in its strings replaced by a question mark. A
    model can write one, and a tool's refusal can quote it; UTF-8 cannot hold it, so a request
    with one in its history could never be sent."""
    if isinstance(value, str):
        return value.encode("utf-8", "replace").decode("utf-8")
    if isinstance(value, dict):
        return {key: encodable(item) for key, item in value.items()}
    if isinstance(value, list):
        return [encodable(item) for item in value]
    return value


class Provider(Protocol):
    def send(self, results: list[ToolResult], text: str, timeout: float) -> Turn:
        """Sends tool results, then a user text (either may be empty), and returns the next turn.
        A request that takes longer than `timeout` seconds fails with ModelError.

        The conversation only grows when the call succeeds, so a failed call can be repeated.
        """
        ...

    def reset(self) -> None:
        """Forgets the conversation, so the next send starts a new one."""
        ...
