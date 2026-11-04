import json
import shlex
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.bench.stats import Comparison, compare
from suite_harness.gates.playwright_report import annotations
from suite_harness.sandbox.docker import Container
from suite_shared.benchmark import Benchmark
from suite_shared.scoring import PerfSettings

PLAYWRIGHT = "node_modules/.bin/playwright test -c tests/harness/playwright.config.ts"
BLOCK = 5


class BenchmarkError(Exception):
    def __init__(self, side: str, output: str) -> None:
        super().__init__(f"The benchmark did not run on {side}: {output[-2000:]}")
        self.side = side


@dataclass(frozen=True, slots=True)
class Measurement:
    benchmark: str
    input: str
    metric: str
    comparison: Comparison

    def report(self, perf: PerfSettings) -> dict[str, Any]:
        c = self.comparison
        return {
            "benchmark": self.benchmark,
            "input": self.input,
            "metric": self.metric,
            "base_median": c.base_median,
            "candidate_median": c.candidate_median,
            "ratio": round(c.ratio, 4) if c.ratio != float("inf") else 1e9,
            "p_value": round(c.p_value, 6),
            "significant": c.p_value <= perf.max_p_value,
        }


@dataclass
class BenchSession:
    """A container holding the base tree at /w/base and the candidate tree at /w/cand."""

    container: Container
    tool: str
    perf: PerfSettings
    timeout: int

    def _sh(self, script: str, side: str) -> str:
        result = self.container.run(script, timeout=self.timeout)
        if not result.ok:
            raise BenchmarkError("base" if side == "base" else "candidate", result.output)
        return result.output

    def run(self, benchmark: Benchmark, inputs: list[str]) -> list[Measurement]:
        groups = [
            inputs[i : i + benchmark.inputs_per_run]
            for i in range(0, len(inputs), benchmark.inputs_per_run)
        ]
        groups = groups or [[]]
        found: list[Measurement] = []
        for group in groups:
            label = ",".join(Path(p).name for p in group) or "default"
            for metric, (base, cand) in self._measure(benchmark, group).items():
                if len(base) >= 3 and len(cand) >= 3:
                    found.append(Measurement(benchmark.path, label, metric, compare(base, cand)))
        return found

    def _measure(
        self, benchmark: Benchmark, group: list[str]
    ) -> dict[str, tuple[list[float], list[float]]]:
        if benchmark.runner == "playwright":
            return self._playwright(benchmark, group)
        if benchmark.runner == "command":
            return {
                "seconds": self._blocks(
                    lambda side, runs, warm: self._hyperfine(benchmark, group, side, runs, warm)
                )
            }
        return {
            "ns per iteration": self._blocks(
                lambda side, runs, warm: self._criterion(benchmark, group, side, runs, warm)
            )
        }

    def _blocks(self, measure: Any) -> tuple[list[float], list[float]]:
        samples: dict[str, list[float]] = {"base": [], "cand": []}
        blocks = max(1, -(-self.perf.measured_runs // BLOCK))
        for block in range(blocks):
            warmup = self.perf.warmup_runs if block == 0 else 0
            for side in ("base", "cand"):
                samples[side] += measure(side, BLOCK, warmup)
        return samples["base"], samples["cand"]

    def _hyperfine(
        self, benchmark: Benchmark, group: list[str], side: str, runs: int, warmup: int
    ) -> list[float]:
        command = [part.replace("{input}", group[0] if group else "") for part in benchmark.command]
        out = f"/w/hyperfine-{side}.json"
        self._sh(
            f"cd /w/{side}/tools/{self.tool} && hyperfine --shell=none --style=none --runs {runs} "
            f"--warmup {warmup} --export-json {out} {shlex.quote(shlex.join(command))}",
            side,
        )
        data = json.loads(self.container.read_file(out))
        return [float(t) for t in data["results"][0]["times"]]

    def _criterion(
        self, benchmark: Benchmark, group: list[str], side: str, runs: int, warmup: int
    ) -> list[float]:
        env = f"SUITE_BENCH_INPUTS={shlex.quote(json.dumps(group))}"
        warm = max(1, warmup)
        self._sh(
            f"cd /w/{side} && rm -rf target/criterion && {env} cargo bench --offline -p {benchmark.crate} "
            f"--bench {benchmark.bench} -- --noplot --sample-size {max(10, runs)} --warm-up-time {warm}",
            side,
        )
        find = f"find /w/{side}/target/criterion -path '*/new/sample.json' -print -quit"
        sample = self._sh(f'cat "$({find})"', side)
        data = json.loads(sample)
        samples = [t / i for t, i in zip(data["times"], data["iters"], strict=True)]
        return samples[:runs]

    def _playwright(
        self, benchmark: Benchmark, group: list[str]
    ) -> dict[str, tuple[list[float], list[float]]]:
        runs = self.perf.warmup_runs + self.perf.measured_runs
        flow = f"tools/{self.tool}/bench/{benchmark.flow}"
        env = (
            f"SUITE_BENCH_INPUTS={shlex.quote(json.dumps(group))} SUITE_REPORT=/w/bench-report.json "
            f"SUITE_FILES={flow} "
            f'SUITE_RUNS={runs} SUITE_ORIGINS=\'["http://app.localhost:4173","http://app.localhost:5173"]\''
        )
        self.container.run(
            f"cd /w/base && {env} {PLAYWRIGHT} {flow} > /w/bench.log 2>&1 || true", self.timeout
        )
        report = self.container.read_file("/w/bench-report.json").decode(errors="replace")
        samples: dict[str, tuple[list[float], list[float]]] = {}
        for kind, field in (("suite-measure", "ms"), ("suite-size", "bytes")):
            for project, note in annotations(report, kind):
                run, side = _project_position(project)
                if run < self.perf.warmup_runs:
                    continue
                metric = f"{note['name']} {field}"
                samples.setdefault(metric, ([], []))[side].append(float(note[field]))
        for side, name in ((0, "base"), (1, "candidate")):
            if not samples or any(not values[side] for values in samples.values()):
                log = self.container.run("tail -c 3000 /w/bench.log", 60).output
                raise BenchmarkError(name, log)
        return samples


def _project_position(name: str) -> tuple[int, int]:
    """`run-3-side-1` -> (3, 1)."""
    parts = name.split("-")
    return int(parts[1]), int(parts[3])
