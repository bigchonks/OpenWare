"""Anthropic-style Messages endpoints, through the official SDK, streamed."""

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, cast

from openware_harness.model.client import (
    RETRY_WAITS,
    Reply,
    UnavailableError,
    patiently,
    refusal,
)
from openware_shared.errors import ErrorCode, HarnessError

if TYPE_CHECKING:
    from anthropic.types import MessageParam

DEFAULTS: dict[str, Any] = {"max_tokens": 32000, "thinking": {"type": "adaptive"}}
"""Merged under the owner's request settings; a setting of null removes a default."""


@dataclass
class MessagesClient:
    """A Messages API client. `base_url` ends before /v1/messages; None means Anthropic's API."""

    model: str
    api_key: str
    base_url: str | None = None
    timeout: float = 600
    extra: dict[str, Any] = field(default_factory=dict)
    retries: int = len(RETRY_WAITS)
    """How often a request is sent again that the endpoint did not take or answer in time."""

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None
    ) -> Reply:
        if tools:
            raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "The Messages client takes no tools")
        if not self.api_key:
            raise HarnessError(
                ErrorCode.VALIDATOR_CONFIG, "An Anthropic-style endpoint needs an API key"
            )
        body = {key: value for key, value in (DEFAULTS | self.extra).items() if value is not None}
        max_tokens = int(body.pop("max_tokens", DEFAULTS["max_tokens"]))
        system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
        if system:
            body["system"] = system
        turns = cast("list[MessageParam]", [m for m in messages if m["role"] != "system"])
        # Imported here: the SDK takes seconds to load, and most programs that import the harness
        # never call a model.
        import anthropic  # noqa: PLC0415

        client = anthropic.Anthropic(
            api_key=self.api_key,
            base_url=self.base_url or None,
            timeout=self.timeout,
            max_retries=0,
        )

        def ask() -> Reply:
            try:
                with client.messages.stream(
                    model=self.model, max_tokens=max_tokens, messages=turns, extra_body=body
                ) as stream:
                    message = stream.get_final_message()
            except anthropic.APIStatusError as error:
                raise refusal(error.status_code, str(error)) from error
            except anthropic.APIError as error:
                raise UnavailableError(f"Model request failed: {error}") from error
            text = "".join(block.text for block in message.content if block.type == "text")
            return Reply(
                text=text,
                tool_calls=(),
                message={"role": "assistant", "content": text},
                usage=message.usage.to_dict(),
            )

        return patiently(ask, self.retries)
