"""The project's validation tests in the sandbox: one Vitest test per spec criterion and bug, run
in Node against the tool's headless session. The tests are the owner's and the tool is the
submission's, so each run has a container of its own."""

import json
import os
import re
import shlex
import time
from collections.abc import Callable, Collection
from functools import partial
from pathlib import Path

from openware_harness.gates.build import VITEST_FLAGS, sandbox_limits
from openware_harness.gates.playwright_report import TestKey
from openware_harness.local.validation import SEED, CodeResult, parse_report, test_key
from openware_harness.locking import exclusive
from openware_harness.sandbox.budget import TimeBudget, run_within
from openware_harness.sandbox.docker import Container
from openware_harness.sandbox.trees import Tree
from openware_harness.speed import parse_speeds, speed_rows, speeds_from_rows, totals
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.scoring import Limits, Scoring
from openware_shared.spec import Spec

VITEST = "node node_modules/vitest/vitest.mjs run -c tests/harness/vitest.validation.config.ts"
SETTINGS = ".harness/validation-settings.json"
REPORT = "/w/validation.json"
LOG = "/w/validation.log"
BROKEN_SECONDS = 3600
"""How long a run that timed out on main speaks for that commit before it is tried again."""


def workers(limits: Limits) -> int:
    """How many test files run at once: one processor is left for the tool's child processes."""
    return max(1, int(limits.cpus) - 1)


def _write_settings(tree: Tree, spec: Spec) -> None:
    settings = tree.source / SETTINGS
    settings.parent.mkdir(parents=True, exist_ok=True)
    settings.write_text(json.dumps(spec.settings()), encoding="utf-8")


def _script(
    tree: Tree,
    project: Project,
    files: list[str],
    at_once: int,
    seed: str | None,
    only: str | None = None,
) -> str:
    """Runs `files` in `tree`, only the tests whose title matches `only` when that is given."""
    env = {
        "OPENWARE_FILES": ",".join(files),
        "OPENWARE_REPORT": REPORT,
        "OPENWARE_SETTINGS": f"{tree.path}/{SETTINGS}",
        "OPENWARE_PROJECT": project.id,
        "OPENWARE_TOOL": project.tool_dir.removeprefix("tools/"),
        "OPENWARE_WORKERS": str(at_once),
    }
    if seed is not None:
        env[SEED] = seed
    exports = " ".join(f"{key}={shlex.quote(value)}" for key, value in env.items())
    unset = "" if seed is not None else f"unset {SEED}\n"
    chosen = "" if only is None else f" -t {shlex.quote(only)}"
    return (
        f"cd {tree.path}\nrm -f {REPORT}\n{unset}export {exports}\n"
        f"{VITEST} {VITEST_FLAGS}{chosen} > {LOG} 2>&1 || true\n"
    )


def run_validation(
    tree: Tree,
    image: str,
    limits: Limits,
    project: Project,
    spec: Spec,
    files: list[str],
    owner: str = "",
    seed: str | None = None,
    budget: TimeBudget | None = None,
) -> CodeResult:
    """Runs `files`, validation tests of `project` or its damaged-file tests, against the tool in
    `tree`, in a fresh container. The spec's settings go into the tree, where the settings tests
    read them. The tests take their public seed, or `seed` for the winner check's rerun."""
    if not files:
        return CodeResult({}, {}, ran=False)
    _write_settings(tree, spec)
    script = _script(tree, project, files, workers(limits), seed)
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
        step = run_within(budget, container, script, timeout)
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
    speeds = parse_speeds(report, partial(test_key, Path(tree.path)))
    return CodeResult(outcomes, errors, True, False, log, tuple(sorted(broken)), speeds=speeds)


Runs = list[dict[str, float]]
"""The processor time of each command, in ms, in each of several runs."""


def _exactly(titles: Collection[str]) -> str:
    """A Vitest name filter for exactly these test titles."""
    names = "|".join(re.sub(r"([\\^$.*+?()[\]{}|/])", r"\\\1", title) for title in sorted(titles))
    return f"^({names})$"


def measure_again(
    trees: tuple[Tree, Tree],
    image: str,
    scoring: Scoring,
    project: Project,
    spec: Spec,
    tests: list[TestKey],
    worth: Callable[[Runs, Runs], bool],
    owner: str = "",
) -> tuple[Runs, Runs]:
    """Runs `tests` several times on main and on the candidate, in one container and taking turns,
    and gives each run's processor time by command. It stops early when `worth` finds nothing left
    to confirm in the runs so far. Fewer runs than asked, or none, when they take
    over their time: that decides nothing about the candidate, whose tests passed before."""
    settings, limits = scoring.perf.commands, scoring.limits
    files = sorted({file for file, _, _ in tests})
    only = _exactly({title for _, title, _ in tests})
    found: tuple[Runs, Runs] = ([], [])
    until = time.monotonic() + settings.max_seconds
    container = Container(
        image,
        sandbox_limits(limits),
        mounts=[mount for tree in trees for mount in tree.mounts()],
        tmpfs=[tree.tmpfs() for tree in trees],
        owner=owner,
    )
    with container:
        for tree in trees:
            _write_settings(tree, spec)
            if not container.run(tree.copy_script(), timeout=600).ok:
                raise HarnessError(ErrorCode.VALIDATOR_DOCKER, "Cannot copy the workspaces")
        for turn in range(settings.runs):
            pair: dict[int, dict[str, float]] = {}
            for side in (0, 1) if turn % 2 == 0 else (1, 0):
                left = until - time.monotonic()
                if left < 1:
                    return found
                tree = trees[side]
                script = _script(tree, project, files, 1, None, only)
                if container.run(script, timeout=left).timed_out or not container.started:
                    return found
                report = container.read_file(REPORT).decode(errors="replace")
                speeds = parse_speeds(report, partial(test_key, Path(tree.path)))
                if not set(tests) <= set(speeds):
                    # A test that failed this once did not do its work, so the pair says nothing.
                    break
                pair[side] = totals(speeds, tests)
            else:
                for side in (0, 1):
                    found[side].append(pair[side])
                if not worth(*found):
                    return found
    return found


def _rows(tests: dict[TestKey, str]) -> list[list[str]]:
    return [[*key, outcome] for key, outcome in sorted(tests.items())]


def _kept(cache: Path, image: str, files: list[str]) -> CodeResult | None:
    """Main's outcomes kept in `cache` for exactly `files` in `image`. None when there are none,
    or the file cannot be read."""
    try:
        data = json.loads(cache.read_text())
        if data["image"] != image or data["files"] != files:
            return None
        outcomes = {(file, title, kind): outcome for file, title, kind, outcome in data["tests"]}
        return CodeResult(outcomes, {}, speeds=speeds_from_rows(data["speeds"]))
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _broken(path: Path, image: str) -> str | None:
    """Why main's run in `image` did not end, when that was less than BROKEN_SECONDS ago."""
    try:
        data = json.loads(path.read_text())
        recent = data["image"] == image and time.time() - data["at"] < BROKEN_SECONDS
        return str(data["message"]) if recent else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def base_outcomes(
    directory: Path,
    project: str,
    image: str,
    files: list[str],
    timeout: int,
    produce: Callable[[], CodeResult],
) -> CodeResult:
    """Main's own outcomes for a project's validation tests and what its commands took, kept per commit, project and image
    in the base's `directory`; `produce` runs them when none are kept. Evaluations that share the
    cache wait for the one that runs them.

    Only a run that reached its end is a result. One that ran over its time or left no report
    would read as every test failing on main, which would let a change break any of them: it
    fails the evaluation as main's own fault. One that ran over its time fails the evaluations of
    the next BROKEN_SECONDS too: a main that hangs costs one run, not one for each submission.
    """
    cache = directory / f"validation-{project}.json"
    broken = directory / f"broken-{project}.json"
    with exclusive(directory / f"validation-{project}.lock"):
        kept = _kept(cache, image, files)
        if kept is not None:
            return kept
        known = _broken(broken, image)
        if known is not None:
            raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, known)
        result = produce()
        if files and not result.ran:
            why = f"ran over {timeout} seconds" if result.timed_out else "left no report"
            message = f"Main's own validation tests {why} on {directory.name[:9]}:\n{result.log}"
            if result.timed_out:
                note = {"image": image, "at": time.time(), "message": message}
                broken.write_text(json.dumps(note))
            raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, message)
        data = {
            "image": image,
            "files": files,
            "tests": _rows(result.outcomes),
            "speeds": speed_rows(result.speeds),
        }
        temporary = cache.with_name(f".{cache.name}.{os.getpid()}")
        temporary.write_text(json.dumps(data))
        temporary.replace(cache)
    return result
