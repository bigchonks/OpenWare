import json
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.record import GateLog
from suite_harness.sandbox.docker import Container, Limits, StepResult, extract
from suite_harness.sandbox.trees import Tree
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.scoring import Limits as ScoringLimits

SUITE = "node packages/structure/src/cli.ts"
ARTIFACT_LIMIT = 256 * 1024 * 1024
# Dependencies are mounted read-only, so Vitest keeps its module cache in /tmp.
VITEST_FLAGS = "--fsModuleCachePath=/tmp/vitest-cache"


@dataclass(frozen=True, slots=True)
class Step:
    name: str
    script: str
    code: ErrorCode
    timeout: str


def sandbox_limits(limits: ScoringLimits) -> Limits:
    return Limits(limits.memory_mb, limits.disk_mb, limits.cpus, limits.pids)


def crate_names(tool_dir: Path) -> list[str]:
    manifests = sorted(tool_dir.glob("crates/*/Cargo.toml"))
    return [tomllib.loads(path.read_text())["package"]["name"] for path in manifests]


def step_failure(step: Step, result: StepResult) -> HarnessError:
    if result.timed_out:
        return HarnessError(ErrorCode.MINER_TIMEOUT, f"{step.name}: {result.output}", step.name)
    if result.out_of_memory or "No space left on device" in result.output:
        return HarnessError(
            ErrorCode.MINER_RESOURCE_LIMIT,
            f"{step.name} ran out of memory or disk:\n{result.output[-4000:]}",
            step.name,
        )
    code = step.code
    if "over the project budget" in result.output:
        code = ErrorCode.MINER_BUNDLE_BUDGET
    return HarnessError(code, f"{step.name} failed:\n{result.output[-8000:]}", step.name)


def candidate_steps(tool: str, crates: list[str], crates_changed: bool) -> list[Step]:
    packages = " ".join(f"-p {crate}" for crate in crates)
    rust = bool(crates) and crates_changed
    steps = [
        Step("lint", f"node_modules/.bin/biome check --vcs-enabled=false tools/{tool}", ErrorCode.MINER_LINT, "checks"),
        Step("structure", f"{SUITE} check --changed .harness/changed.txt tools/{tool}", ErrorCode.MINER_STRUCTURE, "checks"),
        Step("imports", f"{SUITE} check:deps && {SUITE} check:policy", ErrorCode.MINER_IMPORTS, "checks"),
        Step("unused-code", f"{SUITE} check:knip", ErrorCode.MINER_UNUSED_CODE, "checks"),
        Step("security", f"{SUITE} check:security", ErrorCode.MINER_SECURITY, "checks"),
        Step("metrics", f"{SUITE} metrics --json {tool} > .harness/metrics.json", ErrorCode.MINER_STRUCTURE, "checks"),
    ]  # fmt: skip
    if rust:
        steps.append(
            Step("wasm", f"pnpm --filter @tools/{tool} build:wasm", ErrorCode.MINER_BUILD, "build")
        )
    steps.append(
        Step(
            "typecheck",
            f"pnpm --filter @tools/{tool} typecheck",
            ErrorCode.MINER_TYPECHECK,
            "checks",
        )
    )
    if rust:
        rust_lint = f"cargo clippy --offline {packages} --all-targets -- -D warnings && cargo fmt --check {packages}"
        steps.append(Step("rust-lint", rust_lint, ErrorCode.MINER_RUST_LINT, "checks"))
    unit = f"pnpm --filter @tools/{tool} test {VITEST_FLAGS}" + (
        f" && cargo test --offline {packages}" if rust else ""
    )
    steps += [
        Step("unit-tests", unit, ErrorCode.MINER_UNIT_TESTS, "unit_tests"),
        Step("build", f"pnpm --filter @tools/{tool} build && pnpm --filter @suite/shell build", ErrorCode.MINER_BUILD, "build"),
    ]  # fmt: skip
    return steps


@dataclass(frozen=True, slots=True)
class BuildOutput:
    artifacts: Path
    metrics: dict[str, Any]


def run_steps(
    container: Container, tree: Tree, steps: list[Step], timeouts: dict[str, int], gates: GateLog
) -> None:
    for step in steps:

        def check(step: Step = step) -> None:
            script = f"cd {tree.path}\n{step.script}"
            result = container.run(script, timeout=timeouts[step.timeout])
            if not result.ok:
                raise step_failure(step, result)

        gates.run(step.name, check)


def build_candidate_tree(
    tree: Tree,
    image: str,
    limits: ScoringLimits,
    steps: list[Step],
    gates: GateLog,
    artifacts: Path,
) -> BuildOutput:
    tool_outputs = ["apps/shell/dist", ".harness/metrics.json"]
    container = Container(image, sandbox_limits(limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()])
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        run_steps(container, tree, steps, limits.step_seconds, gates)
        listing = container.run(
            f"cd {tree.path} && ls -d tools/*/dist tools/*/tool.yaml tools/*/crates/*/pkg 2>/dev/null || true",
            60,
        )
        paths = [f"{tree.name}/{p}" for p in [*tool_outputs, *listing.output.split()]]
        extract(container.read_tree(paths, ARTIFACT_LIMIT), artifacts)
    metrics = json.loads((artifacts / tree.name / ".harness/metrics.json").read_text())
    return BuildOutput(artifacts / tree.name, metrics)
