"""The project's validation tests in the sandbox: one Vitest test per spec criterion and bug, run
in Node against the tool's headless session. The tests are the owner's and the tool is the
submission's, so each run has a container of its own."""

import json
import os
import shlex
from collections.abc import Callable
from pathlib import Path

from openware_harness.gates.build import VITEST_FLAGS, sandbox_limits
from openware_harness.gates.playwright_report import TestKey
from openware_harness.local.validation import SEED, CodeResult, parse_report
from openware_harness.locking import exclusive
from openware_harness.sandbox.docker import Container
from openware_harness.sandbox.trees import Tree
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.scoring import Limits
from openware_shared.spec import Spec

VITEST = "node node_modules/vitest/vitest.mjs run -c tests/harness/vitest.validation.config.ts"
SETTINGS = ".harness/validation-settings.json"
REPORT = "/w/validation.json"
LOG = "/w/validation.log"


def workers(limits: Limits) -> int:
    """How many test files run at once: one processor is left for the tool's child processes."""
    return max(1, int(limits.cpus) - 1)


def run_validation(
    tree: Tree,
    image: str,
    limits: Limits,
    project: Project,
    spec: Spec,
    files: list[str],
    owner: str = "",
    seed: str | None = None,
) -> CodeResult:
    """Runs `files`, validation tests of `project` or its damaged-file tests, against the tool in
    `tree`, in a fresh container. The spec's settings go into the tree, where the settings tests
    read them. The tests take their public seed, or `seed` for the winner check's rerun."""
    if not files:
        return CodeResult({}, {}, ran=False)
    settings = tree.source / SETTINGS
    settings.parent.mkdir(parents=True, exist_ok=True)
    settings.write_text(json.dumps(spec.settings()), encoding="utf-8")
    env = {
        "OPENWARE_FILES": ",".join(files),
        "OPENWARE_REPORT": REPORT,
        "OPENWARE_SETTINGS": f"{tree.path}/{SETTINGS}",
        "OPENWARE_PROJECT": project.id,
        "OPENWARE_TOOL": project.tool_dir.removeprefix("tools/"),
        "OPENWARE_WORKERS": str(workers(limits)),
    }
    if seed is not None:
        env[SEED] = seed
    exports = " ".join(f"{key}={shlex.quote(value)}" for key, value in env.items())
    unset = "" if seed is not None else f"unset {SEED}\n"
    script = (
        f"cd {tree.path}\n{unset}export {exports}\n{VITEST} {VITEST_FLAGS} > {LOG} 2>&1 || true\n"
    )
    timeout = limits.step_seconds["validation"]
    container = Container(
        image, sandbox_limits(limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()], owner=owner
    )
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        step = container.run(script, timeout=timeout)
        if step.timed_out:
            return CodeResult({}, {}, ran=False, timed_out=True, log=step.output)
        if not container.started:
            # The run used up the container's memory, which ends the container with it.
            return CodeResult({}, {}, ran=False, log=step.output, fault="ran out of memory")
        log = container.run(f"tail -c 4000 {LOG} 2>/dev/null || true", timeout=60).output
        listed = container.run(f"test -s {REPORT}", timeout=60)
        if not listed.ok:
            return CodeResult({}, {}, ran=False, log=log)
        report = container.read_file(REPORT).decode(errors="replace")
    outcomes, errors, broken = parse_report(Path(tree.path), report)
    return CodeResult(outcomes, errors, True, False, log, tuple(sorted(broken)))


def _rows(tests: dict[TestKey, str]) -> list[list[str]]:
    return [[*key, outcome] for key, outcome in sorted(tests.items())]


def _kept(cache: Path, image: str, files: list[str]) -> dict[TestKey, str] | None:
    """Main's outcomes kept in `cache` for exactly `files` in `image`. None when there are none,
    or the file cannot be read."""
    try:
        data = json.loads(cache.read_text())
        if data["image"] != image or data["files"] != files:
            return None
        return {(file, title, kind): outcome for file, title, kind, outcome in data["tests"]}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def base_outcomes(
    directory: Path,
    project: str,
    image: str,
    files: list[str],
    timeout: int,
    produce: Callable[[], CodeResult],
) -> dict[TestKey, str]:
    """Main's own outcomes for a project's validation tests, kept per commit, project and image
    in the base's `directory`; `produce` runs them when none are kept. Evaluations that share the
    cache wait for the one that runs them.

    Only a run that reached its end is a result. One that ran over its time or left no report
    would read as every test failing on main, which would let a change break any of them: it
    fails the evaluation as main's own fault and is not kept.
    """
    cache = directory / f"validation-{project}.json"
    with exclusive(directory / f"validation-{project}.lock"):
        kept = _kept(cache, image, files)
        if kept is not None:
            return kept
        result = produce()
        if files and not result.ran:
            why = f"ran over {timeout} seconds" if result.timed_out else "left no report"
            raise HarnessError(
                ErrorCode.VALIDATOR_BASE_BROKEN,
                f"Main's own validation tests {why} on {directory.name[:9]}:\n{result.log}",
            )
        data = {"image": image, "files": files, "tests": _rows(result.outcomes)}
        temporary = cache.with_name(f".{cache.name}.{os.getpid()}")
        temporary.write_text(json.dumps(data))
        temporary.replace(cache)
    return result.outcomes
