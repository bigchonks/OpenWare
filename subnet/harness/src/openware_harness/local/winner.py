"""The owner's winner check, run on a round's best submission before it merges and never on every
submission. Validation has already decided the winner with code tests; this checks what code tests
cannot see: that the interface works.

It runs, in every browser or in the native session:
- the interface check: each control in the spec that runs a command, and each shortcut, used on the
  built tool, with the command expected to run (tests/harness/interface-check.spec.ts);
- the tool's own browser tests (tools/<tool>/tests/e2e);
- for a browser tool, the accessibility spec.

The same run on the staging commit the winner builds on decides what is new. Each new problem is an
issue: high for a security finding (a request to an origin outside the platform, a blocked policy
violation, or a native tool's connection attempt or program start), medium for something that stopped working or does not work (the build, an
interface check, a browser test, a run stopped at its time limit before every test ran, or a run
that ended before any test ran), low for a new accessibility violation. A winner with an issue is
not merged, and its score loses the penalty for its worst issue's severity. Staging's own run
stopped at the limit, or without a test, is no baseline: the check then counts as one that could
not run. So does a build this machine stopped or could not start, on staging or on the winner.

A winner without an issue then runs its newly passing validation tests again with a seed of its own
(`seed_issues`), and the damaged-file tests (`damaged_issues`).
"""

import json
import os
import re
import secrets
from collections.abc import Callable, Collection
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from openware_harness.gates.build import native_build
from openware_harness.gates.playwright_report import TestKey
from openware_harness.gates.record import GateLog
from openware_harness.gates.verify import ACCESSIBILITY_SPEC
from openware_harness.local.browser import (
    INTERFACE_BROWSERS,
    NATIVE,
    NativeRun,
    OpenwareResult,
    Rerun,
    axe_pairs,
    confirm_failures,
    native_run,
    run_openware,
)
from openware_harness.local.commands import local_steps, step_paths
from openware_harness.local.run import command_env, machine_fault, run_command, run_sequence
from openware_harness.local.validation import BAD_INPUT, CodeResult
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.files import write_atomic
from openware_shared.projects import Project
from openware_shared.scoring import Scoring
from openware_shared.spec import Control, Spec

INTERFACE_SPEC = "tests/harness/interface-check.spec.ts"
INTERFACE_NATIVE = "tests/harness/interface-native.spec.ts"
SEVERITIES = ("high", "medium", "low")
BLOB_ID = re.compile(r"(blob:[^\s'\"]*?)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")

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
    timed_out: bool = False
    """The run was stopped at its time limit, so tests that had not run yet have no outcome. With
    a build error, it was the build that was stopped at its limit."""

    def to_dict(self) -> dict[str, Any]:
        return {
            "outcomes": [[*key, outcome] for key, outcome in sorted(self.outcomes.items())],
            "errors": [[*key, message] for key, message in sorted(self.errors.items())],
            "axe": self.axe,
            "security": self.security,
            "ran": self.ran,
            "log": self.log,
            "build_error": self.build_error,
            "timed_out": self.timed_out,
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
            data.get("timed_out", False),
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


@dataclass(frozen=True, slots=True)
class Changed:
    """What a winner's change can have broken in the interface."""

    features: frozenset[str]
    """The features it changes or newly completes. Their controls are used in every browser."""
    shared: bool
    """Whether it changes code outside the features' own folders, which any feature may use. All
    other controls are then used once, in Chromium."""


def changed_by(
    spec: Spec, project: Project, paths: Collection[str], newly_met: Collection[str]
) -> Changed:
    """What a change to `paths` that newly meets `newly_met` can have broken. Tests change nothing
    a person sees."""
    tool, features = f"{project.tool_dir}/", f"{project.tool_dir}/src/features/"
    source = [p for p in paths if not p.startswith(f"{tool}tests/") and ".test." not in p]
    folders = {p.removeprefix(features).split("/")[0] for p in source if p.startswith(features)}
    met = set(newly_met)
    known = {feature.directory for feature in spec.features}
    return Changed(
        frozenset(
            feature.id
            for feature in spec.features
            if feature.directory in folders
            or any(criterion.id in met for criterion in feature.criteria)
            or any(bug.id in met for bug in spec.bugs if bug.feature == feature.id)
        ),
        any(not p.startswith(features) for p in source) or not folders <= known,
    )


def interface_plan(
    spec: Spec,
    project: Project,
    met: frozenset[str] = frozenset(),
    changed: Changed | None = None,
) -> dict[str, Any]:
    """What the interface check does, from the spec: one check per control that runs a command and
    one per shortcut. Controls whose name, or whose dialog's name, holds a placeholder, such as
    <file>, are left out: fixed words cannot find them.

    A check runs once its feature is built: one of the feature's criteria or bugs is in `met`
    (`built`), or the build implements one of the feature's commands (`requires`). A control that
    plays audio is also listened to (`sounds`) once the criterion it names is in `met`. So a Save
    button in a dialog of a feature not built yet is not checked, though every tool can save. A shortcut is pressed with the focus on its command's `focus`, or
    the tool's `ui_check` focus.

    With `changed`, only what the change can have broken is checked. A check with `everywhere`
    runs in every browser and on the phone, any other in Chromium alone."""
    commands = spec.commands()
    owner = {command.id: feature.id for feature in spec.features for command in feature.commands}

    def everywhere(feature: str, command: str) -> bool:
        return changed is None or not changed.features.isdisjoint({feature, owner.get(command, "")})

    files = {
        cid
        for cid, command in commands.items()
        if any(FILE_ARG.match(arg.name) for arg in command.args)
    } | {"open"}
    checks: list[dict[str, Any]] = []
    for feature in spec.features:
        requires = [c.id for c in feature.commands]
        items = {c.id for c in feature.criteria} | {
            b.id for b in spec.bugs if b.feature == feature.id
        }
        built = bool(items & met)
        for control in feature.controls:
            if control.command is None or "<" in control.name or "<" in (control.dialog or ""):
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
                "sounds": control.sounds is not None and control.sounds in met,
                "everywhere": everywhere(feature.id, control.command),
            }
            opener = _opener(control, spec)
            if opener is not None:
                check["opener"] = _target(opener)
            checks.append(check)
        for command in feature.commands:
            checks += [
                {"title": f"{command.id}: {keys}", "command": command.id, "kind": "shortcut",
                 "keys": keys, "chooser": command.id in files, "requires": requires,
                 "built": built, "focus": _focus(command.focus or spec.ui_check.focus),
                 "everywhere": everywhere(feature.id, command.id)}
                for keys in command.shortcut
            ]  # fmt: skip
    seen: dict[str, int] = {}
    for check in checks:
        count = seen[check["title"]] = seen.get(check["title"], 0) + 1
        if count > 1:
            check["title"] = f"{check['title']} ({count})"
    if changed is not None and not changed.shared:
        checks = [check for check in checks if check["everywhere"]]
    return {
        "tool": project.tool_dir.removeprefix("tools/"),
        "project": project.id,
        "open": list(spec.ui_check.open),
        "setup": [{"command": s.command, "args": dict(s.args)} for s in spec.ui_check.setup],
        "workspace": _focus(spec.ui_check.workspace),
        "checks": checks,
    }


def _unbuilt(output: str, *, timed_out: bool = False) -> InterfaceRun:
    """The run of a tree whose build failed or ran over its time."""
    return InterfaceRun({}, {}, [], [], build_error=output[-6000:], timed_out=timed_out)


def _not_run(log: str) -> InterfaceRun:
    """The run of a tree this machine kept from being built, which is no result."""
    return InterfaceRun({}, {}, [], [], ran=False, log=log[-4000:])


def build_for_interface(
    tree: Path, project: Project, work: Path, scoring: Scoring
) -> InterfaceRun | None:
    """Builds what the interface check serves or launches: a browser tool's bundle, or a native
    tool's release binaries. Returns None once it is built, else the run that stands for the tree.

    A build the compiler or bundler refused, or that ran over its time, gives a run with that
    build error. A build this machine could not start, killed or left without disk says nothing
    about the tree, so it gives a run that did not run.
    """
    tool = project.tool_dir.removeprefix("tools/")
    logs = work / "build-logs"
    if project.native:
        for argv in native_build(tool):
            result = run_command(argv, tree, command_env(), 3600, logs / "native-build.log")
            if result.ok:
                continue
            fault = machine_fault(result)
            if fault is not None:
                return _not_run(f"The build {fault} on this machine:\n{result.output[-3500:]}")
            return _unbuilt(result.output, timed_out=result.timed_out)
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
        if not error.code.is_miner_fault:
            return _not_run(error.message)
        return _unbuilt(error.message, timed_out=error.code == ErrorCode.MINER_TIMEOUT)
    return None


def _files(inputs: InterfaceInputs, native: bool) -> list[str]:
    # Only the owner's specs: a test a miner wrote for its own tool decides nothing.
    tree = inputs.tree
    files = [INTERFACE_NATIVE if native else INTERFACE_SPEC]
    if not native and (tree / ACCESSIBILITY_SPEC).is_file():
        files.append(ACCESSIBILITY_SPEC)
    return files


SECURITY_BYTES = 4 * 1024 * 1024
"""How much of a run's security record is read."""


def _unreadable(detail: str) -> dict[str, Any]:
    return {"test": "security record", "findings": [{"kind": "record", "detail": detail}]}


def _security_entry(line: str) -> dict[str, Any]:
    """One line of the record: the test or the traced program, and its findings, each a kind and a
    detail. Any other line is a finding of its own."""
    try:
        entry = json.loads(line)
    except ValueError:
        entry = None
    findings = entry.get("findings") if isinstance(entry, dict) else None
    if not isinstance(findings, list) or not all(
        isinstance(f, dict) and isinstance(f.get("kind"), str) and isinstance(f.get("detail"), str)
        for f in findings
    ):
        return _unreadable(f"a line that is no finding: {line[:200]}")
    return {"test": str(entry.get("test", "")), "findings": findings}


def _security(path: Path) -> list[dict[str, Any]]:
    """What a run recorded in its security record: a browser tool's requests to other origins and
    its policy violations, and a native tool's connections and program starts (native-session.sh).
    A native tool runs as the session's user and can write the record too, so a line that is not a
    well-formed entry is a finding, and so is a record too long to read whole."""
    if not path.is_file():
        return []
    with path.open("rb") as record:
        data = record.read(SECURITY_BYTES + 1)
    text = data[:SECURITY_BYTES].decode("utf-8", errors="replace")
    entries = [_security_entry(line) for line in text.splitlines() if line.strip()]
    if len(data) > SECURITY_BYTES:
        megabytes = SECURITY_BYTES // (1024 * 1024)
        entries.append(
            _unreadable(f"the record is longer than {megabytes} MB; the rest is not read")
        )
    return entries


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
        "OPENWARE_INTERFACE_PLAN": str(plan),
        "OPENWARE_SECURITY_OUT": str(security),
        "OPENWARE_ALLOWED_PORTS": ",".join(str(port) for port in inputs.ports),
    }
    if native is not None:
        env["OPENWARE_HEADLESS"] = str(inputs.tree / "target/native/release/headless")
    tool = inputs.project.tool_dir.removeprefix("tools/")
    browsers = NATIVE if native is not None else INTERFACE_BROWSERS
    first = run_openware(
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
    confirmed: OpenwareResult = confirm_failures(first, set(first.outcomes), again)
    return InterfaceRun(
        confirmed.outcomes, confirmed.errors, confirmed.axe, _security(security), True,
        confirmed.log, timed_out=confirmed.timed_out,
    )  # fmt: skip


def check_tree(inputs: InterfaceInputs, scoring: Scoring, *, build: bool = True) -> InterfaceRun:
    """`interface_run` on `inputs.tree`, built for it first when `build` is set. A tree that is
    not built has the run `build_for_interface` gives for it instead."""
    if build:
        unbuilt = build_for_interface(inputs.tree, inputs.project, inputs.out, scoring)
        if unbuilt is not None:
            return unbuilt
    return interface_run(inputs)


def _findings(run: InterfaceRun) -> set[tuple[str, str]]:
    """The distinct findings. A blob's address has a new id in every run, so the id is left out."""
    return {
        (str(f["kind"]), BLOB_ID.sub(r"\1<id>", str(f["detail"])))
        for entry in run.security
        for f in entry["findings"]
    }


def winner_issues(
    base: InterfaceRun,
    candidate: InterfaceRun,
    *,
    needs_session: bool = False,
    limit: int | None = None,
) -> list[Issue]:
    """What is wrong on the candidate and was not on the base, worst first. With `needs_session`,
    for a candidate that meets a criterion, an interface that does not use its headless session is
    an issue even when the base's did not either. A candidate run stopped at its time limit, of
    `limit` seconds, is an issue beside the failures it did record: the tests it never reached
    have no outcome to compare. So is a run that ended before any test ran: every real run has
    the session test, so nothing of the candidate was tested. Each security finding the base's run
    does not have is a high issue: a browser tool's request to another origin or policy violation,
    a native tool's connection or program start, or a security record that cannot be read."""
    issues: list[Issue] = []
    if candidate.build_error:
        if not base.build_error:
            issues.append(Issue("medium", "build", candidate.build_error[-1500:]))
    elif candidate.timed_out:
        over = f"over {limit} seconds" if limit else "over its time limit"
        detail = f"the interface check and the tool's tests ran {over}, so not every test ran"
        issues.append(Issue("medium", "does not work", detail))
    elif candidate.ran and not candidate.outcomes:
        detail = (
            "the interface check and the tool's tests ended before any test ran, as they do "
            "when a test file cannot be loaded"
        )
        if candidate.log.strip():
            detail = f"{detail}:\n{candidate.log.strip()[-1500:]}"
        issues.append(Issue("medium", "does not work", detail))
    issues += [
        Issue("high", "security", f"{kind}: {detail}")
        for kind, detail in sorted(_findings(candidate) - _findings(base))
    ]
    for key, outcome in sorted(candidate.outcomes.items()):
        file, title, browser = key
        if outcome == "failed" and title in SESSION_TESTS:
            if needs_session:
                # The test's message is what the session has to do: register, or be ready in time.
                unmet = candidate.errors.get(key, "").strip().splitlines()
                detail = f"{title} [{browser}]: it does not"
                if unmet:
                    detail += f". Expected: {unmet[0].removeprefix('Error: ')[:300]}"
                issues.append(Issue("medium", "does not work", detail))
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


def absolute_failures(
    run: InterfaceRun, *, needs_session: bool = False, limit: int | None = None
) -> list[str]:
    """For the sim's full test: everything that fails, with nothing to compare against. A run
    stopped at its time limit, of `limit` seconds, fails too, and so does one without a test."""
    if not run.ran:
        return [f"The interface check did not run:\n{run.log}"]
    issues = winner_issues(
        InterfaceRun({}, {}, [], []), run, needs_session=needs_session, limit=limit
    )
    return [f"{issue.severity}: {issue.kind}: {issue.detail}" for issue in issues]


def kept_run(cache: Path, commit: str, project: str) -> Path:
    """Where a staging commit's run of a project is kept."""
    return cache / "bases" / commit / "interface" / f"{project}.json"


def is_baseline(run: InterfaceRun) -> bool:
    """Whether a run can be kept as a commit's: it ran to its end, and it recorded its tests or
    the build that failed. A real run always has the session test, so one with neither was
    stopped before its report was written."""
    return run.ran and not run.timed_out and bool(run.outcomes or run.build_error)


def save_run(path: Path, run: InterfaceRun) -> None:
    """Keeps `run` at `path`, written whole and then moved into place."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}")
    temporary.write_text(json.dumps(run.to_dict(), indent=1), encoding="utf-8")
    temporary.replace(path)


def load_run(path: Path) -> InterfaceRun | None:
    """The run kept at `path`. None when there is none, it cannot be read, or it is not a
    baseline: runs kept before a stopped run was told apart from a clean one are made again."""
    try:
        found = InterfaceRun.from_dict(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return found if is_baseline(found) else None


def _known_file(cache: Path, project: str) -> Path:
    return cache / "known-failures" / f"{project}.json"


def known_failures(cache: Path, project: str) -> frozenset[TestKey]:
    """The interface tests that main was last seen to fail. They say nothing about a winner, and a
    failure takes far longer than a success, so its check leaves them out."""
    try:
        rows = json.loads(_known_file(cache, project).read_text(encoding="utf-8"))
        return frozenset((str(file), str(title), str(browser)) for file, title, browser in rows)
    except (OSError, ValueError, TypeError):
        return frozenset()


def keep_known_failures(cache: Path, project: str, failed: Collection[TestKey]) -> None:
    """The daily whole check replaces the list, so a test that works again is back within a day."""
    path = _known_file(cache, project)
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = sorted(key for key in failed if key[1] not in SESSION_TESTS)
    write_atomic(path, json.dumps(rows))


def cached_run(path: Path, produce: Callable[[], InterfaceRun]) -> InterfaceRun:
    """A staging commit's run, made once and kept, as every winner on that commit compares with
    it. A run that did not run, or was stopped at its time limit, is returned and not kept."""
    kept = load_run(path)
    if kept is not None:
        return kept
    found = produce()
    if is_baseline(found):
        save_run(path, found)
    return found


UNPREDICTABLE = "unpredictable values"
"""The kind of the issue of a validation test that passes with the tests' public seed and fails
with the seed the winner check draws (tests/harness/seed.ts)."""


def fresh_seed() -> str:
    """A seed for the winner check's rerun, drawn as the check runs, so that no tool can know it."""
    return secrets.token_hex(8)


def newly_passing_tests(base: dict[TestKey, str], candidate: dict[TestKey, str]) -> list[TestKey]:
    """The validation tests that pass on the candidate and do not on the base, as the rerun takes
    them. The bad-input tests are left out: their inputs come from the spec, not from a seed."""
    return sorted(
        key
        for key, outcome in candidate.items()
        if outcome == "passed" and base.get(key) != "passed" and not key[1].endswith(BAD_INPUT)
    )


def _seed_detail(key: TestKey, seed: str, error: str) -> str:
    file, title, _ = key
    lines = error.strip().splitlines()
    detail = f"{title} in {file} passes with the public seed and fails with seed {seed}"
    return detail + (f": {lines[0][:300]}" if lines else "")


def seed_issues(
    tests: list[TestKey], seed: str, run: Callable[[list[str]], CodeResult], limit: int
) -> list[Issue]:
    """The winner check's rerun of `tests`, the validation tests the winner newly passes, with
    `seed`, drawn at check time: `run` runs the test files it is given with that seed. A test that
    passed with the public seed and fails with this one, and again when its file runs once more,
    is a medium issue, as the tool returned results prepared for the public inputs. So is a rerun
    stopped at its time limit of `limit` seconds. A rerun that left no result raises HarnessError:
    the check could not run."""
    if not tests:
        return []
    found = run(sorted({key[0] for key in tests}))
    if found.timed_out:
        detail = f"the rerun of the newly passing validation tests with seed {seed} ran over {limit} seconds"
        return [Issue("medium", UNPREDICTABLE, detail)]
    if not found.ran:
        raise HarnessError(
            ErrorCode.VALIDATOR_INTERNAL,
            f"The newly passing validation tests did not run again with seed {seed}:\n{found.log}",
        )
    held = ("passed", "skipped")
    failing = [key for key in tests if found.outcomes.get(key) not in held]
    if failing:
        again = run(sorted({key[0] for key in failing}))
        failing = [key for key in failing if again.outcomes.get(key) not in held]
    return [
        Issue("medium", UNPREDICTABLE, _seed_detail(key, seed, found.errors.get(key, "")))
        for key in failing
    ]


DAMAGED = "damaged files"
"""The kind of the issue of a damaged-file test (tests/harness/damaged.ts) that the winner fails and
staging passes."""


def kept_damaged(cache: Path, commit: str, project: str) -> Path:
    """Where the damaged-file tests of a project that a staging commit does not pass are kept."""
    return cache / "bases" / commit / "damaged" / f"{project}.json"


def _damaged_run(run: Callable[[], CodeResult], where: str) -> CodeResult:
    """One run of the damaged-file tests. One that left no result raises HarnessError: the tool runs
    in processes of its own, where nothing it does ends the run, so it was this machine."""
    found = run()
    if not found.ran or not found.outcomes:
        raise HarnessError(
            ErrorCode.VALIDATOR_INTERNAL,
            f"The damaged-file tests did not run on {where}:\n{found.log}",
        )
    return found


def _failing(found: CodeResult) -> set[TestKey]:
    return {key for key, outcome in found.outcomes.items() if outcome == "failed"}


def damaged_on_base(path: Path, run: Callable[[], CodeResult]) -> set[TestKey]:
    """The damaged-file tests a staging commit does not pass itself, kept at `path` once they have
    run. One it answers only slowly is among them: a winner as slow may run over the time limit."""
    try:
        return {(f, t, k) for f, t, k in json.loads(path.read_text(encoding="utf-8"))}
    except (OSError, ValueError, TypeError):
        pass
    found = _damaged_run(run, "staging")
    unpassed = {key for key, outcome in found.outcomes.items() if outcome != "passed"}
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}")
    temporary.write_text(json.dumps(sorted(unpassed)), encoding="utf-8")
    temporary.replace(path)
    return unpassed


def _twice(
    first: CodeResult, excused: set[TestKey], run: Callable[[], CodeResult], where: str
) -> list[str]:
    """What fails in `first`, is not in `excused` and fails again when the tests run once more, each
    with the start of its message, which names the file and the damage."""
    failing = _failing(first) - excused
    if failing:
        failing &= _failing(_damaged_run(run, where))
    details = []
    for key in sorted(failing):
        lines = first.errors.get(key, "").strip().splitlines()
        details.append(key[1] + (f": {lines[0].removeprefix('Error: ')[:400]}" if lines else ""))
    return details


def damaged_issues(
    run: Callable[[], CodeResult], on_base: Callable[[], set[TestKey]]
) -> list[Issue]:
    """The winner check's damaged-file tests, which `run` runs on the winner with the public seed.
    One that fails, that staging passes (`on_base` gives those it does not, asked only then), and
    that fails again when the tests run once more, is a medium issue: a broken file now stops the
    tool. A run that left no result raises HarnessError: the check could not run."""
    first = _damaged_run(run, "the winner")
    excused = on_base() if _failing(first) else set()
    return [
        Issue("medium", DAMAGED, detail) for detail in _twice(first, excused, run, "the winner")
    ]


def damaged_failures(run: Callable[[], CodeResult]) -> list[str]:
    """For the sim's full test: every damaged-file test that fails twice, with nothing to compare
    against."""
    return _twice(_damaged_run(run, "staging"), set(), run, "staging")
