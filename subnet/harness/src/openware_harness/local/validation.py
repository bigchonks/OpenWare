"""The validator's code tests: one Vitest test per spec criterion and bug, titled with its id, run in
Node against the tool's headless session. No browser runs and nothing is clicked."""

import json
import re
import sys
from collections.abc import Callable, Collection, Iterable
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from openware_harness.gates.playwright_report import TestKey
from openware_harness.local.run import command_env, machine_fault, run_command
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.spec import load_spec
from openware_shared.text import clean

CODE = "code"
"""The project name in a code test's key, where a browser test has its browser."""
VITEST = (
    "node",
    "node_modules/vitest/vitest.mjs",
    "run",
    "-c",
    "tests/harness/vitest.validation.config.ts",
)
SEED = "OPENWARE_SEED"
"""The variable that gives the validation tests the seed of their inputs (tests/harness/seed.ts).
Validation never sets it, so the tests take their public default and a miner runs exactly what a
validator runs; only the winner check's rerun gives a seed of its own."""
TITLE = re.compile(r"""\btest\(\s*["'`]([^"'`]+)["'`]""")
STATUSES = {"passed": "passed", "failed": "failed", "skipped": "skipped", "pending": "skipped"}


@dataclass(frozen=True, slots=True)
class CodeResult:
    outcomes: dict[TestKey, str]
    errors: dict[TestKey, str]
    ran: bool = True
    timed_out: bool = False
    log: str = ""
    broken_files: tuple[str, ...] = ()
    """Test files that could not run at all, such as one importing a module that fails to load."""
    fault: str | None = None
    """For a run that left no report: how this machine kept it from running (`machine_fault`),
    which says nothing about the tool."""
    speeds: dict[TestKey, dict[str, tuple[int, float, float]]] = field(default_factory=dict)
    """The processor time of each command in each test that passed (openware_harness.speed)."""


def label(key: TestKey) -> str:
    return f"{key[0]} > {key[1]}"


def confirm_kept(
    base: dict[TestKey, str], result: CodeResult, rerun: Callable[[list[str]], CodeResult]
) -> tuple[CodeResult, frozenset[TestKey], list[TestKey]]:
    """Holds a candidate's run to the tests that pass on the base: each must still pass. One that
    fails runs once more, through `rerun` with its files, and fails the change only if it fails
    again. A test the owner's code skips, as a bad-input test does when the tool answered but
    slowly, fails nothing. Gives the result with the tests that passed the second time counted
    as passed, those tests, and the tests that still fail."""
    kept = {key for key, outcome in base.items() if outcome == "passed"}
    failing = sorted(k for k in kept if result.outcomes.get(k) not in ("passed", "skipped"))
    flaky: frozenset[TestKey] = frozenset()
    if failing:
        again = rerun(sorted({k[0] for k in failing}))
        flaky = frozenset(k for k in failing if again.outcomes.get(k) == "passed")
        if flaky:
            outcomes = {**result.outcomes, **dict.fromkeys(flaky, "passed")}
            result = replace(result, outcomes=outcomes)
        failing = [k for k in failing if k not in flaky]
    return result, flaky, failing


def kept_failure(failing: list[TestKey], result: CodeResult) -> HarnessError:
    """Why a change fails when validation tests that pass on the base no longer do."""
    errors = [f"{label(k)}:\n{result.errors[k]}" for k in failing if k in result.errors][:5]
    return HarnessError(
        ErrorCode.MINER_TESTS,
        "These validation tests pass on the base and must still pass:\n"
        + "\n".join(label(k) for k in failing[:20])
        + ("\n\n" + "\n\n".join(errors) if errors else ""),
    )


def test_rows(
    base: dict[TestKey, str],
    result: CodeResult | None,
    flaky: Collection[TestKey],
    known: Collection[str],
) -> list[dict[str, Any]]:
    """One row per validation test for a report: its outcome on the base and on the candidate,
    the spec id it stands for when its title is one of `known`, and why it failed."""
    if result is None:
        return []
    rows = []
    for key in sorted(set(base) | set(result.outcomes)):
        file, title, kind = key
        row: dict[str, Any] = {
            "file": file,
            "title": title,
            "project": kind,
            "spec_id": title if title in known else None,
            "base": base.get(key, "missing"),
            "candidate": result.outcomes.get(key, "missing"),
        }
        if key in result.errors:
            row["error"] = result.errors[key]
        if key in flaky:
            row["flaky"] = True
        rows.append(row)
    return rows


def validation_files(tree: Path, project: Project) -> list[str]:
    """The project's validation test files, as repository paths."""
    return sorted(
        path.relative_to(tree).as_posix()
        for folder in project.validation
        for path in (tree / folder).glob("*.test.ts")
    )


def test_files(tree: Path, project: Project) -> dict[str, str]:
    """The file of each validation test, by title, read from the source without running anything."""
    found: dict[str, str] = {}
    for file in validation_files(tree, project):
        for title in TITLE.findall((tree / file).read_text(encoding="utf-8")):
            found.setdefault(title, file)
    return found


def damaged_file_tests(tree: Path, project: Project) -> list[str]:
    """The project's damaged-file tests (tests/harness/damaged.ts), in one file; none for a project
    without them. `run_validation` runs them as it runs validation tests, but they are none: they
    decide nothing in validation, only in the winner check."""
    file = f"tests/damaged/{project.id}.test.ts"
    return [file] if (tree / file).is_file() else []


def is_validation(file: str, project: Project) -> bool:
    return any(file.startswith(f"{folder}/") for folder in project.validation)


def headless_binary(tree: Path, project: Project) -> Path | None:
    """A native tool's headless binary in `tree`, built by the check's headless step."""
    name = "headless.exe" if sys.platform == "win32" else "headless"
    return tree / "target/native/debug" / name if project.native else None


def _relative(tree: Path, name: str) -> str:
    try:
        return Path(name).resolve().relative_to(tree.resolve()).as_posix()
    except ValueError:
        return name


def test_key(tree: Path, name: str, title: str) -> TestKey:
    return _relative(tree, name), title, CODE


def parse_report(tree: Path, text: str) -> tuple[dict[TestKey, str], dict[TestKey, str], list[str]]:
    """Outcomes and failure messages per (file, title, "code"), and the files that did not load."""
    report: dict[str, Any] = json.loads(text)
    outcomes: dict[TestKey, str] = {}
    errors: dict[TestKey, str] = {}
    broken: list[str] = []
    for result in report.get("testResults", []):
        file = _relative(tree, str(result.get("name", "")))
        tests = result.get("assertionResults") or []
        if not tests and result.get("status") == "failed":
            broken.append(file)
        for test in tests:
            key = (file, str(test.get("title", "")), CODE)
            outcomes[key] = STATUSES.get(str(test.get("status")), "failed")
            messages = test.get("failureMessages") or []
            if messages:
                errors[key] = clean("\n".join(str(m) for m in messages))[-3000:]
    return outcomes, errors, broken


def run_validation(
    tree: Path,
    project: Project,
    files: list[str],
    out: Path,
    *,
    timeout: int,
    workers: int = 2,
    seed: str | None = None,
) -> CodeResult:
    """Runs `files`, validation tests of `project` or its damaged-file tests, against the tool built
    in `tree`, with the tests' public seed, or with `seed` for the winner check's rerun and the full
    test's damaged files."""
    if not files:
        return CodeResult({}, {}, ran=False)
    out.mkdir(parents=True, exist_ok=True)
    report = out / "validation.json"
    report.unlink(missing_ok=True)
    binary = headless_binary(tree, project)
    settings = out / "settings.json"
    settings.write_text(json.dumps(load_spec(tree, project.id).settings()), encoding="utf-8")
    env = {
        "OPENWARE_FILES": ",".join(files),
        "OPENWARE_REPORT": str(report),
        "OPENWARE_SETTINGS": str(settings),
        "OPENWARE_PROJECT": project.id,
        "OPENWARE_TOOL": project.tool_dir.removeprefix("tools/"),
        "OPENWARE_WORKERS": str(workers),
        # Where a damaged-file test keeps the file that failed it.
        "OPENWARE_DAMAGED_FILES": str(out / "damaged-files"),
    }
    if binary is not None:
        env["OPENWARE_HEADLESS"] = str(binary)
    environment = command_env(env)
    environment.pop(SEED, None)
    if seed is not None:
        environment[SEED] = seed
    step = run_command(VITEST, tree, environment, timeout, out / "validation.log")
    if not report.is_file():
        return CodeResult(
            {}, {}, ran=False, timed_out=step.timed_out, log=step.output[-4000:],
            fault=machine_fault(step),
        )  # fmt: skip
    outcomes, errors, broken = parse_report(tree, report.read_text(encoding="utf-8"))
    return CodeResult(
        outcomes, errors, True, step.timed_out, step.output[-4000:], tuple(sorted(broken))
    )


def list_titles(tree: Path, project: Project, out: Path) -> list[tuple[str, str]]:
    """(file, title) of every validation test of the project, collected without running them."""
    files = validation_files(tree, project)
    if not files:
        return []
    out.mkdir(parents=True, exist_ok=True)
    report = out / "list.json"
    report.unlink(missing_ok=True)
    env = command_env(
        {
            "OPENWARE_FILES": ",".join(files),
            "OPENWARE_PROJECT": project.id,
            "OPENWARE_TOOL": project.tool_dir.removeprefix("tools/"),
        }
    )
    # The files are loaded, not read as text: the bad-input tests are declared from the spec.
    argv = (
        "node", "node_modules/vitest/vitest.mjs", "list", "-c", VITEST[4], "--staticParse=false",
        f"--json={report}",
    )  # fmt: skip
    step = run_command(argv, tree, env, 300, out / "list.log")
    if not report.is_file():
        raise HarnessError(
            ErrorCode.VALIDATOR_CONFIG,
            f"Vitest could not list the validation tests:\n{step.output[-3000:]}",
        )
    found = json.loads(report.read_text(encoding="utf-8"))
    return sorted({(_relative(tree, str(item["file"])), str(item["name"])) for item in found})


BAD_INPUT = " takes bad input"
"""What follows a command's id in the title of its bad-input test (tests/harness/hostile.ts)."""


def coverage_problems(
    ids: list[str], titles: list[tuple[str, str]], commands: Iterable[str] = ()
) -> list[str]:
    """Every spec criterion and bug has exactly one validation test titled with its id, every
    command of `commands` has its bad-input test, and no validation test has another title."""
    problems = []
    counts: dict[str, list[str]] = {}
    for file, title in titles:
        counts.setdefault(title, []).append(file)
    for item in ids:
        found = counts.get(item, [])
        if not found:
            problems.append(f"{item} has no validation test")
        elif len(found) > 1:
            problems.append(f"{item} has {len(found)} validation tests: {', '.join(sorted(found))}")
    bad_input = {f"{command}{BAD_INPUT}" for command in commands}
    problems += [f"{title} has no test" for title in sorted(bad_input - set(counts))]
    known = set(ids) | bad_input
    problems += [
        f"{title} ({files[0]}) is not a criterion or bug id"
        for title, files in sorted(counts.items())
        if title not in known
    ]
    return problems
