from dataclasses import dataclass
from pathlib import Path

from suite_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class DevsimSettings:
    projects: tuple[str, ...]
    round_minutes: float
    quality_weights: dict[str, float]
    accessibility_scale: float
    complexity_limit: float = 8


def load_devsim(root: Path) -> DevsimSettings:
    data = load_validated(root / "product/devsim.yaml", root / "schemas", "devsim.schema.json")
    return DevsimSettings(
        projects=tuple(data["projects"]),
        round_minutes=float(data["round"]["length_minutes"]),
        quality_weights=dict(data["quality"]["weights"]),
        accessibility_scale=float(data["quality"]["accessibility_scale"]),
        complexity_limit=float(data["quality"]["complexity_limit"]),
    )
