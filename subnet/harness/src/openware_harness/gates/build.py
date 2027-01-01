import json
import shlex
import shutil
import tarfile
import time
import tomllib
from collections.abc import Callable, Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, replace
from functools import partial
from itertools import groupby
from pathlib import Path
from typing import Any

from openware_harness.gates.record import GateLog
from openware_harness.sandbox.budget import TimeBudget, run_within
from openware_harness.sandbox.docker import Container, Limits, StepResult, extract
from openware_harness.sandbox.trees import Tree
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.scoring import Limits as ScoringLimits

OPENWARE = ("node", "packages/structure/src/cli.ts")
ARTIFACT_LIMIT = 256 * 1024 * 1024
# Dependencies are mounted read-only, so Vitest keeps its module cache in /tmp.
VITEST_FLAGS = "--fsModuleCachePath=/tmp/vitest-cache"
RUNS_SUBMITTED_CODE = frozenset({"unused-code", "unit-tests"})
"""The steps that load or run code the submission wrote: knip loads what a tool's files
configure, and the unit tests are the submission's own. The other steps read, check and compile
the tool without running it."""
READS_ONLY = frozenset({"lint", "structure", "imports", "security", "metrics", "typecheck"})
"""The steps that change no file another one reads, so they run side by side."""
AT_ONCE = 3
"""How many of them run at once: each may take a gigabyte of the container's memory."""

Command = tuple[str, ...]

SHELL_BUILD: Command = ("pnpm", "--filter", "@openware/shell", "build")
SHELL_DIST = "apps/shell/dist"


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
    return Limits(limits.memory_mb, limits.disk_mb, limits.cpus, limits.pids, limits.cores)


def crate_names(tool_dir: Path) -> list[str]:
    manifests = sorted(tool_dir.glob("crates/*/Cargo.toml"))
    return [tomllib.loads(path.read_text())["package"]["name"] for path in manifests]


def step_failure(step: Step, result: StepResult) -> HarnessError:
    if result.over_output_limit:
        return HarnessError(
            ErrorCode.MINER_RESOURCE_LIMIT,
            f"{step.name} wrote more output than a step may:\n{result.output[-4000:]}",
            step.name,
        )
    if result.timed_out:
        return HarnessError(ErrorCode.MINER_TIMEOUT, f"{step.name}: {result.output}", step.name)
    if result.out_of_memory or "No space left on device" in result.output:
        return HarnessError(
            ErrorCode.MINER_RESOURCE_LIMIT,
            f"{step.name} ran out of memory or disk:\n{result.output[-4000:]}",
            step.name,
        )
    return HarnessError(step.code, f"{step.name} failed:\n{result.output[-8000:]}", step.name)


def _cargo(tool: str, subcommand: str) -> Command:
    """A Cargo subcommand for a native tool, run from the repository root. Cargo reads its
    configuration from the working directory, so the tool's own .cargo/config.toml, with its crate
    folder, is passed explicitly, after the subcommand so that clippy hands it on too. `--locked`
    keeps Cargo from rewriting the tool's lockfile, whose contents the vendored crates are kept by."""
    return (
        "cargo",
        subcommand,
        "--config",
        f"tools/{tool}/.cargo/config.toml",
        "--offline",
        "--locked",
        "--manifest-path",
        f"tools/{tool}/Cargo.toml",
    )


def native_steps(tool: str, paths: StepPaths) -> list[Step]:
    """A native tool's steps: its crates linked or fetched into target/native-vendor, then the
    structure check, metrics, Rust lints, the check that it compiles for a browser, unit tests and
    the headless binary the validation tests drive, all offline. The release build runs only in
    the winner check."""
    clippy = (*_cargo(tool, "clippy"), "--all-targets", "--", "-D", "warnings")
    rustfmt = ("cargo", "fmt", "--check", "--manifest-path", f"tools/{tool}/Cargo.toml")
    return [
        Step("vendor", (("bash", "scripts/native-vendor.sh"),), ErrorCode.MINER_BUILD, "build"),
        Step("structure", ((*OPENWARE, "check", "--changed", paths.changed, f"tools/{tool}"),), ErrorCode.MINER_STRUCTURE, "checks"),
        Step("metrics", ((*OPENWARE, "metrics", "--json", tool),), ErrorCode.MINER_STRUCTURE, "checks", paths.metrics),
        Step("rust-lint", (clippy, rustfmt), ErrorCode.MINER_RUST_LINT, "checks"),
        Step("browser", (native_browser_check(tool),), ErrorCode.MINER_BUILD, "build"),
        Step("unit-tests", (_cargo(tool, "test"),), ErrorCode.MINER_UNIT_TESTS, "unit_tests"),
        Step("headless", native_headless(tool)[1:], ErrorCode.MINER_BUILD, "build"),
    ]  # fmt: skip


def native_browser_check(tool: str) -> Command:
    """What shows that a native tool also compiles for a browser page, where it runs as well
    (docs/decisions/0069-native-tools-in-the-browser.md). Packaging makes the page itself."""
    return (*_cargo(tool, "check"), "--target", "wasm32-unknown-unknown", "--lib", "--bin", tool)


def native_build(tool: str) -> tuple[Command, ...]:
    """What builds a native tool for its interface check: its crates, then the release binary."""
    return (("bash", "scripts/native-vendor.sh"), (*_cargo(tool, "build"), "--release"))


def native_app(tool: str, binary: str) -> tuple[Command, ...]:
    """What builds a native tool's own window for a look at it, in the debug profile its headless
    binary and unit tests already compiled: its crates, then target/native/debug/<binary>."""
    return (("bash", "scripts/native-vendor.sh"), (*_cargo(tool, "build"), "--bin", binary))


def native_package(tool: str, systems: tuple[str, ...] = ()) -> Command:
    """What packages a native tool for download: its release build for each of `systems`, or for
    every system the machine can build for, in the tool's dist folder (scripts/native-package.sh)."""
    return ("bash", "scripts/native-package.sh", tool, *systems)


def window_runtime(out: str, systems: tuple[str, ...] = ()) -> Command:
    """What builds the desktop window, the program a browser tool's desktop version is made from,
    into the folder `out` for each of `systems` (scripts/window-runtime.sh)."""
    return ("bash", "scripts/window-runtime.sh", "--out", out, *systems)


def window_package(tool: str, systems: tuple[str, ...] = ()) -> Command:
    """What packages a browser tool's desktop version for download: the built tool and shell in
    the desktop window, written into the tool's dist folder (scripts/window-package.sh)."""
    return ("bash", "scripts/window-package.sh", tool, *systems)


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
    related: Sequence[str] = (),
) -> list[Step]:
    """A browser tool's steps. With `related`, the changed paths, only the unit tests that load one
    of them run: the others test what they tested before."""
    packages = tuple(arg for crate in crates for arg in ("-p", crate))
    rust = bool(crates) and crates_changed
    pnpm = ("pnpm", "--filter", f"@tools/{tool}")
    steps = [
        Step("lint", (("pnpm", "exec", "biome", "check", "--vcs-enabled=false", f"tools/{tool}"),), ErrorCode.MINER_LINT, "checks"),
        Step("structure", ((*OPENWARE, "check", "--changed", paths.changed, f"tools/{tool}"),), ErrorCode.MINER_STRUCTURE, "checks"),
        Step("imports", ((*OPENWARE, "check:deps", f"tools/{tool}"), (*OPENWARE, "check:policy")), ErrorCode.MINER_IMPORTS, "checks"),
        Step("unused-code", ((*OPENWARE, "check:knip", f"tools/{tool}"),), ErrorCode.MINER_UNUSED_CODE, "checks"),
    ]  # fmt: skip
    if security:
        steps.append(
            Step("security", ((*OPENWARE, "check:security", "--changed", paths.changed, f"tools/{tool}"),), ErrorCode.MINER_SECURITY, "checks")
        )  # fmt: skip
    steps.append(
        Step("metrics", ((*OPENWARE, "metrics", "--json", tool),), ErrorCode.MINER_STRUCTURE, "checks", paths.metrics)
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
    cached = f"--fsModuleCachePath={paths.vitest_cache}"
    sources = [
        path.removeprefix(f"tools/{tool}/") for path in related if path.endswith((".ts", ".tsx"))
    ]
    unit: tuple[Command, ...] = (
        ((*pnpm, "exec", "vitest", "related", "--run", "--passWithNoTests", cached, *sources),)
        if related
        else ((*pnpm, "test", cached),)
    )
    if rust:
        unit += (("cargo", "test", "--offline", *packages),)
    build: tuple[Command, ...] = ((*pnpm, "build"),)
    if shell:
        build += (SHELL_BUILD,)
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
    container: Container,
    tree: Tree,
    steps: list[Step],
    timeouts: dict[str, int],
    gates: GateLog,
    budget: TimeBudget | None = None,
) -> None:
    """Runs the steps in order, those next to each other that only read side by side. The first in
    order that failed is the one reported, whichever ended first."""

    def run(step: Step, budget: TimeBudget | None) -> StepResult:
        script = f"cd {tree.path}\n{step.script}"
        return run_within(budget, container, script, timeouts[step.timeout])

    for together, group in groupby(steps, key=lambda step: step.name in READS_ONLY):
        batch = list(group)
        if not together or len(batch) == 1:
            for step in batch:
                gates.run(step.name, partial(_check, step, partial(run, step, budget)))
            continue
        shares = [replace(budget) if budget is not None else None for _ in batch]
        started = time.monotonic()
        with ThreadPoolExecutor(AT_ONCE) as pool:
            running = [pool.submit(run, *each) for each in zip(batch, shares, strict=True)]
        if budget is not None:
            budget.used += time.monotonic() - started
        ran = list(zip(batch, running, strict=True))
        # A step over its time ends the container, and with it the steps beside it, so it is the
        # one that failed.
        ran.sort(key=lambda each: not _timed_out(each[1]))
        for step, future in ran:
            _record(gates, step, future)


def _check(step: Step, run: Callable[[], StepResult]) -> None:
    result = run()
    if not result.ok:
        raise step_failure(step, result)


def _timed_out(future: Future[StepResult]) -> bool:
    error = future.exception()
    if error is not None:
        return isinstance(error, HarnessError) and error.code is ErrorCode.MINER_TIMEOUT
    return future.result().timed_out


def _record(gates: GateLog, step: Step, future: Future[StepResult]) -> None:
    """Writes down a step that ran beside others, and raises when it failed."""
    try:
        result = future.result()
        _check(step, lambda: result)
    except HarnessError as error:
        gates.add(step.name, 0.0, error)
        raise
    gates.add(step.name, result.seconds)


def _read_metrics(container: Container, tree: Tree, steps: list[Step]) -> dict[str, Any]:
    """What the metrics step among `steps` wrote, read out of the container."""
    written = next((step.stdout for step in steps if step.name == "metrics" and step.stdout), None)
    if written is None:
        return {}
    metrics = json.loads(container.read_file(f"{tree.path}/{written}"))
    if not isinstance(metrics, dict):
        raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, "The metrics are not a JSON object")
    return metrics


def _read_build(
    container: Container, tree: Tree, artifacts: Path, tool: str | None, shell: bool
) -> None:
    """Takes the build output out of the container into `artifacts`: the build and the crate
    packages of `tool`, or of every tool when none is named, and with `shell` the shell's. Each
    tool.yaml comes from the tree the container was filled from, because no step writes it."""
    built = f"tools/{shlex.quote(tool)}" if tool else "tools/*"
    listing = container.run(
        f"cd {tree.path} && ls -d {built}/dist {built}/crates/*/pkg 2>/dev/null || true", 60
    )
    found = [*([SHELL_DIST] if shell else []), *listing.output.split()]
    if not found:
        raise HarnessError(ErrorCode.MINER_BUILD, "The build left no output to serve")
    paths = [f"{tree.name}/{path}" for path in found]
    try:
        extract(container.read_tree(paths, ARTIFACT_LIMIT), artifacts)
    except tarfile.FilterError as error:
        raise HarnessError(
            ErrorCode.MINER_BUILD, f"The build wrote output that cannot be used: {error}"
        ) from error
    for manifest in tree.source.glob(f"tools/{tool or '*'}/tool.yaml"):
        target = artifacts / tree.name / manifest.relative_to(tree.source)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(manifest, target)


def build_candidate_tree(
    tree: Tree,
    image: str,
    limits: ScoringLimits,
    steps: list[Step],
    gates: GateLog,
    artifacts: Path,
    tool: str | None = None,
    owner: str = "",
    budget: TimeBudget | None = None,
) -> BuildOutput:
    """Runs `steps` on the tree in one container and takes the metrics and the build out of it.

    The steps that run the submission's own code (RUNS_SUBMITTED_CODE) run last, wherever they
    stand in `steps`, after the metrics and the build output have left the container: nothing
    they do can then change what the later stages measure and serve. `tool` names the one tool
    whose build is taken; without it, every tool's is. The shell's build is taken when a step
    builds it: a submission cannot change the shell, so its steps leave that build out and the
    later stages serve main's.
    """
    first = [step for step in steps if step.name not in RUNS_SUBMITTED_CODE]
    last = [step for step in steps if step.name in RUNS_SUBMITTED_CODE]
    shell = any(SHELL_BUILD in step.commands for step in first)
    container = Container(
        image, sandbox_limits(limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()], owner=owner
    )
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        run_steps(container, tree, first, limits.step_seconds, gates, budget)
        metrics = _read_metrics(container, tree, first)
        _read_build(container, tree, artifacts, tool, shell)
        run_steps(container, tree, last, limits.step_seconds, gates, budget)
    return BuildOutput(artifacts / tree.name, metrics)
