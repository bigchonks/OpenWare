from dataclasses import dataclass
from pathlib import Path

from openware_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class Benchmark:
    path: str
    runner: str
    inputs_set: str | None
    inputs_per_run: int
    feature: str | None = None
    flow: str | None = None
    crate: str | None = None
    bench: str | None = None
    command: tuple[str, ...] = ()

    @property
    def name(self) -> str:
        return Path(self.path).stem


def load_benchmark(root: Path, path: str) -> Benchmark:
    data = load_validated(root / path, root / "schemas", "benchmark.schema.json")
    inputs = data.get("inputs") or {}
    return Benchmark(
        path=path,
        runner=data["runner"],
        inputs_set=inputs.get("set"),
        inputs_per_run=inputs.get("per_run", 1),
        feature=data.get("feature"),
        flow=data.get("flow"),
        crate=data.get("crate"),
        bench=data.get("bench"),
        command=tuple(data.get("command", ())),
    )
