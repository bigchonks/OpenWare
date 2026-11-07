"""Anthropic's Messages API through the official SDK, streamed, with adaptive thinking."""

import time
from typing import Any

import anthropic
from anthropic.types.beta import BetaMessage, BetaMessageParam

from suite_agent_miner.turns import ModelError, ToolCall, ToolResult, ToolSpec, Turn

MAX_TOKENS = 64000
FALLBACK_BETA = "server-side-fallback-2026-07-01"
JSON_RETRIES = 2


class AnthropicProvider:
    """Keeps the conversation as the API returns it: each reply's content goes back unchanged, so
    thinking blocks stay valid, and the history only grows."""

    def __init__(
        self,
        client: anthropic.Anthropic,
        model: str,
        system: str,
        tools: list[ToolSpec],
        *,
        effort: str | None = "high",
        fallbacks: bool = True,
        key_variable: str = "ANTHROPIC_API_KEY",
    ) -> None:
        self.client = client
        self.key_variable = key_variable
        self.messages: list[BetaMessageParam] = []
        self.params: dict[str, Any] = {
            "model": model,
            "max_tokens": MAX_TOKENS,
            "system": system,
            "thinking": {"type": "adaptive"},
            "cache_control": {"type": "ephemeral"},
            "tools": [
                {
                    "name": t.name,
                    "description": t.description,
                    "input_schema": t.schema,
                    "eager_input_streaming": True,
                }
                for t in tools
            ],
        }
        if effort:
            self.params["output_config"] = {"effort": effort}
        if fallbacks:
            self.params |= {"betas": [FALLBACK_BETA], "fallbacks": "default"}

    def _stream(self, messages: list[BetaMessageParam], timeout: float) -> BetaMessage:
        """One streamed request, stopped when it runs past `timeout` seconds in all. The loop
        retries failed requests itself, within the agent's deadline."""
        stop = time.monotonic() + timeout
        client = self.client.with_options(timeout=timeout, max_retries=0)
        with client.beta.messages.stream(messages=messages, **self.params) as stream:
            for _ in stream:
                if time.monotonic() > stop:
                    raise ModelError(f"The reply took longer than {timeout:.0f} seconds")
            return stream.get_final_message()

    def _request(self, messages: list[BetaMessageParam], timeout: float) -> BetaMessage:
        for attempt in range(JSON_RETRIES + 1):
            try:
                return self._stream(messages, timeout)
            except TypeError as error:
                # The SDK found no API key or token when it built the request.
                raise ModelError(
                    f"Set {self.key_variable} for the Anthropic API: {error}"
                ) from error
            except ValueError as error:
                # Tool input the SDK could not parse at all: there is no call to answer yet.
                if attempt == JSON_RETRIES:
                    raise ModelError(
                        f"The model's tool input was not valid JSON: {error}"
                    ) from error
            except anthropic.APIError as error:
                raise ModelError(f"{type(error).__name__}: {error}") from error
        raise AssertionError("unreachable")

    def send(self, results: list[ToolResult], text: str, timeout: float) -> Turn:
        content: list[Any] = [
            {"type": "tool_result", "tool_use_id": r.call_id, "content": r.content, "is_error": r.is_error}
            for r in results
        ]  # fmt: skip
        if text:
            content.append({"type": "text", "text": text})
        pending: list[BetaMessageParam] = [*self.messages, {"role": "user", "content": content}]
        message = self._request(pending, timeout)
        self.messages = [*pending, {"role": "assistant", "content": message.content}]
        calls = tuple(
            ToolCall(
                block.id,
                block.name,
                block.input if isinstance(block.input, dict) else {"_invalid": block.input},
            )
            for block in message.content
            if block.type == "tool_use"
        )
        reply = "".join(block.text for block in message.content if block.type == "text")
        if message.stop_reason == "refusal":
            category = message.stop_details.category if message.stop_details else None
            return Turn(reply, calls, stop=f"The model declined the request ({category})")
        return Turn(reply, calls, truncated=message.stop_reason == "max_tokens")
