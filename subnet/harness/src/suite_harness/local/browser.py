import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from suite_harness.gates.playwright_report import TestKey, test_errors, test_outcomes
from suite_harness.gates.verify import ACCESSIBILITY_SPEC
from suite_harness.local.commands import PLAYWRIGHT
from suite_harness.local.run import command_env, run_command
from suite_harness.local.serve import served
from suite_shared.errors import ErrorCode, HarnessError

ACCEPTANCE_ROOTS = ("tests/acceptance", "product/acceptance")
CHROMIUM = ("chromium",)
OTHER_BROWSERS = ("firefox", "webkit")
ALL_BROWSERS = (*CHROMIUM, *OTHER_BROWSERS)


@dataclass(frozen=True, slots=True)
class SuiteResult:
    outcomes: dict[TestKey, str]
    axe: list[dict[str, Any]]
    errors: dict[TestKey, str]
    timed_out: bool = False
    ran: bool = True
    log: str = ""
    files: list[str] = field(default_factory=list)
    flaky: frozenset[TestKey] = frozenset()
    """Tests that failed once and passed when run again."""


def acceptance_dir(tree: Path, project: str) -> str:
    """The project's acceptance tests: tests/acceptance/<project>, or product/acceptance/<project>."""
    for root in ACCEPTANCE_ROOTS:
        if (tree / root / project).is_dir():
            return f"{root}/{project}"
    return f"{ACCEPTANCE_ROOTS[0]}/{project}"


def is_acceptance(file: str, project: str) -> bool:
    return any(file.startswith(f"{root}/{project}/") for root in ACCEPTANCE_ROOTS)


def _specs_under(tree: Path, directory: str) -> list[str]:
    return sorted(
        str(p.relative_to(tree).as_posix()) for p in (tree / directory).rglob("*.spec.ts")
    )


def suite_files(tree: Path, project: str, tool_dir: str) -> list[str]:
    """Acceptance tests, the tool's browser tests and the accessibility spec, as repository paths."""
    files = _specs_under(tree, acceptance_dir(tree, project))
    files += _specs_under(tree, f"{tool_dir}/tests/e2e")
    if (tree / ACCESSIBILITY_SPEC).is_file():
        files.append(ACCESSIBILITY_SPEC)
    return files


def axe_pairs(axe: list[dict[str, Any]]) -> set[tuple[str, str]]:
    """Distinct (rule id, target) pairs of the recorded serious and critical violations."""
    return {
        (violation["id"], target)
        for entry in axe
        for violation in entry.get("violations", [])
        for target in violation.get("targets", [])
    }


def _suite_env(
    files: list[str],
    out: Path,
    tool: str,
    ports: tuple[int, int],
    browsers: tuple[str, ...],
    workers: int,
) -> dict[str, str]:
    return command_env(
        {
            "SUITE_FILES": ",".join(files),
            "SUITE_REPORT": str(out / "playwright.json"),
            "SUITE_AXE_OUT": str(out / "axe.jsonl"),
            "SUITE_TOOL": tool,
            "SUITE_ORIGINS": json.dumps([f"http://app.localhost:{ports[0]}"]),
            "SUITE_WORKERS": str(workers),
            "SUITE_BROWSERS": ",".join(browsers),
        }
    )


def title_filter(titles: Collection[str]) -> tuple[str, ...]:
    """Playwright arguments that run only the tests titled exactly with one of `titles`. Playwright
    matches against "<browser> <file> <title>", so the title ends the text."""
    pattern = "|".join(re.escape(title) for title in sorted(titles))
    return ("--grep", f"(?:^|\\s)(?:{pattern})$")


def run_suite(
    serve_tree: Path,
    test_tree: Path,
    files: list[str],
    ports: tuple[int, int],
    out: Path,
    *,
    tool: str,
    timeout: int,
    browsers: tuple[str, ...] = CHROMIUM,
    workers: int = 1,
    titles: Collection[str] | None = None,
) -> SuiteResult:
    """Serves `serve_tree` and runs the Playwright files of `test_tree` against it, or only the
    tests titled with one of `titles`.

    The trees differ only when a miner's new tests run against the base build.
    """
    if not files or (titles is not None and not titles):
        return SuiteResult({}, [], {}, ran=False)
    out.mkdir(parents=True, exist_ok=True)
    report, axe = out / "playwright.json", out / "axe.jsonl"
    for path in (report, axe):
        path.unlink(missing_ok=True)
    env = _suite_env(files, out, tool, ports, browsers, workers)
    argv = PLAYWRIGHT if titles is None else (*PLAYWRIGHT, *title_filter(titles))
    with served(serve_tree, ports, out / "platform.log"):
        step = run_command(argv, test_tree, env, timeout, out / "playwright.log")
    text = report.read_text(encoding="utf-8", errors="replace") if report.is_file() else None
    lines = axe.read_text(encoding="utf-8", errors="replace").splitlines() if axe.is_file() else []
    if text is None and not step.timed_out:
        return SuiteResult({}, [], {}, ran=False, log=step.output[-4000:], files=files)
    return SuiteResult(
        test_outcomes(text),
        [json.loads(line) for line in lines if line.strip()],
        test_errors(text),
        step.timed_out,
        True,
        step.output[-4000:],
        files,
    )


@dataclass(frozen=True, slots=True)
class Rerun:
    """Where and how `confirm_failures` runs tests again."""

    serve_tree: Path
    test_tree: Path
    ports: tuple[int, int]
    out: Path
    tool: str
    timeout: int
    workers: int = 1


def confirm_failures(first: SuiteResult, keys: Collection[TestKey], again: Rerun) -> SuiteResult:
    """Runs the tests among `keys` that failed once more, in the browsers they failed in. A test
    counts as failed only when it fails again, so one flaky run decides nothing."""
    failed = sorted(key for key in keys if first.outcomes.get(key) == "failed")
    if not failed or first.timed_out:
        return first
    second = run_suite(
        again.serve_tree, again.test_tree, sorted({key[0] for key in failed}), again.ports,
        again.out, tool=again.tool, timeout=again.timeout,
        browsers=tuple(b for b in ALL_BROWSERS if any(key[2] == b for key in failed)),
        workers=again.workers, titles={key[1] for key in failed},
    )  # fmt: skip
    passed = frozenset(key for key in failed if second.outcomes.get(key) == "passed")
    if not passed:
        return first
    return replace(
        first,
        outcomes=first.outcomes | dict.fromkeys(passed, "passed"),
        axe=first.axe + second.axe,
        errors={key: message for key, message in first.errors.items() if key not in passed},
        flaky=first.flaky | passed,
    )


def merged(first: SuiteResult, other: SuiteResult) -> SuiteResult:
    """`first` with the outcomes of a run in other browsers. Accessibility entries come from
    `first` only, the Chromium run the base's entries are compared with."""
    return replace(
        first,
        outcomes=first.outcomes | other.outcomes,
        errors=first.errors | other.errors,
        timed_out=first.timed_out or other.timed_out,
        flaky=first.flaky | other.flaky,
        files=sorted({*first.files, *other.files}),
    )


def list_titles(tree: Path, files: list[str], out: Path) -> list[tuple[str, str]]:
    """(file, title) of every test in `files`, collected without a browser or a server."""
    out.mkdir(parents=True, exist_ok=True)
    report = out / "list.json"
    report.unlink(missing_ok=True)
    env = command_env({"SUITE_FILES": ",".join(files), "SUITE_REPORT": str(report)})
    step = run_command((*PLAYWRIGHT, "--list"), tree, env, 300, out / "list.log")
    if not report.is_file():
        raise HarnessError(
            ErrorCode.VALIDATOR_CONFIG,
            f"Playwright could not list the tests:\n{step.output[-3000:]}",
        )
    return sorted(
        {(file, title) for file, title, _ in test_outcomes(report.read_text(encoding="utf-8"))}
    )


def coverage_problems(ids: list[str], titles: list[tuple[str, str]]) -> list[str]:
    """Every spec criterion and bug has exactly one acceptance test titled with its id, and every
    acceptance test title is a spec id."""
    problems = []
    counts: dict[str, list[str]] = {}
    for file, title in titles:
        counts.setdefault(title, []).append(file)
    for item in ids:
        found = counts.get(item, [])
        if not found:
            problems.append(f"{item} has no acceptance test")
        elif len(found) > 1:
            problems.append(f"{item} has {len(found)} acceptance tests: {', '.join(sorted(found))}")
    known = set(ids)
    problems += [
        f"{title} ({files[0]}) is not a criterion or bug id"
        for title, files in sorted(counts.items())
        if title not in known
    ]
    return problems
