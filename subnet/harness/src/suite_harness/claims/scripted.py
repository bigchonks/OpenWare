"""Scripted evidence: test outcomes and agent verdicts read from a file instead of the sandbox.

For exercising the round loop quickly. Every other stage, including rebase, scope, similarity and
scoring, runs as usual. Reports produced this way carry `harness.mode: scripted`.
"""

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

PASSING = {"base": "failed", "candidate": "passed"}


@dataclass(frozen=True, slots=True)
class ScriptedEvidence:
    tests: dict[str, dict[str, str]] = field(default_factory=dict)
    default_test: dict[str, str] = field(default_factory=lambda: dict(PASSING))
    agent: dict[str, list[str]] = field(default_factory=dict)
    default_agent: list[str] = field(default_factory=lambda: ["pass", "pass", "pass"])

    @classmethod
    def load(cls, path: Path) -> "ScriptedEvidence":
        data = json.loads(path.read_text())
        return cls(
            tests=data.get("tests", {}),
            default_test=data.get("default_test", dict(PASSING)),
            agent=data.get("agent", {}),
            default_agent=data.get("default_agent", ["pass", "pass", "pass"]),
        )

    def test(self, path: str) -> dict[str, str]:
        return dict(self.tests.get(path, self.default_test))

    def agent_runs(self, criterion: str) -> list[dict[str, Any]]:
        verdicts = self.agent.get(criterion, self.default_agent)
        return [{"verdict": v, "reason": "scripted", "seconds": 0, "steps": 0} for v in verdicts]
