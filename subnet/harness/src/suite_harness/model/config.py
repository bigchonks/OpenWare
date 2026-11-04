from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(frozen=True, slots=True)
class ModelConfig:
    """The pinned model. `fake` names a script for the scripted test model instead of a real one."""

    url: str = ""
    name: str = ""
    api_key: str = ""
    settings: dict[str, Any] = field(default_factory=dict)
    fake: Path | None = None
    network: str = "bridge"
    """The Docker network the sandbox's model proxy joins to reach `url`."""

    @property
    def label(self) -> str:
        return f"fake:{self.fake.name}" if self.fake else self.name

    @property
    def configured(self) -> bool:
        return self.fake is not None or bool(self.url and self.name)
