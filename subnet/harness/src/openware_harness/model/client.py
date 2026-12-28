import json
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

from openware_shared.errors import ErrorCode, HarnessError

RETRY_SECONDS = 5.0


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


@dataclass
class ChatClient:
    """A chat-completions client."""

    base_url: str
    model: str = "pinned"
    timeout: float = 600
    retries: int = 2
    """How often a request is sent again that the endpoint did not take or answer in time."""
    headers: dict[str, str] = field(default_factory=dict)
    extra: dict[str, Any] = field(default_factory=dict)

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None
    ) -> Reply:
        body: dict[str, Any] = self.extra | {"model": self.model, "messages": messages}
        if tools:
            body |= {"tools": tools, "tool_choice": "auto"}
        for left in range(self.retries, -1, -1):
            try:
                response = httpx.post(
                    f"{self.base_url.rstrip('/')}/chat/completions",
                    json=body,
                    headers=self.headers,
                    timeout=self.timeout,
                )
            except httpx.HTTPError as error:
                if left:
                    time.sleep(RETRY_SECONDS)
                    continue
                raise HarnessError(
                    ErrorCode.VALIDATOR_MODEL, f"Model request failed: {error}"
                ) from error
            passing = response.status_code == 429 or response.status_code >= 500
            if not (left and passing and "budget" not in response.text):
                break
            time.sleep(RETRY_SECONDS)
        if response.status_code == 429 and "budget" in response.text:
            raise HarnessError(ErrorCode.VALIDATOR_MODEL_BUDGET, response.text[:500])
        if response.status_code != 200:
            raise HarnessError(
                ErrorCode.VALIDATOR_MODEL,
                f"Model returned {response.status_code}: {response.text[:500]}",
            )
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
