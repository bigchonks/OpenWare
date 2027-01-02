import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import httpx

from openware_shared.errors import ErrorCode, HarnessError

RETRY_WAITS = (5.0, 15.0, 45.0, 90.0, 180.0)
"""The seconds before each time a request is sent again. A provider's outage often lasts minutes,
and the check that waits for the answer took far longer to get here."""
PATIENCE_SECONDS = 1200.0
"""No request is sent again after this long in all, as when each runs into its timeout."""


@dataclass(frozen=True, slots=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True, slots=True)
class Reply:
    text: str
    tool_calls: tuple[ToolCall, ...]
    message: dict[str, Any]
    usage: dict[str, Any] = field(default_factory=dict)
    """The endpoint's token counts for the request, when it gives them."""


class UnavailableError(HarnessError):
    """The endpoint did not take a request or answer it in time. It may a little later."""

    def __init__(self, message: str) -> None:
        super().__init__(ErrorCode.VALIDATOR_MODEL, message)


def refusal(status: int, text: str) -> HarnessError:
    """The error for an answer with an HTTP status other than 200."""
    message = f"Model returned {status}: {text[:500]}"
    if status == 429 or status >= 500:
        return UnavailableError(message)
    return HarnessError(ErrorCode.VALIDATOR_MODEL, message)


def patiently(ask: Callable[[], Reply], retries: int) -> Reply:
    """What `ask` gives, asked again up to `retries` times while the endpoint is unavailable."""
    until = time.monotonic() + PATIENCE_SECONDS
    for seconds in RETRY_WAITS[:retries]:
        try:
            return ask()
        except UnavailableError:
            if time.monotonic() + seconds >= until:
                raise
            time.sleep(seconds)
    return ask()


@dataclass
class ChatClient:
    """A chat-completions client."""

    base_url: str
    model: str = "pinned"
    timeout: float = 600
    retries: int = len(RETRY_WAITS)
    """How often a request is sent again that the endpoint did not take or answer in time."""
    headers: dict[str, str] = field(default_factory=dict)
    extra: dict[str, Any] = field(default_factory=dict)

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None
    ) -> Reply:
        body: dict[str, Any] = self.extra | {"model": self.model, "messages": messages}
        if tools:
            body |= {"tools": tools, "tool_choice": "auto"}
        return patiently(lambda: self._ask(body), self.retries)

    def _ask(self, body: dict[str, Any]) -> Reply:
        try:
            response = httpx.post(
                f"{self.base_url.rstrip('/')}/chat/completions",
                json=body,
                headers=self.headers,
                timeout=self.timeout,
            )
        except httpx.HTTPError as error:
            raise UnavailableError(f"Model request failed: {error}") from error
        if response.status_code == 429 and "budget" in response.text:
            raise HarnessError(ErrorCode.VALIDATOR_MODEL_BUDGET, response.text[:500])
        if response.status_code != 200:
            raise refusal(response.status_code, response.text)
        return parse_reply(response.json())


def parse_reply(data: dict[str, Any]) -> Reply:
    try:
        message = data["choices"][0]["message"]
    except (KeyError, IndexError, TypeError) as error:
        raise HarnessError(ErrorCode.VALIDATOR_MODEL, f"Unexpected model reply: {data}") from error
    calls = []
    for call in message.get("tool_calls") or []:
        try:
            arguments = json.loads(call["function"].get("arguments") or "{}")
        except ValueError:
            arguments = {"_invalid": call["function"].get("arguments")}
        calls.append(ToolCall(call.get("id", ""), call["function"]["name"], arguments))
    text = message.get("content") or ""
    if isinstance(text, list):
        text = "".join(part.get("text", "") for part in text if isinstance(part, dict))
    usage = data.get("usage")
    return Reply(
        text=text,
        tool_calls=tuple(calls),
        message=message,
        usage=usage if isinstance(usage, dict) else {},
    )


def function_tool(
    name: str, description: str, properties: dict[str, Any], required: list[str]
) -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required,
                "additionalProperties": False,
            },
        },
    }
