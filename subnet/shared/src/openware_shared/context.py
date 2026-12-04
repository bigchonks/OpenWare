from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from openware_shared.schemas import load_validated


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
    comparisons: tuple[Comparison, ...] = field(default_factory=tuple)


def parse_context(data: Any) -> EvaluationContext:
    submission = data["submission"]
    return EvaluationContext(
        submission_id=submission["id"],
        coldkey=submission["coldkey"],
        committed_at=datetime.fromisoformat(submission["committed_at"]),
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
