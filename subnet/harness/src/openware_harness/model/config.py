from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal


@dataclass(frozen=True, slots=True)
class ModelConfig:
    """The owner's audit model. `fake` names a script for the scripted test model instead of a
    real one."""

    url: str = ""
    name: str = ""
    api_key: str = ""
    settings: dict[str, Any] = field(default_factory=dict)
    fake: Path | None = None
    api: Literal["openai", "anthropic"] = "openai"
    """The endpoint's style: OpenAI chat completions, or Anthropic's Messages API."""

    @property
    def label(self) -> str:
        return f"fake:{self.fake.name}" if self.fake else self.name

    @property
    def configured(self) -> bool:
        if self.fake is not None:
            return True
        return bool(self.name and (self.url or self.api == "anthropic"))
