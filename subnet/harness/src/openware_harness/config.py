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
    """Only whether the patch applies on main and stays inside its project: seconds, without a
    sandbox. The coordinator does this to every submission before any is tested."""
    unit_tests: bool = False
    """Run the submission's own unit tests and look for commands that got slower, as a miner's check
    does. Neither decides anything."""
    cores: str = ""
    """The cores the sandbox runs on, when evaluations run side by side. Empty for any."""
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
