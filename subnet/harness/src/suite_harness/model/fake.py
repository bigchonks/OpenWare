"""A scripted stand-in for the pinned model, for tests and for running the harness without a key."""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

CRITERION = re.compile(r"Criterion id: (\S+)")


def _reply(message: dict[str, Any]) -> dict[str, Any]:
    return {
        "choices": [{"index": 0, "message": message, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 1},
    }


def _call(index: int, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    return _reply(
        {
            "role": "assistant",
            "content": None,
            "tool_calls": [
                {
                    "id": f"call_{index}",
                    "type": "function",
                    "function": {"name": name, "arguments": json.dumps(arguments)},
                }
            ],
        }
    )


@dataclass(frozen=True, slots=True)
class FakeModel:
    """Agent runs replay `criteria[id].steps`, then pass if every `pass_if` text was observed."""

    script: dict[str, Any]

    @classmethod
    def load(cls, path: Path) -> "FakeModel":
        return cls(json.loads(path.read_text()))

    def reply(self, request: dict[str, Any]) -> dict[str, Any]:
        messages = request.get("messages", [])
        if not request.get("tools"):
            audit = any(str(m.get("content", "")).startswith("SECURITY AUDIT") for m in messages)
            content = (
                self.script.get("audit", {"findings": []})
                if audit
                else self.script.get("review", {})
            )
            return _reply({"role": "assistant", "content": json.dumps(content)})
        prompt = " ".join(str(m.get("content")) for m in messages if m.get("role") == "user")
        found = CRITERION.search(prompt)
        plan = self.script.get("criteria", {}).get(found.group(1) if found else "", {})
        steps = plan.get("steps", [])
        done = sum(1 for m in messages if m.get("role") == "assistant" and m.get("tool_calls"))
        if done < len(steps):
            return _call(done, steps[done]["name"], steps[done].get("arguments", {}))
        observed = " ".join(str(m.get("content")) for m in messages if m.get("role") == "tool")
        missing = [text for text in plan.get("pass_if", ["\0"]) if text not in observed]
        verdict = {
            "result": "fail" if missing else "pass",
            "reason": f"missing: {missing}" if missing else "all observed",
        }
        return _call(done, "verdict", verdict)
