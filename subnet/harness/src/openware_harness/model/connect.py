from dataclasses import dataclass
from typing import Any, Protocol

from openware_harness.model.client import ChatClient, Reply, parse_reply
from openware_harness.model.config import ModelConfig
from openware_harness.model.fake import FakeModel
from openware_harness.model.messages import MessagesClient
from openware_shared.errors import ErrorCode, HarnessError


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


QUICK_SECONDS = 20
"""How long a `quick` request may take, with no retry: one the owner waits for on a page."""


def direct_client(config: ModelConfig, *, quick: bool = False) -> Chat:
    """A client for the owner's audit model."""
    if config.fake is not None:
        return FakeChat(FakeModel.load(config.fake))
    if not config.configured:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "No model is configured")
    if config.api == "anthropic":
        return MessagesClient(
            config.name,
            config.api_key,
            config.url or None,
            extra=dict(config.settings),
            **({"timeout": QUICK_SECONDS, "retries": 0} if quick else {}),
        )
    headers = {"Authorization": f"Bearer {config.api_key}"} if config.api_key else {}
    return ChatClient(
        config.url,
        model=config.name,
        headers=headers,
        extra=dict(config.settings),
        **({"timeout": QUICK_SECONDS, "retries": 0} if quick else {}),
    )
