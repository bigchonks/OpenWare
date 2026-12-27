import json
import re
from typing import Any

from openware_shared.text import clean

PASSING = {"expected", "skipped"}
ANSI = re.compile(r"\x1b\[[0-9;]*m")

TestKey = tuple[str, str, str]
"""(spec file relative to the repository, test title, browser project)."""


def _specs(suite: dict[str, Any]) -> list[dict[str, Any]]:
    found = list(suite.get("specs", []))
    for child in suite.get("suites", []):
        found += _specs(child)
    return found


def _status(test: dict[str, Any]) -> str:
    """expected, skipped or unexpected, from what the test actually did. A test marked as expected
    to fail, as the e2e package marks tests that failed on the base, counts by its result."""
    results = test.get("results") or []
    last = results[-1].get("status") if results else None
    if last is None:
        return str(test.get("status", "unexpected"))
    if "skipped" in (last, test.get("status")):
        return "skipped"
    return "expected" if last == "passed" else "unexpected"


def test_outcomes(report_text: str | None) -> dict[TestKey, str]:
    """passed, failed or skipped per test, keyed by (file, title, project). The harness config's
    test directory is the repository root, so files are repository paths."""
    if not report_text:
        return {}
    try:
        report = json.loads(report_text)
    except ValueError:
        return {}
    outcomes: dict[TestKey, str] = {}
    for suite in report.get("suites", []):
        for spec in _specs(suite):
            file = str(spec.get("file", ""))
            for test in spec.get("tests", []):
                outcome = {"expected": "passed", "skipped": "skipped"}.get(_status(test), "failed")
                outcomes[(file, str(spec.get("title", "")), str(test.get("projectName", "")))] = (
                    outcome
                )
    return outcomes


def annotations(report_text: str | None, kind: str) -> list[tuple[str, dict[str, Any]]]:
    """(project name, parsed description) for every annotation of `kind`, in run order."""
    if not report_text:
        return []
    found: list[tuple[str, dict[str, Any]]] = []
    for suite in json.loads(report_text).get("suites", []):
        for spec in _specs(suite):
            for test in spec.get("tests", []):
                for result in test.get("results", []):
                    for note in result.get("annotations", []) or test.get("annotations", []):
                        if note.get("type") == kind:
                            found.append(
                                (test.get("projectName", ""), json.loads(note["description"]))
                            )
    return found


def test_errors(report_text: str | None) -> dict[TestKey, str]:
    """The first error message of each test that did not pass, keyed like `test_outcomes`."""
    if not report_text:
        return {}
    found: dict[TestKey, str] = {}
    for suite in json.loads(report_text).get("suites", []):
        for spec in _specs(suite):
            for test in spec.get("tests", []):
                if _status(test) in PASSING:
                    continue
                errors = [e for r in test.get("results", []) for e in r.get("errors", [])]
                message = (errors[0].get("message", "") if errors else "did not pass").strip()
                message = clean(ANSI.sub("", message))
                key = (
                    str(spec.get("file", "")),
                    str(spec.get("title", "")),
                    str(test.get("projectName", "")),
                )
                found[key] = message[:1500]
    return found
