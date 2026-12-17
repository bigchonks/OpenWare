from dataclasses import dataclass
from pathlib import Path

from openware_harness.model.config import ModelConfig


@dataclass(frozen=True, slots=True)
class HarnessConfig:
    repo: Path
    work: Path
    cache: Path
    main_ref: str = "main"
    bench_inputs: Path | None = None
    run_benchmarks: bool = True
    scoring_override: Path | None = None
    evidence_script: Path | None = None
    screen_only: bool = False
    merge_check: bool = False
    model: ModelConfig | None = None
    """The owner's AI model, for the security review in the winner check. Without one the
    review does not run."""

    @property
    def mode(self) -> str:
        if self.screen_only:
            return "screen"
        if self.evidence_script:
            return "scripted"
        return "merge" if self.merge_check else "full"
