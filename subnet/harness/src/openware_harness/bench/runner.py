import json
import re
import shlex
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_harness.bench.stats import Comparison, compare, exact
from openware_harness.gates.playwright_report import annotations, test_outcomes
from openware_harness.sandbox.budget import TimeBudget, run_within
from openware_harness.sandbox.docker import Container
from openware_shared.benchmark import Benchmark
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.scoring import PerfSettings

PLAYWRIGHT = "node_modules/.bin/playwright test -c tests/harness/playwright.config.ts"
BLOCK = 5
FUEL_TARGET = "wasm32-wasip1"
WASM_OPT = "/w/base/node_modules/.bin/wasm-opt"
_RUN = re.compile(r"run-\d+-side-[01]")


class BenchmarkError(Exception):
    def __init__(self, side: str, output: str, problem: str = "The benchmark did not run") -> None:
        super().__init__(f"{problem} on {side}: {output[-2000:]}")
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
    budget: TimeBudget | None = None

    @property
    def ended(self) -> bool:
        """Whether a step ran over its time limit. That stops the container, so nothing more can
        be measured in this session."""
        return not self.container.started

    def _sh(self, script: str, side: str) -> str:
        result = run_within(self.budget, self.container, script, self.timeout)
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
            for metric, comparison in self._compare(benchmark, group).items():
                found.append(Measurement(benchmark.path, label, metric, comparison))
        return found

    def _compare(self, benchmark: Benchmark, group: list[str]) -> dict[str, Comparison]:
        if benchmark.runner == "fuel":
            return {"fuel": self._fuel(benchmark, group)}
        if benchmark.runner == "playwright":
            samples = self._playwright(benchmark, group)
        else:
            samples = {
                "seconds": self._blocks(
                    lambda side, runs, warm: self._hyperfine(benchmark, group, side, runs, warm)
                )
            }
        return {
            metric: compare(base, cand)
            for metric, (base, cand) in samples.items()
            if len(base) >= 3 and len(cand) >= 3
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

    def _fuel(self, benchmark: Benchmark, group: list[str]) -> Comparison:
        base, cand = (self._count(benchmark, group, side) for side in ("base", "cand"))
        if base["output"] != cand["output"]:
            printed = f"main printed {base['output'][:300]!r}, it printed {cand['output'][:300]!r}"
            raise BenchmarkError("candidate", printed, "The output changed")
        return exact(base["fuel"], cand["fuel"])

    def _count(self, benchmark: Benchmark, group: list[str], side: str) -> dict[str, Any]:
        """Builds the bench program for WASI, turns bulk memory copies into loops so they cost
        fuel by size instead of one instruction each, and counts its fuel."""
        assert benchmark.crate and benchmark.bench, "the schema requires both for fuel"
        messages, program, counted = (f"/w/fuel-{side}.{e}" for e in ("cargo", "wasm", "json"))
        self._sh(
            f"cd /w/{side} && cargo build --offline --release --target {FUEL_TARGET} "
            f"-p {benchmark.crate} --bench {benchmark.bench} "
            f"--message-format=json-render-diagnostics > {messages}",
            side,
        )
        built = _executable(self.container.read_file(messages), benchmark.bench)
        if built is None:
            missing = f"Cargo built no program for bench {benchmark.bench}"
            raise BenchmarkError("base" if side == "base" else "candidate", missing)
        inputs = " ".join(shlex.quote(p) for p in group)
        self._sh(
            f"{WASM_OPT} --llvm-memory-copy-fill-lowering {built} -o {program} && "
            f"python -m openware_harness.bench.fuel {counted} {program} {inputs}",
            side,
        )
        counts: dict[str, Any] = json.loads(self.container.read_file(counted))
        return counts

    def _playwright(
        self, benchmark: Benchmark, group: list[str]
    ) -> dict[str, tuple[list[float], list[float]]]:
        runs = self.perf.warmup_runs + self.perf.measured_runs
        flow = f"tools/{self.tool}/bench/{benchmark.flow}"
        env = (
            f"OPENWARE_BENCH_INPUTS={shlex.quote(json.dumps(group))} OPENWARE_REPORT=/w/bench-report.json "
            f"OPENWARE_FILES={flow} "
            f'OPENWARE_RUNS={runs} OPENWARE_ORIGINS=\'["http://app.localhost:4173","http://app.localhost:5173"]\''
        )
        step = run_within(
            self.budget,
            self.container,
            f"cd /w/base && {env} {PLAYWRIGHT} {flow} > /w/bench.log 2>&1 || true",
            self.timeout,
        )
        if step.timed_out:
            # Both builds run in the one step, and its report went with the container, so the
            # side that was slow is not known. As in every other stage, running over the limit
            # with the submission's code is the submission's failure.
            raise HarnessError(
                ErrorCode.MINER_TIMEOUT, f"{benchmark.path} ran over {self.timeout} seconds"
            )
        report = self.container.read_file("/w/bench-report.json").decode(errors="replace")
        samples: dict[str, tuple[list[float], list[float]]] = {}
        for kind, field in (("openware-measure", "ms"), ("openware-size", "bytes")):
            for project, note in annotations(report, kind):
                run, side = _project_position(project)
                if run < self.perf.warmup_runs:
                    continue
                metric = f"{note['name']} {field}"
                samples.setdefault(metric, ([], []))[side].append(float(note[field]))
        unmeasured = [
            side
            for side in (0, 1)
            if not samples or any(not values[side] for values in samples.values())
        ]
        if unmeasured:
            log = self.container.run("tail -c 3000 /w/bench.log", 60).output
            failed = _failed_side(report)
            side = unmeasured[0] if failed is None else failed
            raise BenchmarkError("candidate" if side else "base", log)
        return samples


def _executable(messages: bytes, bench: str) -> str | None:
    for line in messages.decode(errors="replace").splitlines():
        message = json.loads(line) if line.startswith("{") else {}
        if message.get("reason") == "compiler-artifact" and message["target"]["name"] == bench:
            return message.get("executable")
    return None


def _project_position(name: str) -> tuple[int, int]:
    """`run-3-side-1` -> (3, 1)."""
    parts = name.split("-")
    return int(parts[1]), int(parts[3])


def _failed_side(report: str) -> int | None:
    """The side whose run failed, or None when the report names no failed run. Runs are chained,
    so the first failure ends the benchmark and every later run is skipped: without this, a
    candidate that fails in a warm-up run would leave nothing measured on either side and pass
    for a benchmark that does not run on main."""
    failed = [
        _project_position(project)
        for (_, _, project), outcome in test_outcomes(report).items()
        if outcome == "failed" and _RUN.fullmatch(project)
    ]
    return min(failed)[1] if failed else None
