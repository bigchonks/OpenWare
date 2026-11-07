import json

from suite_harness.gates import playwright_report

REPORT = {
    "config": {"rootDir": "/w/repo"},
    "suites": [
        {
            "file": "tests/acceptance/pdf-toolkit/merge.spec.ts",
            "specs": [
                {"title": "pdf.merge.output", "file": "tests/acceptance/pdf-toolkit/merge.spec.ts", "tests": [
                    {"projectName": "chromium", "status": "expected", "results": [{"errors": []}]},
                    {"projectName": "firefox", "status": "unexpected", "results": [{"errors": [{"message": "\x1b[31mTimed out\x1b[39m\\nmore"}]}]},
                ]},
            ],
            "suites": [
                {"title": "nested", "specs": [
                    {"title": "pdf.merge.remove", "file": "tests/acceptance/pdf-toolkit/merge.spec.ts", "tests": [
                        {"projectName": "chromium", "status": "skipped", "results": []},
                    ]},
                ]},
            ],
        },
        {
            "file": "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts",
            "specs": [
                {"title": "merges", "file": "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts", "tests": [
                    {"projectName": "chromium", "status": "flaky", "results": []},
                ]},
            ],
        },
    ],
}  # fmt: skip


def test_outcomes_per_file_title_and_project() -> None:
    outcomes = playwright_report.test_outcomes(json.dumps(REPORT))
    assert outcomes == {
        ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.output", "chromium"): "passed",
        ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.output", "firefox"): "failed",
        ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.remove", "chromium"): "skipped",
        ("tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts", "merges", "chromium"): "failed",
    }


def test_missing_or_broken_reports_have_no_outcomes() -> None:
    assert playwright_report.test_outcomes(None) == {}
    assert playwright_report.test_outcomes("not json") == {}


def test_errors_name_the_first_error_of_each_failed_test() -> None:
    errors = playwright_report.test_errors(json.dumps(REPORT))
    assert errors[
        ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.output", "firefox")
    ].startswith("Timed out")
    assert (
        "tests/acceptance/pdf-toolkit/merge.spec.ts",
        "pdf.merge.output",
        "chromium",
    ) not in errors
