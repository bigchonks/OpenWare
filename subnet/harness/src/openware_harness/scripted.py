"""Scripted evidence: validation outcomes read from the trees instead of the sandbox.

For exercising the round loop in seconds. A spec id passes on a tree when a source file of the
project's tool holds the line `// meets: <id>`, so main's outcomes follow what merged. A change
whose added lines hold `// winner-issue: <severity>` fails the winner check with that severity.
The evidence file can name ids that fail whatever the tree says. Every other stage, including
rebase, scope, similarity and scoring, runs as usual. Reports produced this way carry
`harness.mode: scripted`.
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path

from openware_harness.gates.playwright_report import TestKey
from openware_harness.local.validation import CODE
from openware_shared.projects import Project
from openware_shared.spec import Spec

MEETS = re.compile(r"^\s*// meets: (\S+)\s*$", re.MULTILINE)
WINNER_ISSUE = re.compile(r"^\+\s*// winner-issue: (high|medium|low)\s*$", re.MULTILINE)
FILE = "scripted"
"""The file name in a scripted test's key, where a real one has its test file."""


@dataclass(frozen=True, slots=True)
class ScriptedEvidence:
    failing: frozenset[str] = frozenset()

    @classmethod
    def load(cls, path: Path) -> "ScriptedEvidence":
        data = json.loads(path.read_text())
        return cls(failing=frozenset(data.get("failing", [])))

    def outcomes(self, tree: Path, project: Project, spec: Spec) -> dict[TestKey, str]:
        """passed or failed for every criterion and bug of the spec, as the tree's markers say."""
        met: set[str] = set()
        for path in sorted((tree / project.tool_dir / "src").rglob("*.ts*")):
            if path.is_file():
                met.update(MEETS.findall(path.read_text(encoding="utf-8", errors="replace")))
        return {
            (FILE, item, CODE): "passed" if item in met and item not in self.failing else "failed"
            for item in spec.items()
        }


def winner_issue(diff: str) -> str | None:
    """The severity a change's added lines ask the scripted winner check to find, if any."""
    found = WINNER_ISSUE.search(diff)
    return found.group(1) if found else None
