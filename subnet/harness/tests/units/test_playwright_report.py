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


def test_a_test_marked_as_expected_to_fail_counts_by_what_it_did() -> None:
    def spec(title: str, result: str, errors: list[dict[str, str]]) -> dict[str, object]:
        status = "expected" if result == "failed" else "unexpected"
        return {"title": title, "file": "a.spec.ts", "tests": [
            {"projectName": "chromium", "status": status,
             "results": [{"status": result, "errors": errors}]},
        ]}  # fmt: skip

    report = json.dumps({"suites": [{"specs": [
        spec("still missing", "failed", [{"message": "locator.click: Timeout 2000ms exceeded."}]),
        spec("built now", "passed", []),
    ]}]})  # fmt: skip
    assert playwright_report.test_outcomes(report) == {
        ("a.spec.ts", "still missing", "chromium"): "failed",
        ("a.spec.ts", "built now", "chromium"): "passed",
    }
    errors = playwright_report.test_errors(report)
    assert errors == {
        ("a.spec.ts", "still missing", "chromium"): "locator.click: Timeout 2000ms exceeded."
    }
    assert playwright_report.file_outcomes(report, ["a.spec.ts"]) == {"a.spec.ts": "failed"}
