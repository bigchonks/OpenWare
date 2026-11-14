"""The owner's winner check, run on a round's best submission before it merges and never on every
submission. Validation has already decided the winner with code tests; this checks what code tests
cannot see: that the interface works.

It runs, in every browser or in the native session:
- the interface check: each control in the spec that runs a command, and each shortcut, used on the
  built tool, with the command expected to run (tests/harness/interface-check.spec.ts);
- the tool's own browser tests (tools/<tool>/tests/e2e);
- for a browser tool, the accessibility spec.

The same run on the staging commit the winner builds on decides what is new. Each new problem is an
issue: high for a security finding (a request to an origin outside the platform, or a blocked
policy violation), medium for something that stopped working or does not work (the build, an
interface check, a browser test), low for a new accessibility violation. A winner with an issue
is not merged, and its score loses the penalty for its worst issue's severity.
"""

import json
import re
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from suite_harness.gates.build import native_build
from suite_harness.gates.playwright_report import TestKey
from suite_harness.gates.record import GateLog
from suite_harness.gates.verify import ACCESSIBILITY_SPEC
from suite_harness.local.browser import (
    ALL_BROWSERS,
    NATIVE,
    NativeRun,
    Rerun,
    SuiteResult,
    axe_pairs,
    confirm_failures,
    native_run,
    run_suite,
)
from suite_harness.local.commands import local_steps, step_paths
from suite_harness.local.run import command_env, run_command, run_sequence
from suite_shared.errors import HarnessError
from suite_shared.projects import Project
from suite_shared.scoring import Scoring
from suite_shared.spec import Control, Spec

INTERFACE_SPEC = "tests/harness/interface-check.spec.ts"
INTERFACE_NATIVE = "tests/harness/interface-native.spec.ts"
SEVERITIES = ("high", "medium", "low")
SESSION_TESTS = (
    "the interface registers its headless session",
    "the headless binary lists its commands",
)
"""The interface check's test that the interface uses the headless session. It counts once the tool
meets any criterion: before that there is nothing for the interface to run."""
FILE_ARG = re.compile(r"^files?$")


@dataclass(frozen=True, slots=True)
class InterfaceInputs:
    tree: Path
    project: Project
    spec: Spec
    ports: tuple[int, int]
    out: Path
    timeout: int
    workers: int = 2
    promotion: bool = False
    met: frozenset[str] = frozenset()
    """The criteria and bugs the build meets, by its validation tests."""


@dataclass(frozen=True, slots=True)
class InterfaceRun:
    outcomes: dict[TestKey, str]
    errors: dict[TestKey, str]
    axe: list[dict[str, Any]]
    security: list[dict[str, Any]]
    ran: bool = True
    log: str = ""
    build_error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "outcomes": [[*key, outcome] for key, outcome in sorted(self.outcomes.items())],
            "errors": [[*key, message] for key, message in sorted(self.errors.items())],
            "axe": self.axe,
            "security": self.security,
            "ran": self.ran,
            "log": self.log,
            "build_error": self.build_error,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "InterfaceRun":
        return cls(
            {(f, t, p): o for f, t, p, o in data["outcomes"]},
            {(f, t, p): m for f, t, p, m in data["errors"]},
            data["axe"],
            data["security"],
            data["ran"],
            data["log"],
            data["build_error"],
        )


@dataclass(frozen=True, slots=True)
class Issue:
    severity: str
    kind: str
    detail: str


@dataclass(frozen=True, slots=True)
class Verdict:
    """passed, failed (with issues) or error (the check could not run, which is nobody's fault)."""

    status: str
    issues: list[Issue] = field(default_factory=list)
    severity: str | None = None
    penalty: float = 0.0
    message: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "issues": [asdict(issue) for issue in self.issues],
            "severity": self.severity,
            "penalty": self.penalty,
            "message": self.message,
        }


def _target(control: Control) -> dict[str, Any]:
    """Where a control is: its role and name, the menus on the way and the dialog it is in, which
    the check looks in so that a dialog's Generate button is not the menu bar's."""
    return {
        "role": control.role,
        "name": control.name,
        "menu": list(control.menu),
        "dialog": control.dialog,
    }


def _opener(control: Control, spec: Spec) -> Control | None:
    if control.dialog is None:
        return None
    return next((c for f in spec.features for c in f.controls if c.opens == control.dialog), None)


def _focus(target: tuple[str, str] | None) -> dict[str, str] | None:
    return {"role": target[0], "name": target[1]} if target else None


def interface_plan(
    spec: Spec, project: Project, met: frozenset[str] = frozenset()
) -> dict[str, Any]:
    """What the interface check does, from the spec: one check per control that runs a command and
    one per shortcut. Controls whose name holds a placeholder, such as <file>, are left out.

    A check runs once its feature is built: one of the feature's criteria or bugs is in `met`
    (`built`), or the build implements one of the feature's commands (`requires`). So a Save
    button in a dialog of a feature not built yet is not checked, though every tool can save. A shortcut is pressed with the focus on its command's `focus`, or
    the tool's `ui_check` focus."""
    commands = spec.commands()
    files = {
        cid
        for cid, command in commands.items()
        if any(FILE_ARG.match(name) for name, _ in command.args)
    } | {"open"}
    checks: list[dict[str, Any]] = []
    for feature in spec.features:
        requires = [c.id for c in feature.commands]
        items = {c.id for c in feature.criteria} | {
            b.id for b in spec.bugs if b.feature == feature.id
        }
        built = bool(items & met)
        for control in feature.controls:
            if control.command is None or "<" in control.name:
                continue
            where = " > ".join([*control.menu, control.name])
            check: dict[str, Any] = {
                "title": f'{control.command}: {control.role} "{where}"',
                "command": control.command,
                "kind": "control",
                "target": _target(control),
                "chooser": control.command in files,
                "requires": requires,
                "built": built,
            }
            opener = _opener(control, spec)
            if opener is not None:
                check["opener"] = _target(opener)
            checks.append(check)
        for command in feature.commands:
            checks += [
                {"title": f"{command.id}: {keys}", "command": command.id, "kind": "shortcut",
                 "keys": keys, "chooser": command.id in files, "requires": requires,
                 "built": built, "focus": _focus(command.focus or spec.ui_check.focus)}
                for keys in command.shortcut
            ]  # fmt: skip
    seen: dict[str, int] = {}
    for check in checks:
        count = seen[check["title"]] = seen.get(check["title"], 0) + 1
        if count > 1:
            check["title"] = f"{check['title']} ({count})"
    return {
        "tool": project.tool_dir.removeprefix("tools/"),
        "project": project.id,
        "open": list(spec.ui_check.open),
        "setup": [{"command": s.command, "args": dict(s.args)} for s in spec.ui_check.setup],
        "checks": checks,
    }


def build_for_interface(tree: Path, project: Project, work: Path, scoring: Scoring) -> str | None:
    """Builds what the interface check serves or launches: a browser tool's bundle, or a native
    tool's release binaries. Returns the failure's output, or None."""
    tool = project.tool_dir.removeprefix("tools/")
    logs = work / "build-logs"
    if project.native:
        for argv in native_build(tool):
            result = run_command(argv, tree, command_env(), 3600, logs / "native-build.log")
            if not result.ok:
                return result.output[-6000:]
        return None
    (work / "changed.txt").parent.mkdir(parents=True, exist_ok=True)
    (work / "changed.txt").write_text("")
    steps = [
        step
        for step in local_steps(tool, [], False, step_paths(work), native=False)
        if step.name in ("wasm", "build")
    ]
    try:
        run_sequence(steps, tree, command_env(), scoring.limits.step_seconds, logs, GateLog())
    except HarnessError as error:
        return error.message[-6000:]
    return None


def _files(inputs: InterfaceInputs, native: bool) -> list[str]:
    tree, tool_dir = inputs.tree, inputs.project.tool_dir
    files = [INTERFACE_NATIVE if native else INTERFACE_SPEC]
    files += sorted(
        p.relative_to(tree).as_posix() for p in (tree / tool_dir / "tests/e2e").rglob("*.spec.ts")
    )
    if not native and (tree / ACCESSIBILITY_SPEC).is_file():
        files.append(ACCESSIBILITY_SPEC)
    return files


def _security(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def interface_run(inputs: InterfaceInputs) -> InterfaceRun:
    """The interface check, the tool's browser tests and the accessibility spec on the built tree,
    in every browser or the native session. A failure is run once more before it counts."""
    native: NativeRun | None = native_run(inputs.tree, inputs.project)
    out = inputs.out
    out.mkdir(parents=True, exist_ok=True)
    plan = out / "interface-plan.json"
    plan.write_text(json.dumps(interface_plan(inputs.spec, inputs.project, inputs.met), indent=1))
    security = out / "security.jsonl"
    security.unlink(missing_ok=True)
    env = {
        "SUITE_INTERFACE_PLAN": str(plan),
        "SUITE_SECURITY_OUT": str(security),
        "SUITE_ALLOWED_PORTS": ",".join(str(port) for port in inputs.ports),
    }
    if native is not None:
        env["SUITE_HEADLESS"] = str(inputs.tree / "target/native/release/headless")
    tool = inputs.project.tool_dir.removeprefix("tools/")
    browsers = NATIVE if native is not None else ALL_BROWSERS
    first = run_suite(
        inputs.tree, inputs.tree, _files(inputs, native is not None), inputs.ports, out / "run",
        tool=tool, timeout=inputs.timeout, browsers=browsers, workers=inputs.workers,
        native=native, env=env,
    )  # fmt: skip
    if not first.ran:
        return InterfaceRun({}, {}, [], [], ran=False, log=first.log)
    again = Rerun(
        inputs.tree, inputs.tree, inputs.ports, out / "again", tool, inputs.timeout,
        inputs.workers, native, env,
    )  # fmt: skip
    confirmed: SuiteResult = confirm_failures(first, set(first.outcomes), again)
    return InterfaceRun(
        confirmed.outcomes, confirmed.errors, confirmed.axe, _security(security), True,
        confirmed.log,
    )  # fmt: skip


def check_tree(inputs: InterfaceInputs, scoring: Scoring, *, build: bool = True) -> InterfaceRun:
    """`interface_run` on `inputs.tree`, built for it first when `build` is set. A build that fails
    is recorded in the run instead."""
    if build:
        failure = build_for_interface(inputs.tree, inputs.project, inputs.out, scoring)
        if failure is not None:
            return InterfaceRun({}, {}, [], [], build_error=failure)
    return interface_run(inputs)


def _findings(run: InterfaceRun) -> set[tuple[str, str]]:
    return {(str(f["kind"]), str(f["detail"])) for entry in run.security for f in entry["findings"]}


def winner_issues(
    base: InterfaceRun, candidate: InterfaceRun, *, needs_session: bool = False
) -> list[Issue]:
    """What is wrong on the candidate and was not on the base, worst first. With `needs_session`,
    for a candidate that meets a criterion, an interface that does not use its headless session is
    an issue even when the base's did not either."""
    issues: list[Issue] = []
    if candidate.build_error and not base.build_error:
        issues.append(Issue("medium", "build", candidate.build_error[-1500:]))
    issues += [
        Issue("high", "security", f"{kind}: {detail}")
        for kind, detail in sorted(_findings(candidate) - _findings(base))
    ]
    for key, outcome in sorted(candidate.outcomes.items()):
        file, title, browser = key
        if outcome == "failed" and title in SESSION_TESTS:
            if needs_session:
                issues.append(Issue("medium", "does not work", f"{title} [{browser}]: it does not"))
            continue
        if outcome != "failed" or base.outcomes.get(key) == "failed":
            continue
        before = "stopped working" if base.outcomes.get(key) == "passed" else "does not work"
        message = candidate.errors.get(key, "").strip().splitlines()
        detail = f"{title} [{browser}] in {file}" + (f": {message[0][:300]}" if message else "")
        issues.append(Issue("medium", before, detail))
    issues += [
        Issue("low", "accessibility", f"{rule} at {target}")
        for rule, target in sorted(axe_pairs(candidate.axe) - axe_pairs(base.axe))
    ]
    return sorted(issues, key=lambda issue: SEVERITIES.index(issue.severity))


def verdict(issues: list[Issue], scoring: Scoring) -> Verdict:
    if not issues:
        return Verdict("passed")
    worst = issues[0].severity
    return Verdict("failed", issues, worst, scoring.winner_check.penalty[worst])


def absolute_failures(run: InterfaceRun, *, needs_session: bool = False) -> list[str]:
    """For the promotion test: everything that fails, with nothing to compare against."""
    if not run.ran:
        return [f"The interface check did not run:\n{run.log}"]
    issues = winner_issues(InterfaceRun({}, {}, [], []), run, needs_session=needs_session)
    return [f"{issue.severity}: {issue.kind}: {issue.detail}" for issue in issues]


def cached_run(path: Path, produce: Callable[[], InterfaceRun]) -> InterfaceRun:
    """A staging commit's run, made once and kept, as every winner on that commit compares with it."""
    if path.is_file():
        return InterfaceRun.from_dict(json.loads(path.read_text(encoding="utf-8")))
    found = produce()
    if found.ran:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(found.to_dict(), indent=1), encoding="utf-8")
    return found
