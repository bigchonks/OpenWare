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
    half_life_hours: float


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
class CommandSpeed:
    """How the speed of a tool's commands is compared with main's (docs/harness.md#speed)."""

    min_ms: float = 100
    """The processor time a command's longest run must reach to be compared."""
    min_speedup: float = 1.25
    report_slowdown: float = 2.0
    """A command this much slower is named in the report. It costs the submission nothing."""
    runs: int = 8
    """How often main and the candidate each run again to confirm a difference."""
    max_seconds: int = 300
    """The most time those runs may take together. Without enough of them nothing is confirmed."""


@dataclass(frozen=True, slots=True)
class PerfSettings:
    min_speedup: float
    max_p_value: float
    warmup_runs: int
    measured_runs: int
    regression_tolerance: float
    inputs_per_benchmark: int
    commands: CommandSpeed = CommandSpeed()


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
    submission_seconds: int = 1200
    """The most time all steps on one submission may take together."""
    cores: str = ""
    """The machine's cores to run on, set by the program and never by the file. Empty for any."""


@dataclass(frozen=True, slots=True)
class WinnerCheckSettings:
    penalty: dict[str, float]
    """The share of a refused winner's worth that its miner loses, by its worst issue."""


@dataclass(frozen=True, slots=True)
class ClaimSettings:
    """What happens to a miner whose submission claims a score it does not have."""

    tolerance: float = 0.05
    """How far below its claim a submission may score, as a share of the claim."""
    honest_within: float = 0.01
    """A claim no further above the measured score than this share of it counts as true."""
    most_points: float = 0.3
    """The most one claim adds to its miner's points. Below it, it adds the share it was too high."""
    forgiven: float = 0.05
    """What a true claim takes off the points."""
    blacklist_points: float = 0.8
    """The points at which the anti-cheat blacklists a coldkey."""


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
    claims: ClaimSettings = ClaimSettings()


def parse_scoring(data: Any) -> Scoring:
    return Scoring(
        value=ValueRates(**data["value"]),
        # A commit from before one pool paid for every project names more settings here.
        score=ScoreSettings(data["score"]["half_value"], data["score"]["half_life_hours"]),
        similarity=SimilaritySettings(**data["similarity"]),
        quality=QualitySettings(
            min=data["quality"]["min"],
            weights=dict(data["quality"]["weights"]),
            complexity_limit=float(data["quality"].get("complexity_limit", 8)),
        ),
        perf=PerfSettings(
            **data["perf"] | {"commands": CommandSpeed(**data["perf"].get("commands", {}))}
        ),
        ratchet=RatchetSettings(gated=tuple(data["ratchet"]["gated"])),
        # A commit from before the line limit was removed still names it.
        limits=Limits(
            memory_mb=data["limits"]["memory_mb"],
            disk_mb=data["limits"]["disk_mb"],
            cpus=data["limits"]["cpus"],
            pids=data["limits"]["pids"],
            step_seconds=data["limits"]["step_seconds"],
            submission_seconds=data["limits"].get("submission_seconds", 1200),
        ),
        winner_check=WinnerCheckSettings(dict(data["winner_check"]["penalty"]))
        if "winner_check" in data
        else WinnerCheckSettings({"high": 1.0, "medium": 0.5, "low": 0.1}),
        claims=ClaimSettings(**data.get("claims", {})),
    )


def load_scoring(root: Path) -> Scoring:
    data = load_validated(root / "product/scoring.yaml", root / "schemas", "scoring.schema.json")
    return parse_scoring(data)
