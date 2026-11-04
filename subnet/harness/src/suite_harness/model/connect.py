from dataclasses import dataclass
from typing import Any, Protocol

from suite_harness.model.client import ChatClient, Reply, parse_reply
from suite_harness.model.config import ModelConfig
from suite_harness.model.fake import FakeModel
from suite_shared.errors import ErrorCode, HarnessError


class Chat(Protocol):
    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None
    ) -> Reply: ...


@dataclass(frozen=True, slots=True)
class FakeChat:
    model: FakeModel

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None
    ) -> Reply:
        return parse_reply(self.model.reply({"messages": messages, "tools": tools or []}))


def direct_client(config: ModelConfig) -> Chat:
    """A client for calls made outside the sandbox, such as the quality review."""
    if config.fake is not None:
        return FakeChat(FakeModel.load(config.fake))
    if not config.configured:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "No model is configured")
    return ChatClient(
        config.url,
        model=config.name,
        headers={"Authorization": f"Bearer {config.api_key}"},
        extra=dict(config.settings),
    )
