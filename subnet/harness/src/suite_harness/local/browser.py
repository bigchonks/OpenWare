import json
import re
import tomllib
from collections.abc import Collection
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from suite_harness.gates.playwright_report import TestKey, test_errors, test_outcomes
from suite_harness.gates.verify import ACCESSIBILITY_SPEC
from suite_harness.local.commands import PLAYWRIGHT
from suite_harness.local.run import command_env, run_command
from suite_harness.local.serve import served
from suite_harness.sandbox.docker import StepResult
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.projects import Project

ACCEPTANCE_ROOTS = ("tests/acceptance", "product/acceptance")
CHROMIUM = ("chromium",)
OTHER_BROWSERS = ("firefox", "webkit")
ALL_BROWSERS = (*CHROMIUM, *OTHER_BROWSERS)
# Native tools' tests run in one Playwright project without a browser, against the built binary.
NATIVE = ("native",)
FIRST_RUN = (*CHROMIUM, *NATIVE)
NATIVE_SESSION = ("bash", "tests/harness/native-session.sh")


@dataclass(frozen=True, slots=True)
class NativeRun:
    """How a native tool's tests run: the binary they launch, and the file Test Input plays."""

    binary: Path
    test_input: Path | None


def native_run(tree: Path, project: Project) -> NativeRun | None:
    """The NativeRun for a native project built in `tree`; None for a browser project."""
    if not project.native:
        return None
    manifest = tomllib.loads((tree / project.tool_dir / "Cargo.toml").read_text(encoding="utf-8"))
    test_input = tree / "product/fixtures" / project.id / "test-input.wav"
    return NativeRun(
        tree / "target/native/release" / manifest["package"]["name"],
        test_input if test_input.is_file() else None,
    )


def first_browsers(native: NativeRun | None) -> tuple[str, ...]:
    """Where every test runs first: Chromium, or the native project."""
    return NATIVE if native is not None else CHROMIUM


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


def suite_files(tree: Path, project: str, tool_dir: str, *, native: bool = False) -> list[str]:
    """Acceptance tests, the tool's own tests and, for a browser tool, the accessibility spec, as
    repository paths."""
    files = _specs_under(tree, acceptance_dir(tree, project))
    files += _specs_under(tree, f"{tool_dir}/tests/e2e")
    if not native and (tree / ACCESSIBILITY_SPEC).is_file():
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
    native: NativeRun | None = None,
) -> SuiteResult:
    """Serves `serve_tree` and runs the Playwright files of `test_tree` against it, or only the
    tests titled with one of `titles`. With `native`, nothing is served: the tests launch the
    native binary in desktop sessions instead.

    The trees differ only when a miner's new tests run against the base build.
    """
    if not files or (titles is not None and not titles):
        return SuiteResult({}, [], {}, ran=False)
    if native is not None:
        return _native_suite(
            test_tree, files, out, native, _NativeOptions(tool, timeout, workers, titles)
        )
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
class _NativeOptions:
    tool: str
    timeout: int
    workers: int
    titles: Collection[str] | None


def _native_suite(
    test_tree: Path, files: list[str], out: Path, native: NativeRun, options: _NativeOptions
) -> SuiteResult:
    """Runs the files in desktop sessions, one per worker, each with its own display, buses and
    audio devices, splitting the tests between them with Playwright's --shard. A session has one
    keyboard and pointer, so the tests within it run one at a time."""
    out.mkdir(parents=True, exist_ok=True)
    shards = max(1, options.workers)
    session = (
        *NATIVE_SESSION,
        *(("--input", str(native.test_input)) if native.test_input else ()),
        "--",
    )
    argv = PLAYWRIGHT if options.titles is None else (*PLAYWRIGHT, *title_filter(options.titles))

    def shard(index: int) -> tuple[str | None, StepResult]:
        report = out / f"playwright-{index}.json"
        report.unlink(missing_ok=True)
        env = _suite_env(files, out, options.tool, (0, 0), NATIVE, 1)
        env |= {"SUITE_REPORT": str(report), "SUITE_NATIVE_APP": str(native.binary)}
        split = ("--shard", f"{index + 1}/{shards}") if shards > 1 else ()
        step = run_command(
            (*session, *argv, *split),
            test_tree,
            env,
            options.timeout,
            out / f"playwright-{index}.log",
        )
        text = report.read_text(encoding="utf-8", errors="replace") if report.is_file() else None
        return text, step

    with ThreadPoolExecutor(max_workers=shards) as pool:
        runs = list(pool.map(shard, range(shards)))
    log = "\n".join(step.output[-4000 // shards :] for _, step in runs)
    timed_out = any(step.timed_out for _, step in runs)
    if all(text is None for text, _ in runs) and not timed_out:
        return SuiteResult({}, [], {}, ran=False, log=log, files=files)
    outcomes: dict[TestKey, str] = {}
    errors: dict[TestKey, str] = {}
    for text, _ in runs:
        outcomes |= test_outcomes(text)
        errors |= test_errors(text)
    return SuiteResult(outcomes, [], errors, timed_out, True, log, files)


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
    native: NativeRun | None = None


def confirm_failures(first: SuiteResult, keys: Collection[TestKey], again: Rerun) -> SuiteResult:
    """Runs the tests among `keys` that failed once more, in the browsers they failed in. A test
    counts as failed only when it fails again, so one flaky run decides nothing."""
    failed = sorted(key for key in keys if first.outcomes.get(key) == "failed")
    if not failed or first.timed_out:
        return first
    second = run_suite(
        again.serve_tree, again.test_tree, sorted({key[0] for key in failed}), again.ports,
        again.out, tool=again.tool, timeout=again.timeout,
        browsers=tuple(sorted({key[2] for key in failed})),
        workers=again.workers, titles={key[1] for key in failed}, native=again.native,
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
