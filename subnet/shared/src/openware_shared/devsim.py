from dataclasses import dataclass
from pathlib import Path

from openware_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class DevsimSettings:
    projects: tuple[str, ...]
    round_minutes: float
    quality_weights: dict[str, float]
    complexity_limit: float = 8
    download_systems: tuple[str, ...] = ()
    """The systems the sim packages native tools for; empty for every system it can build for."""


def load_devsim(root: Path) -> DevsimSettings:
    data = load_validated(root / "product/devsim.yaml", root / "schemas", "devsim.schema.json")
    return DevsimSettings(
        projects=tuple(data["projects"]),
        round_minutes=float(data["round"]["length_minutes"]),
        quality_weights=dict(data["quality"]["weights"]),
        complexity_limit=float(data["quality"]["complexity_limit"]),
        download_systems=tuple(data.get("downloads", {}).get("systems", ())),
    )
