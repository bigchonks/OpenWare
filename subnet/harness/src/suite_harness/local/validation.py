"""The validator's code tests: one Vitest test per spec criterion and bug, titled with its id, run in
Node against the tool's headless session. No browser runs and nothing is clicked."""

import json
import re
import sys
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_harness.gates.playwright_report import TestKey
from suite_harness.local.run import command_env, machine_fault, run_command
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project
from suite_shared.spec import load_spec

CODE = "code"
"""The project name in a code test's key, where a browser test has its browser."""
VITEST = (
    "node",
    "node_modules/vitest/vitest.mjs",
    "run",
    "-c",
    "tests/harness/vitest.validation.config.ts",
)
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
                errors[key] = "\n".join(str(m) for m in messages)[-3000:]
    return outcomes, errors, broken


def run_validation(
    tree: Path,
    project: Project,
    files: list[str],
    out: Path,
    *,
    timeout: int,
    workers: int = 2,
) -> CodeResult:
    """Runs `files`, validation tests of `project`, against the tool built in `tree`."""
    if not files:
        return CodeResult({}, {}, ran=False)
    out.mkdir(parents=True, exist_ok=True)
    report = out / "validation.json"
    report.unlink(missing_ok=True)
    binary = headless_binary(tree, project)
    settings = out / "settings.json"
    settings.write_text(json.dumps(load_spec(tree, project.id).settings()), encoding="utf-8")
    env = {
        "SUITE_FILES": ",".join(files),
        "SUITE_REPORT": str(report),
        "SUITE_SETTINGS": str(settings),
        "SUITE_PROJECT": project.id,
        "SUITE_TOOL": project.tool_dir.removeprefix("tools/"),
        "SUITE_WORKERS": str(workers),
    }
    if binary is not None:
        env["SUITE_HEADLESS"] = str(binary)
    step = run_command(VITEST, tree, command_env(env), timeout, out / "validation.log")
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
            "SUITE_FILES": ",".join(files),
            "SUITE_PROJECT": project.id,
            "SUITE_TOOL": project.tool_dir.removeprefix("tools/"),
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
