from suite_devsim import pages

INFO = {
    "projects": ["pdf-toolkit"],
    "git_url": "http://x/git/repo.git",
    "version": "0",
    "round_minutes": 60,
}
SUBMISSION = {
    "id": 7, "round": 1, "miner": "<b>pc</b>", "project": "pdf-toolkit", "commit_sha": "a" * 40, "rebased_onto": "b" * 40,
    "status": "scored", "merged": 0, "rank": 1, "pushed_at": "2026-01-01T00:00:00+00:00",
}  # fmt: skip
REPORT = {
    "base_commit": "b" * 40,
    "error": None,
    "gates": [{"name": "tests", "status": "passed", "seconds": 3.0}],
    "tests": [{"file": "tests/acceptance/pdf-toolkit/merge.spec.ts", "title": "<script>alert(1)</script>", "project": "chromium",
               "spec_id": None, "base": "failed", "candidate": "failed", "error": "<img src=x>"}],
    "score": {"criteria": [], "bugs": [], "raw_value": 0, "components": {"tests": 1.0}, "quality": 1.0, "value": 0,
              "score": 0, "changed_lines": 3, "details": {"new_axe": [["label", "<input>"]], "proving_tests": {}}},
}  # fmt: skip


def test_values_from_miners_are_escaped() -> None:
    page = pages.submission_page(
        INFO,
        SUBMISSION,
        REPORT,
        "+<script>x</script>\n",
        {"tests": "<b>log</b>"},
        None,
        pages.OWNER,
    )
    for raw in ("<script>", "<img", "<b>pc</b>", "<b>log</b>", "<input>"):
        assert raw not in page
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in page
    assert '<span class="add">+&lt;script&gt;x&lt;/script&gt;</span>' in page


def test_pages_carry_their_styles_and_no_external_assets() -> None:
    page = pages.login_page("That key is not valid.")
    assert "--suite-bg:" in page and "prefers-color-scheme: dark" in page
    assert "http://" not in page and "https://" not in page
    assert 'role="alert"' in page


def test_newly_passing_tests_come_first_and_unchanged_ones_fold_away() -> None:
    def test(title: str, base: str, candidate: str) -> dict[str, object]:
        row = {
            "file": "tests/acceptance/pdf-toolkit/a.spec.ts",
            "title": title,
            "project": "chromium",
        }
        return row | {"spec_id": title, "base": base, "candidate": candidate}

    report = REPORT | {
        "tests": [
            test("a.same", "failed", "failed"),
            test("b.broke", "passed", "failed"),
            test("c.new", "failed", "passed"),
        ]
    }
    page = pages.submission_page(
        INFO, SUBMISSION, report, "", {}, None, pages.Viewer("miner", "laptop")
    )
    assert (
        page.index("c.new") < page.index("b.broke") < page.index("<summary>1 tests with the same")
    )
    assert page.index("<summary>1 tests with the same") < page.index("a.same")
    assert '<span class="muted">laptop</span>' in page
