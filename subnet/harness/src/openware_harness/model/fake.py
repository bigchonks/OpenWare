"""A scripted stand-in for the owner's audit model, for tests."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True, slots=True)
class FakeModel:
    """Answers every request with the script's `audit` object, or with no findings."""

    script: dict[str, Any]

    @classmethod
    def load(cls, path: Path) -> "FakeModel":
        return cls(json.loads(path.read_text()))

    def reply(self, request: dict[str, Any]) -> dict[str, Any]:
        del request
        content = json.dumps(self.script.get("audit", {"findings": []}))
        return {
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": content},
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 1},
        }
