import json
import re
import tomllib
from collections.abc import Collection, Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from openware_harness.gates.playwright_report import TestKey, test_errors, test_outcomes
from openware_harness.local.commands import PLAYWRIGHT
from openware_harness.local.run import command_env, run_command
from openware_harness.local.serve import served
from openware_harness.sandbox.docker import StepResult
from openware_shared.projects import Project

CHROMIUM = ("chromium",)
OTHER_BROWSERS = ("firefox", "webkit")
ALL_BROWSERS = (*CHROMIUM, *OTHER_BROWSERS)
# The interface is also used on a phone: WebKit with a small screen and a finger.
INTERFACE_BROWSERS = (*ALL_BROWSERS, "phone")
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
class OpenwareResult:
    outcomes: dict[TestKey, str]
    axe: list[dict[str, Any]]
    errors: dict[TestKey, str]
    timed_out: bool = False
    ran: bool = True
    log: str = ""
    files: list[str] = field(default_factory=list)
    flaky: frozenset[TestKey] = frozenset()
    """Tests that failed once and passed when run again."""


DRAWN_ID = re.compile(r"\bcl-\d+")


def axe_pairs(axe: list[dict[str, Any]]) -> set[tuple[str, str]]:
    """Distinct (rule id, target) pairs of the recorded serious and critical violations. An id that
    the interface numbers as it is drawn says nothing about which control it is."""
    return {
        (violation["id"], DRAWN_ID.sub("cl-n", target))
        for entry in axe
        for violation in entry.get("violations", [])
        for target in violation.get("targets", [])
    }


def _openware_env(
    files: list[str],
    out: Path,
    tool: str,
    ports: tuple[int, int],
    browsers: tuple[str, ...],
    workers: int,
    quick: Collection[TestKey] = (),
) -> dict[str, str]:
    """The harness config's settings. OPENWARE_QUICK_TESTS names a file listing the tests among
    `quick` that this run has, which the e2e package reads."""
    listed = sorted(key for key in quick if key[0] in files and key[2] in browsers)
    quick_file = out / "quick.json"
    quick_file.write_text(json.dumps(listed), encoding="utf-8")
    return command_env(
        {
            "OPENWARE_FILES": ",".join(files),
            "OPENWARE_REPORT": str(out / "playwright.json"),
            "OPENWARE_AXE_OUT": str(out / "axe.jsonl"),
            "OPENWARE_TOOL": tool,
            "OPENWARE_ORIGINS": json.dumps([f"http://app.localhost:{ports[0]}"]),
            "OPENWARE_WORKERS": str(workers),
            "OPENWARE_BROWSERS": ",".join(browsers),
            "OPENWARE_QUICK_TESTS": str(quick_file),
        }
    )


def title_filter(titles: Collection[str]) -> tuple[str, ...]:
    """Playwright arguments that run only the tests titled exactly with one of `titles`. Playwright
    matches against "<browser> <file> <title>", so the title ends the text."""
    pattern = "|".join(re.escape(title) for title in sorted(titles))
    return ("--grep", f"(?:^|\\s)(?:{pattern})$")


def exact_tests(tests: Collection[TestKey]) -> str:
    """A Playwright pattern for exactly these tests, each in its own browser."""
    titles: dict[str, list[str]] = {}
    for _, title, browser in sorted(tests):
        titles.setdefault(browser, []).append(re.escape(title))
    return "|".join(
        f"^{re.escape(browser)} (?:.*\\s)?(?:{'|'.join(each)})$" for browser, each in titles.items()
    )


def run_openware(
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
    quick: Collection[TestKey] = (),
    env: Mapping[str, str] | None = None,
) -> OpenwareResult:
    """Serves `serve_tree` and runs the Playwright files of `test_tree` against it, or only the
    tests titled with one of `titles`. With `native`, nothing is served: the tests launch the
    native binary in desktop sessions instead. The tests among `quick` give up on a missing control
    sooner. `env` adds settings for the tests.

    The trees differ only when a miner's new tests run against the base build. With the sim's
    sandbox, the tests write their reports in `out` and the folder that holds it, where the check
    keeps what they record beside the runs, such as its security findings.
    """
    if not files or (titles is not None and not titles):
        return OpenwareResult({}, [], {}, ran=False)
    if native is not None:
        options = _NativeOptions(tool, timeout, workers, titles, quick, dict(env or {}))
        return _native_openware(test_tree, files, out, native, options)
    out.mkdir(parents=True, exist_ok=True)
    report, axe = out / "playwright.json", out / "axe.jsonl"
    for path in (report, axe):
        path.unlink(missing_ok=True)
    env = {**_openware_env(files, out, tool, ports, browsers, workers, quick), **(env or {})}
    argv = PLAYWRIGHT if titles is None else (*PLAYWRIGHT, *title_filter(titles))
    with served(serve_tree, ports, out / "platform.log"):
        step = run_command(
            argv, test_tree, env, timeout, out / "playwright.log", writes=(out.parent,)
        )
    text = report.read_text(encoding="utf-8", errors="replace") if report.is_file() else None
    lines = axe.read_text(encoding="utf-8", errors="replace").splitlines() if axe.is_file() else []
    if text is None and not step.timed_out:
        return OpenwareResult({}, [], {}, ran=False, log=step.output[-4000:], files=files)
    return OpenwareResult(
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
    quick: Collection[TestKey] = ()
    env: dict[str, str] = field(default_factory=dict)


def _native_openware(
    test_tree: Path, files: list[str], out: Path, native: NativeRun, options: _NativeOptions
) -> OpenwareResult:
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
    shared = _openware_env(files, out, options.tool, (0, 0), NATIVE, 1, options.quick) | options.env

    def shard(index: int) -> tuple[str | None, StepResult]:
        report = out / f"playwright-{index}.json"
        report.unlink(missing_ok=True)
        env = shared | {"OPENWARE_REPORT": str(report), "OPENWARE_NATIVE_APP": str(native.binary)}
        split = ("--shard", f"{index + 1}/{shards}") if shards > 1 else ()
        step = run_command(
            (*session, *argv, *split),
            test_tree,
            env,
            options.timeout,
            out / f"playwright-{index}.log",
            writes=(out.parent,),
        )
        text = report.read_text(encoding="utf-8", errors="replace") if report.is_file() else None
        return text, step

    with ThreadPoolExecutor(max_workers=shards) as pool:
        runs = list(pool.map(shard, range(shards)))
    log = "\n".join(step.output[-4000 // shards :] for _, step in runs)
    timed_out = any(step.timed_out for _, step in runs)
    if all(text is None for text, _ in runs) and not timed_out:
        return OpenwareResult({}, [], {}, ran=False, log=log, files=files)
    outcomes: dict[TestKey, str] = {}
    errors: dict[TestKey, str] = {}
    for text, _ in runs:
        outcomes |= test_outcomes(text)
        errors |= test_errors(text)
    return OpenwareResult(outcomes, [], errors, timed_out, True, log, files)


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
    env: Mapping[str, str] | None = None


def confirm_failures(
    first: OpenwareResult, keys: Collection[TestKey], again: Rerun
) -> OpenwareResult:
    """Runs the tests among `keys` that failed once more, in the browsers they failed in. A test
    counts as failed only when it fails again, so one flaky run decides nothing."""
    failed = sorted(key for key in keys if first.outcomes.get(key) == "failed")
    if not failed or first.timed_out:
        return first
    second = run_openware(
        again.serve_tree, again.test_tree, sorted({key[0] for key in failed}), again.ports,
        again.out, tool=again.tool, timeout=again.timeout,
        browsers=tuple(sorted({key[2] for key in failed})),
        workers=again.workers, titles={key[1] for key in failed}, native=again.native,
        env=again.env,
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
