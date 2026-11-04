from dataclasses import dataclass, field
from pathlib import Path

from suite_harness.model.config import ModelConfig


@dataclass(frozen=True, slots=True)
class HarnessConfig:
    repo: Path
    work: Path
    cache: Path
    main_ref: str = "main"
    model: ModelConfig = field(default_factory=ModelConfig)
    bench_inputs: Path | None = None
    run_agent: bool = True
    run_benchmarks: bool = True
    scoring_override: Path | None = None
    evidence_script: Path | None = None
    screen_only: bool = False
    merge_check: bool = False

    @property
    def mode(self) -> str:
        if self.screen_only:
            return "screen"
        if self.evidence_script:
            return "scripted"
        return "merge" if self.merge_check else "full"
