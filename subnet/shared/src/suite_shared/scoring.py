from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_shared.schemas import load_validated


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
    copy_penalty: float


@dataclass(frozen=True, slots=True)
class SimilaritySettings:
    window_hours: float
    min_score: float
    reduce_from: float
    copy_at: float
    floor: float


@dataclass(frozen=True, slots=True)
class ClaimSettings:
    max_criteria: int
    min_verified_ratio: float
    agent_runs: int
    agent_seconds: int
    agent_steps: int


@dataclass(frozen=True, slots=True)
class QualitySettings:
    min: float
    review_runs: int
    weights: dict[str, float]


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
    patch_kb: int
    diff_lines: int
    memory_mb: int
    disk_mb: int
    cpus: float
    pids: int
    step_seconds: dict[str, int]


@dataclass(frozen=True, slots=True)
class Scoring:
    value: ValueRates
    score: ScoreSettings
    similarity: SimilaritySettings
    claims: ClaimSettings
    quality: QualitySettings
    perf: PerfSettings
    ratchet: RatchetSettings
    limits: Limits


def parse_scoring(data: Any) -> Scoring:
    return Scoring(
        value=ValueRates(**data["value"]),
        score=ScoreSettings(**data["score"]),
        similarity=SimilaritySettings(**data["similarity"]),
        claims=ClaimSettings(**data["claims"]),
        quality=QualitySettings(**data["quality"]),
        perf=PerfSettings(**data["perf"]),
        ratchet=RatchetSettings(gated=tuple(data["ratchet"]["gated"])),
        limits=Limits(**data["limits"]),
    )


def load_scoring(root: Path) -> Scoring:
    data = load_validated(root / "product/scoring.yaml", root / "schemas", "scoring.schema.json")
    return parse_scoring(data)
