import json
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.build import SHELL_DIST, sandbox_limits
from suite_harness.gates.playwright_report import failure_messages, file_outcomes
from suite_harness.sandbox.base import BaseWorkspace
from suite_harness.sandbox.docker import Container, StepResult
from suite_harness.sandbox.trees import Tree, copy_tree
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.scoring import Limits as ScoringLimits

PLAYWRIGHT = "node_modules/.bin/playwright test -c tests/harness/playwright.config.ts"
ACCESSIBILITY_SPEC = "tests/harness/accessibility.spec.ts"


def serving_tree(
    base: BaseWorkspace,
    target: Path,
    artifacts: Path | None,
    files: dict[str, Path],
    cargo: bool = False,
) -> Path:
    """Main's tree with a candidate's build output and extra test files laid over it. The shell
    served is main's own build, unless the output holds one.

    Each tool's tool.yaml comes with its build, because the platform serves a tool's capabilities
    from it at runtime. Serving built tools needs no Rust, so the vendored crates stay out unless
    `cargo` asks for them; every container holds its tree in memory.
    """
    tree = copy_tree(base.repo, target, frozenset() if cargo else frozenset({"vendor"}))
    if artifacts is not None:
        for built in [*artifacts.glob("tools/*/dist"), *artifacts.glob(SHELL_DIST)]:
            destination = tree / built.relative_to(artifacts)
            shutil.rmtree(destination, ignore_errors=True)
            shutil.copytree(built, destination, symlinks=False)
        for manifest in artifacts.glob("tools/*/tool.yaml"):
            shutil.copyfile(manifest, tree / manifest.relative_to(artifacts))
    for path, source in files.items():
        (tree / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, tree / path)
    return tree


@dataclass(frozen=True, slots=True)
class BrowserRun:
    outcomes: dict[str, str]
    axe: list[dict[str, Any]]
    report: str | None
    step: StepResult
    log: str = ""


def run_browser_tests(
    tree: Tree,
    image: str,
    limits: ScoringLimits,
    files: list[str],
    tool: str,
    timeout: int,
    owner: str = "",
) -> BrowserRun:
    """Serves the tree and runs the given Playwright files in a fresh container."""
    container = Container(
        image, sandbox_limits(limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()], owner=owner
    )
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        script = f"""
cd {tree.path}
tests/harness/serve.sh 4173 4174
export SUITE_REPORT=/w/report.json SUITE_AXE_OUT=/w/axe.jsonl SUITE_TOOL={tool} SUITE_FILES={",".join(files)}
{PLAYWRIGHT} {" ".join(files)} > /w/playwright.log 2>&1 || true
touch /w/report.json /w/axe.jsonl
"""
        step = container.run(script, timeout=timeout)
        if step.timed_out:
            return BrowserRun(dict.fromkeys(files, "failed"), [], None, step)
        if not step.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Browser tests did not run: {step.output}"
            )
        report = container.read_file("/w/report.json").decode(errors="replace")
        axe_lines = container.read_file("/w/axe.jsonl").decode(errors="replace").splitlines()
        log = container.run("tail -c 3000 /w/playwright.log", timeout=60).output
    axe = [json.loads(line) for line in axe_lines if line.strip()]
    return BrowserRun(
        file_outcomes(report, files), axe, report, step, failure_messages(report) or log
    )


def axe_keys(run: BrowserRun) -> set[str]:
    return {
        f"{entry['test']} | {violation['id']} | {target}"
        for entry in run.axe
        for violation in entry["violations"]
        for target in violation["targets"]
    }


def check_regressions(base: BrowserRun, candidate: BrowserRun, timeout: int) -> None:
    if candidate.step.timed_out:
        raise HarnessError(ErrorCode.MINER_TIMEOUT, f"Browser tests ran over {timeout} seconds")
    broken = [
        f
        for f, outcome in candidate.outcomes.items()
        if outcome == "failed" and base.outcomes.get(f) == "passed"
    ]
    if broken:
        raise HarnessError(
            ErrorCode.MINER_TESTS,
            f"Tests that pass on main fail with this change: {', '.join(broken)}",
        )


def check_merged_suite(base: BrowserRun, candidate: BrowserRun) -> None:
    """Before a merge, every browser test of the merged result passes, unless it already fails on main."""
    failing = [
        f
        for f, outcome in candidate.outcomes.items()
        if outcome == "failed" and base.outcomes.get(f) != "failed"
    ]
    if failing:
        raise HarnessError(
            ErrorCode.MINER_TESTS, f"Tests fail on the merged result: {', '.join(failing)}"
        )


def check_accessibility(base: BrowserRun, candidate: BrowserRun) -> None:
    new = sorted(axe_keys(candidate) - axe_keys(base))
    if new:
        raise HarnessError(
            ErrorCode.MINER_ACCESSIBILITY,
            "New serious or critical accessibility violations:\n" + "\n".join(new[:20]),
        )
