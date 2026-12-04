"""OpenAI-compatible chat completions with tool calls, through the harness's chat client."""

import re
from dataclasses import replace
from typing import Any

from openware_agent_miner.turns import ModelError, ToolResult, ToolSpec, Turn, encodable, passing
from openware_harness.model.client import ChatClient, function_tool
from openware_shared.errors import HarnessError

STATUS = re.compile(r"Model returned (\d{3}):")
"""How the chat client's error names the status an endpoint answered with."""
TOO_LONG = re.compile(
    r"context[ _](length|window|size)|maximum context|too many tokens|prompt is too long", re.I
)
"""How endpoints say that a conversation outgrew the model; each has its own wording, and one this
misses is an ordinary refused request."""


def model_error(error: HarnessError) -> ModelError:
    """The chat client's error as the loop sees it. Without a status, as for a connection that
    failed, the request is worth sending again."""
    found = STATUS.match(error.message)
    if found is None:
        return ModelError(error.message)
    status = int(found.group(1))
    too_long = status in (400, 413) and TOO_LONG.search(error.message) is not None
    return ModelError(error.message, retryable=passing(status), overflow=too_long)


def _usage(usage: dict[str, Any]) -> tuple[int | None, str]:
    """The tokens the conversation holds with the reply, and the request's counts for the log."""
    counts = [usage.get(key) for key in ("prompt_tokens", "completion_tokens", "total_tokens")]
    if not all(isinstance(count, int) and not isinstance(count, bool) for count in counts):
        return None, ""
    return counts[2], f"{counts[0]} in, {counts[1]} out"


class OpenAIProvider:
    def __init__(self, client: ChatClient, system: str, tools: list[ToolSpec]) -> None:
        self.client = client
        self.tools = [
            function_tool(t.name, t.description, t.properties, list(t.required)) for t in tools
        ]
        self.messages: list[dict[str, Any]] = [{"role": "system", "content": system}]

    def reset(self) -> None:
        self.messages = self.messages[:1]

    def send(self, results: list[ToolResult], text: str, timeout: float) -> Turn:
        pending = [
            {
                "role": "tool",
                "tool_call_id": r.call_id,
                "content": f"Error: {r.content}" if r.is_error else r.content,
            }
            for r in results
        ]
        if text:
            pending.append({"role": "user", "content": text})
        pending = encodable(pending)
        try:
            client = replace(self.client, timeout=min(self.client.timeout, timeout))
            reply = client.complete([*self.messages, *pending], self.tools)
        except HarnessError as error:
            raise model_error(error) from error
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            # An answer that is no chat completion, such as a proxy's own page with status 200.
            raise ModelError(
                f"The endpoint's answer cannot be read: {type(error).__name__}: {error}"
            ) from error
        self.messages += [*pending, encodable(reply.message)]
        held, usage = _usage(reply.usage)
        return Turn(reply.text, reply.tool_calls, context_tokens=held, usage=usage)
