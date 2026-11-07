"""OpenAI-compatible chat completions with tool calls, through the harness's chat client."""

from dataclasses import replace
from typing import Any

from suite_agent_miner.turns import ModelError, ToolResult, ToolSpec, Turn
from suite_harness.model.client import ChatClient, function_tool
from suite_shared.errors import HarnessError


class OpenAIProvider:
    def __init__(self, client: ChatClient, system: str, tools: list[ToolSpec]) -> None:
        self.client = client
        self.tools = [
            function_tool(t.name, t.description, t.properties, list(t.required)) for t in tools
        ]
        self.messages: list[dict[str, Any]] = [{"role": "system", "content": system}]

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
        try:
            client = replace(self.client, timeout=min(self.client.timeout, timeout))
            reply = client.complete([*self.messages, *pending], self.tools)
        except HarnessError as error:
            raise ModelError(error.message) from error
        self.messages += [*pending, reply.message]
        return Turn(reply.text, reply.tool_calls)
