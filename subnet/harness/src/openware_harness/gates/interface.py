"""The winner check's browser run in the sandbox: the interface check and the accessibility spec,
both the owner's, against a served build in Chromium, Firefox and WebKit. It runs only on a
round's winner before it merges, and on main for comparison; `local/winner.py` says what the
check looks for and turns two runs into a verdict."""

import json
import shlex
from collections.abc import Collection
from dataclasses import dataclass
from typing import Any

from openware_harness.gates.build import sandbox_limits
from openware_harness.gates.playwright_report import TestKey, test_errors, test_outcomes
from openware_harness.gates.verify import ACCESSIBILITY_SPEC, PLAYWRIGHT
from openware_harness.local.browser import INTERFACE_BROWSERS, exact_tests
from openware_harness.local.winner import (
    INTERFACE_SPEC,
    SESSION_TESTS,
    Changed,
    InterfaceRun,
    interface_plan,
)
from openware_harness.sandbox.docker import Container
from openware_harness.sandbox.trees import Tree
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.scoring import Limits
from openware_shared.spec import Spec

PLAN = ".harness/interface-plan.json"
PORTS = (4173, 4174)


@dataclass(frozen=True, slots=True)
class _Pass:
    """One Playwright run in the container: the files, the browsers and either the only tests to run
    or those to leave out."""

    name: str
    files: list[str]
    browsers: tuple[str, ...]
    only: Collection[TestKey] | None = None
    without: Collection[TestKey] = ()


def _script(tree: Tree, tool: str, workers: int, run: _Pass) -> str:
    env = {
        "OPENWARE_REPORT": f"/w/{run.name}.json",
        "OPENWARE_AXE_OUT": f"/w/{run.name}-axe.jsonl",
        "OPENWARE_SECURITY_OUT": "/w/security.jsonl",
        "OPENWARE_INTERFACE_PLAN": f"{tree.path}/{PLAN}",
        "OPENWARE_ALLOWED_PORTS": ",".join(str(port) for port in PORTS),
        "OPENWARE_ORIGINS": json.dumps([f"http://app.localhost:{PORTS[0]}"]),
        "OPENWARE_TOOL": tool,
        "OPENWARE_FILES": ",".join(run.files),
        "OPENWARE_BROWSERS": ",".join(run.browsers),
        "OPENWARE_WORKERS": str(workers),
    }
    exports = " ".join(f"{key}={shlex.quote(value)}" for key, value in env.items())
    chosen = ["--grep", exact_tests(run.only)] if run.only is not None else []
    if run.without:
        chosen += ["--grep-invert", exact_tests(run.without)]
    return (
        f"cd {tree.path}\nexport {exports}\n"
        f"{PLAYWRIGHT} {shlex.join(chosen)} > /w/{run.name}.log 2>&1 || true\n"
        f"touch /w/{run.name}.json /w/{run.name}-axe.jsonl /w/security.jsonl\n"
    )


def _lines(container: Container, path: str) -> list[dict[str, Any]]:
    text = container.read_file(path).decode(errors="replace")
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def _failed_again(
    container: Container, tree: Tree, tool: str, workers: int, failed: list[TestKey], timeout: int
) -> tuple[frozenset[TestKey], list[dict[str, Any]]] | None:
    """Runs the failed tests once more, in the browsers they failed in. Gives the ones that passed
    this time and what the accessibility spec recorded, or None when the run was stopped at its
    time limit."""
    again = _Pass(
        "again",
        sorted({key[0] for key in failed}),
        tuple(sorted({key[2] for key in failed})),
        failed,
    )
    step = container.run(_script(tree, tool, workers, again), timeout=timeout)
    if step.timed_out or not container.started:
        return None
    outcomes = test_outcomes(container.read_file("/w/again.json").decode(errors="replace"))
    passed = frozenset(key for key in failed if outcomes.get(key) == "passed")
    return passed, _lines(container, "/w/again-axe.jsonl")


def interface_run(
    tree: Tree,
    image: str,
    limits: Limits,
    project: Project,
    spec: Spec,
    met: frozenset[str],
    owner: str = "",
    only: Collection[TestKey] | None = None,
    changed: Changed | None = None,
    known: Collection[TestKey] = (),
) -> InterfaceRun:
    """Serves the built `tree` and runs the interface check and the accessibility spec against it
    in every browser. With `only`, it runs just those tests, in the browsers they name, and the
    session test, which every run has. With `changed`, it checks only what that can have broken. The tests in `known` are left out. A failure runs once more before it counts. `met` holds the criteria and bugs
    the build meets by its validation tests, which decides what the check uses."""
    tool = project.tool_dir.removeprefix("tools/")
    plan = tree.source / PLAN
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(
        json.dumps(interface_plan(spec, project, met, changed), indent=1), encoding="utf-8"
    )
    files = [INTERFACE_SPEC]
    if (tree.source / ACCESSIBILITY_SPEC).is_file():
        files.append(ACCESSIBILITY_SPEC)
    timeout = limits.step_seconds["interface"]
    workers = max(1, int(limits.cpus) - 1)
    container = Container(
        image, sandbox_limits(limits), mounts=tree.mounts(), tmpfs=[tree.tmpfs()], owner=owner
    )
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        ports = " ".join(str(port) for port in PORTS)
        served = container.run(f"cd {tree.path} && tests/harness/serve.sh {ports}", timeout=600)
        if not served.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot serve the build: {served.output}"
            )
        first = _Pass("first", files, INTERFACE_BROWSERS, without=known)
        if only is not None:
            used = {key[2] for key in only}
            browsers = tuple(name for name in INTERFACE_BROWSERS if name in used)
            session = {
                (INTERFACE_SPEC, title, name) for title in SESSION_TESTS for name in browsers
            }
            first = _Pass("first", files, browsers, {*only, *session})
        step = container.run(_script(tree, tool, workers, first), timeout=timeout)
        if step.timed_out or not container.started:
            return InterfaceRun({}, {}, [], [], timed_out=True, log=step.output)
        report = container.read_file("/w/first.json").decode(errors="replace")
        log = container.run("tail -c 4000 /w/first.log", timeout=60).output
        outcomes, errors = test_outcomes(report), test_errors(report)
        if not outcomes:
            return InterfaceRun({}, {}, [], [], ran=bool(report.strip()), log=log)
        axe = _lines(container, "/w/first-axe.jsonl")
        failed = sorted(key for key, outcome in outcomes.items() if outcome == "failed")
        if failed:
            again = _failed_again(container, tree, tool, workers, failed, timeout)
            if again is None:
                return InterfaceRun(outcomes, errors, axe, [], timed_out=True, log=log)
            passed, more = again
            outcomes |= dict.fromkeys(passed, "passed")
            errors = {key: message for key, message in errors.items() if key not in passed}
            axe += more
        security = _lines(container, "/w/security.jsonl")
    return InterfaceRun(outcomes, errors, axe, security, True, log)
