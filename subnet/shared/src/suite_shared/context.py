from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from suite_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class Issue:
    id: int
    project: str
    feature: str
    severity: str
    status: str


@dataclass(frozen=True, slots=True)
class Comparison:
    id: str
    coldkey: str
    score: float
    revealed_at: datetime
    fingerprints: frozenset[int]
    carry_over: bool = False


@dataclass(frozen=True, slots=True)
class EvaluationContext:
    submission_id: str
    coldkey: str
    committed_at: datetime
    met_criteria: frozenset[str] = frozenset()
    issues: tuple[Issue, ...] = ()
    comparisons: tuple[Comparison, ...] = field(default_factory=tuple)

    def issue(self, issue_id: int) -> Issue | None:
        return next((i for i in self.issues if i.id == issue_id), None)


def parse_context(data: Any) -> EvaluationContext:
    submission = data["submission"]
    return EvaluationContext(
        submission_id=submission["id"],
        coldkey=submission["coldkey"],
        committed_at=datetime.fromisoformat(submission["committed_at"]),
        met_criteria=frozenset(data.get("met_criteria", [])),
        issues=tuple(Issue(**item) for item in data.get("issues", [])),
        comparisons=tuple(
            Comparison(
                id=item["id"],
                coldkey=item["coldkey"],
                score=item["score"],
                revealed_at=datetime.fromisoformat(item["revealed_at"]),
                fingerprints=frozenset(item["fingerprints"]),
                carry_over=item.get("carry_over", False),
            )
            for item in data.get("comparisons", [])
        ),
    )


def load_context(path: Path, schema_dir: Path) -> EvaluationContext:
    return parse_context(load_validated(path, schema_dir, "evaluation-context.schema.json"))
