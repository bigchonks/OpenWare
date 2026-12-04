"""Anthropic's Messages API through the official SDK, streamed, with adaptive thinking."""

import re
import time
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

import anthropic
from anthropic.types.beta import BetaContentBlock, BetaMessage, BetaMessageParam, BetaUsage

from openware_agent_miner.turns import (
    ModelError,
    ToolCall,
    ToolResult,
    ToolSpec,
    Turn,
    encodable,
    passing,
)

MAX_TOKENS = 64000
FALLBACK_BETA = "server-side-fallback-2026-07-01"
JSON_RETRIES = 2
LONG_GAP_SECONDS = 4 * 60
"""A check that takes longer keeps the next request more than five minutes after the start of
the one before it, which the default prompt cache does not last."""
PERMANENT = frozenset({
    "invalid_request_error", "authentication_error", "billing_error", "permission_error",
    "not_found_error",
})  # fmt: skip
"""Error types the same request meets again. An error that comes while a reply streams has no
status code of its own, so its type decides."""
TOO_LONG = re.compile(r"prompt is too long|context (window|limit|length)|too many tokens", re.I)
"""The API has no code for a conversation that outgrew the model, so its message is matched. A
wording this misses is an ordinary refused request."""


def _retry_after(headers: Mapping[str, str]) -> float | None:
    try:
        return max(0.0, float(headers.get("retry-after", "")))
    except ValueError:
        return None


def model_error(error: anthropic.APIError) -> ModelError:
    """An SDK error as the loop sees it: whether the request is worth sending again, how long the
    server asked to wait, and whether the conversation outgrew the model."""
    text = f"{type(error).__name__}: {error}"
    if not isinstance(error, anthropic.APIStatusError):
        return ModelError(text)
    status = error.status_code
    too_long = status == 413 or (status == 400 and TOO_LONG.search(str(error)) is not None)
    return ModelError(
        text,
        retryable=passing(status) if status >= 400 else error.type not in PERMANENT,
        retry_after=_retry_after(error.response.headers),
        overflow=too_long,
    )


def _usage(usage: BetaUsage) -> tuple[int, str]:
    """The tokens the conversation holds with the reply, and the request's counts for the log."""
    read, written = usage.cache_read_input_tokens or 0, usage.cache_creation_input_tokens or 0
    held = usage.input_tokens + read + written + usage.output_tokens
    return held, (
        f"{usage.input_tokens} in, {read} read from the cache, {written} written to it, "
        f"{usage.output_tokens} out"
    )


def _kept(content: Sequence[BetaContentBlock]) -> list[Any]:
    """A reply's content as the history keeps it: each block as the API returned it, and one with
    half a character pair in it as its fields without the half, since no request can carry it."""
    kept: list[Any] = []
    for block in content:
        fields = block.to_dict()
        clean = encodable(fields)
        kept.append(block if clean == fields else clean)
    return kept


class AnthropicProvider:
    """Keeps the conversation as the API returns it: each reply's content goes back as it came,
    except for half a character pair no request can carry (see `_kept`), so thinking blocks stay
    valid, and the history only grows until it is reset as a whole."""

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
        check_seconds: float = 0.0,
    ) -> None:
        """`check_seconds` is how long the model is left alone while a check runs. Above
        LONG_GAP_SECONDS the conversation is cached for an hour: a write costs more than in the
        five-minute cache, and less than writing the whole history again after each check. One
        conversation keeps one cache lifetime."""
        self.client = client
        self.key_variable = key_variable
        self.messages: list[BetaMessageParam] = []
        cache = {"type": "ephemeral"}
        if check_seconds > LONG_GAP_SECONDS:
            cache["ttl"] = "1h"
        self.params: dict[str, Any] = {
            "model": model,
            "max_tokens": MAX_TOKENS,
            "system": system,
            "thinking": {"type": "adaptive"},
            "cache_control": cache,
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

    def reset(self) -> None:
        self.messages = []

    def _stream(self, messages: list[BetaMessageParam], timeout: float) -> BetaMessage:
        """One streamed request, stopped when it runs past `timeout` seconds in all. The loop
        retries failed requests itself, within the agent's deadline."""
        stop = time.monotonic() + timeout
        client = self.client.with_options(timeout=timeout, max_retries=0)
        with client.beta.messages.stream(messages=messages, **self.params) as stream:
            _read(stream, stop, timeout)
            return stream.get_final_message()

    def _request(self, messages: list[BetaMessageParam], timeout: float) -> BetaMessage:
        for attempt in range(JSON_RETRIES + 1):
            try:
                return self._stream(messages, timeout)
            except TypeError as error:
                # The SDK found no API key or token when it built the request.
                raise ModelError(
                    f"Set {self.key_variable} for the Anthropic API: {error}", retryable=False
                ) from error
            except UnicodeEncodeError as error:
                # Text in the request that UTF-8 cannot hold: the same request fails the same way.
                raise ModelError(
                    f"The request cannot be encoded: {error}", retryable=False
                ) from error
            except ValueError as error:
                # Tool input the SDK could not parse at all: there is no call to answer yet.
                if attempt == JSON_RETRIES:
                    raise ModelError(
                        f"The model's tool input was not valid JSON: {error}"
                    ) from error
            except anthropic.APIError as error:
                raise model_error(error) from error
        raise AssertionError("unreachable")

    def send(self, results: list[ToolResult], text: str, timeout: float) -> Turn:
        content: list[Any] = [
            {"type": "tool_result", "tool_use_id": r.call_id, "content": r.content, "is_error": r.is_error}
            for r in results
        ]  # fmt: skip
        if text:
            content.append({"type": "text", "text": text})
        content = encodable(content)
        pending: list[BetaMessageParam] = [*self.messages, {"role": "user", "content": content}]
        message = self._request(pending, timeout)
        if message.stop_reason == "model_context_window_exceeded":
            raise ModelError(
                "The conversation filled the model's context window", retryable=False, overflow=True
            )
        self.messages = [*pending, {"role": "assistant", "content": _kept(message.content)}]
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
        held, usage = _usage(message.usage)
        stop = ""
        if message.stop_reason == "refusal":
            category = message.stop_details.category if message.stop_details else None
            stop = f"The model declined the request ({category})"
        return Turn(reply, calls, stop, message.stop_reason == "max_tokens", held, usage)


def _read(stream: Iterable[object], stop: float, timeout: float) -> None:
    """Reads a reply to its end. The SDK wraps only a connection that fails before the reply
    starts; one that drops while it streams raises the HTTP library's own error, which is made a
    ModelError here like any other failed request."""
    try:
        for _ in stream:
            if time.monotonic() > stop:
                raise ModelError(f"The reply took longer than {timeout:.0f} seconds")
    except (ModelError, ValueError, anthropic.APIError):
        raise
    except Exception as error:
        raise ModelError(
            f"The reply broke off as it came in: {type(error).__name__}: {error}"
        ) from error
