from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class ValueRates:
    feature_base: float
    bug_severity: dict[str, float]
    perf_rate: float
    maintenance_per_line: float
    maintenance_per_baseline_fix: float
    maintenance_cap: float


@dataclass(frozen=True, slots=True)
class ScoreSettings:
    half_value: float
    winner_boost: float
    half_life_hours: float
    concentration_cap: float
    cap_min_miners: int


@dataclass(frozen=True, slots=True)
class SimilaritySettings:
    window_hours: float
    min_score: float
    reduce_from: float


@dataclass(frozen=True, slots=True)
class QualitySettings:
    min: float
    weights: dict[str, float]
    complexity_limit: float = 8
    """The cognitive complexity above which a changed function counts against quality."""


@dataclass(frozen=True, slots=True)
class PerfSettings:
    min_speedup: float
    max_p_value: float
    warmup_runs: int
    measured_runs: int
    regression_tolerance: float
    inputs_per_benchmark: int


@dataclass(frozen=True, slots=True)
class RatchetSettings:
    gated: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Limits:
    memory_mb: int
    disk_mb: int
    cpus: float
    pids: int
    step_seconds: dict[str, int]


@dataclass(frozen=True, slots=True)
class WinnerCheckSettings:
    penalty: dict[str, float]
    """Score lost per severity of a winner's worst issue: high, medium and low."""


@dataclass(frozen=True, slots=True)
class Scoring:
    value: ValueRates
    score: ScoreSettings
    similarity: SimilaritySettings
    quality: QualitySettings
    perf: PerfSettings
    ratchet: RatchetSettings
    limits: Limits
    winner_check: WinnerCheckSettings = WinnerCheckSettings(
        {"high": 1.0, "medium": 0.5, "low": 0.1}
    )


def parse_scoring(data: Any) -> Scoring:
    return Scoring(
        value=ValueRates(**data["value"]),
        score=ScoreSettings(**data["score"]),
        similarity=SimilaritySettings(**data["similarity"]),
        quality=QualitySettings(
            min=data["quality"]["min"],
            weights=dict(data["quality"]["weights"]),
            complexity_limit=float(data["quality"].get("complexity_limit", 8)),
        ),
        perf=PerfSettings(**data["perf"]),
        ratchet=RatchetSettings(gated=tuple(data["ratchet"]["gated"])),
        # A commit from before the line limit was removed still names it.
        limits=Limits(
            memory_mb=data["limits"]["memory_mb"],
            disk_mb=data["limits"]["disk_mb"],
            cpus=data["limits"]["cpus"],
            pids=data["limits"]["pids"],
            step_seconds=data["limits"]["step_seconds"],
        ),
        winner_check=WinnerCheckSettings(dict(data["winner_check"]["penalty"]))
        if "winner_check" in data
        else WinnerCheckSettings({"high": 1.0, "medium": 0.5, "low": 0.1}),
    )


def load_scoring(root: Path) -> Scoring:
    data = load_validated(root / "product/scoring.yaml", root / "schemas", "scoring.schema.json")
    return parse_scoring(data)
