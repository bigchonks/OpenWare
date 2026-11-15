import json
import shlex
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.record import GateLog
from suite_harness.sandbox.docker import Container, Limits, StepResult, extract
from suite_harness.sandbox.trees import Tree
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.scoring import Limits as ScoringLimits

SUITE = ("node", "packages/structure/src/cli.ts")
ARTIFACT_LIMIT = 256 * 1024 * 1024
# Dependencies are mounted read-only, so Vitest keeps its module cache in /tmp.
VITEST_FLAGS = "--fsModuleCachePath=/tmp/vitest-cache"

Command = tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Step:
    """Commands that run in order until one fails. `stdout` receives the last command's output."""

    name: str
    commands: tuple[Command, ...]
    code: ErrorCode
    timeout: str
    stdout: str | None = None

    @property
    def script(self) -> str:
        script = " && ".join(shlex.join(command) for command in self.commands)
        return f"{script} > {shlex.quote(self.stdout)}" if self.stdout else script


@dataclass(frozen=True, slots=True)
class StepPaths:
    """Where steps write: the changed-path list, the metrics JSON and Vitest's module cache."""

    changed: str
    metrics: str
    vitest_cache: str


DOCKER_PATHS = StepPaths(".harness/changed.txt", ".harness/metrics.json", "/tmp/vitest-cache")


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


def _cargo(tool: str, subcommand: str) -> Command:
    """A Cargo subcommand for a native tool, run from the repository root. Cargo reads its
    configuration from the working directory, so the tool's own .cargo/config.toml, with its crate
    folder, is passed explicitly, after the subcommand so that clippy hands it on too."""
    return (
        "cargo",
        subcommand,
        "--config",
        f"tools/{tool}/.cargo/config.toml",
        "--offline",
        "--manifest-path",
        f"tools/{tool}/Cargo.toml",
    )


def native_steps(tool: str, paths: StepPaths) -> list[Step]:
    """A native tool's steps: its crates linked or fetched into target/native-vendor, then the
    structure check, metrics, Rust lints, unit tests and the headless binary the validation tests
    drive, all offline. The release build runs only in the winner check."""
    clippy = (*_cargo(tool, "clippy"), "--all-targets", "--", "-D", "warnings")
    rustfmt = ("cargo", "fmt", "--check", "--manifest-path", f"tools/{tool}/Cargo.toml")
    return [
        Step("vendor", (("bash", "scripts/native-vendor.sh"),), ErrorCode.MINER_BUILD, "build"),
        Step("structure", ((*SUITE, "check", "--changed", paths.changed, f"tools/{tool}"),), ErrorCode.MINER_STRUCTURE, "checks"),
        Step("metrics", ((*SUITE, "metrics", "--json", tool),), ErrorCode.MINER_STRUCTURE, "checks", paths.metrics),
        Step("rust-lint", (clippy, rustfmt), ErrorCode.MINER_RUST_LINT, "checks"),
        Step("unit-tests", (_cargo(tool, "test"),), ErrorCode.MINER_UNIT_TESTS, "unit_tests"),
        Step("headless", native_headless(tool)[1:], ErrorCode.MINER_BUILD, "build"),
    ]  # fmt: skip


def native_build(tool: str) -> tuple[Command, ...]:
    """What builds a native tool for its interface check: its crates, then the release binary."""
    return (("bash", "scripts/native-vendor.sh"), (*_cargo(tool, "build"), "--release"))


def native_package(tool: str, systems: tuple[str, ...] = ()) -> Command:
    """What packages a native tool for download: its release build for each of `systems`, or for
    every system the machine can build for, in the tool's dist folder (scripts/native-package.sh)."""
    return ("bash", "scripts/native-package.sh", tool, *systems)


def native_headless(tool: str) -> tuple[Command, ...]:
    """What builds a native tool's headless binary for its validation tests, in the debug profile
    its unit tests already compiled: its crates, then target/native/debug/headless."""
    return (("bash", "scripts/native-vendor.sh"), (*_cargo(tool, "build"), "--bin", "headless"))


def candidate_steps(
    tool: str,
    crates: list[str],
    crates_changed: bool,
    paths: StepPaths,
    *,
    security: bool = True,
    shell: bool = True,
) -> list[Step]:
    packages = tuple(arg for crate in crates for arg in ("-p", crate))
    rust = bool(crates) and crates_changed
    pnpm = ("pnpm", "--filter", f"@tools/{tool}")
    steps = [
        Step("lint", (("pnpm", "exec", "biome", "check", "--vcs-enabled=false", f"tools/{tool}"),), ErrorCode.MINER_LINT, "checks"),
        Step("structure", ((*SUITE, "check", "--changed", paths.changed, f"tools/{tool}"),), ErrorCode.MINER_STRUCTURE, "checks"),
        Step("imports", ((*SUITE, "check:deps"), (*SUITE, "check:policy")), ErrorCode.MINER_IMPORTS, "checks"),
        Step("unused-code", ((*SUITE, "check:knip"),), ErrorCode.MINER_UNUSED_CODE, "checks"),
    ]  # fmt: skip
    if security:
        steps.append(
            Step("security", ((*SUITE, "check:security"),), ErrorCode.MINER_SECURITY, "checks")
        )
    steps.append(
        Step("metrics", ((*SUITE, "metrics", "--json", tool),), ErrorCode.MINER_STRUCTURE, "checks", paths.metrics)
    )  # fmt: skip
    if rust:
        steps.append(Step("wasm", ((*pnpm, "build:wasm"),), ErrorCode.MINER_BUILD, "build"))
    steps.append(Step("typecheck", ((*pnpm, "typecheck"),), ErrorCode.MINER_TYPECHECK, "checks"))
    if rust:
        clippy = (
            "cargo",
            "clippy",
            "--offline",
            *packages,
            "--all-targets",
            "--",
            "-D",
            "warnings",
        )
        rustfmt = ("cargo", "fmt", "--check", *packages)
        steps.append(Step("rust-lint", (clippy, rustfmt), ErrorCode.MINER_RUST_LINT, "checks"))
    unit: tuple[Command, ...] = ((*pnpm, "test", f"--fsModuleCachePath={paths.vitest_cache}"),)
    if rust:
        unit += (("cargo", "test", "--offline", *packages),)
    build: tuple[Command, ...] = ((*pnpm, "build"),)
    if shell:
        build += (("pnpm", "--filter", "@suite/shell", "build"),)
    steps += [
        Step("unit-tests", unit, ErrorCode.MINER_UNIT_TESTS, "unit_tests"),
        Step("build", build, ErrorCode.MINER_BUILD, "build"),
    ]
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
