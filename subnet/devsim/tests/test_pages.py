from suite_devsim import draft_pages, pages
from suite_devsim.drafts import Draft

INFO = {
    "projects": ["pdf-toolkit"],
    "git_url": "http://x/git/repo.git",
    "version": "0",
    "round_minutes": 60,
}
SUBMISSION = {
    "id": 7, "round": 3, "round_number": 1, "round_project": "pdf-toolkit", "miner": "<b>pc</b>", "project": "pdf-toolkit", "commit_sha": "a" * 40, "rebased_onto": "b" * 40,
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
    assert '<a href="/rounds/pdf-toolkit/1">Round 1</a>' in page, "named by its project's number"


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


def test_rounds_are_named_by_their_projects_number_and_shared_rounds_by_their_own() -> None:
    assert pages.round_link("audio-editor", 3) == '<a href="/rounds/audio-editor/3">Round 3</a>'
    assert pages.round_link(None, 206) == '<a href="/rounds/shared/206">Shared round 206</a>'


def test_the_rounds_page_shows_every_project_or_the_one_chosen() -> None:
    info = INFO | {"projects": ["pdf-toolkit", "audio-editor"]}
    row = {"id": 4, "number": 2, "project": "audio-editor", "status": "done", "base_commit": "c" * 40,
           "opens_at": "2026-01-01T00:00:00+00:00", "closes_at": "2026-01-01T00:30:00+00:00"}  # fmt: skip
    current = {"pdf-toolkit": None, "audio-editor": row}
    every = pages.index_page(info, current, [row], {}, pages.OWNER, [])
    assert '<a href="/" aria-current="page">All projects</a>' in every
    assert '<th scope="col">Project</th>' in every and "Opens once its base is tested" in every
    one = pages.index_page(info, current, [row], {}, pages.OWNER, [], "audio-editor")
    assert '<a href="/?project=audio-editor" aria-current="page">audio-editor</a>' in one
    assert "<h1>Rounds of audio-editor</h1>" in one
    assert '<th scope="col">Project</th>' in one, "the latest-round table still names the project"
    assert one.count('<th scope="col">Project</th>') == 1, "the history drops the column"
    assert "Opens once its base is tested" not in one, "other projects are left out"


def test_a_winner_check_shows_its_issues_and_penalty() -> None:
    winner = {
        "status": "failed", "severity": "medium", "penalty": 0.5, "staging": "d" * 40, "checks": 12,
        "issues": [{"severity": "medium", "kind": "stopped working", "detail": "<b>Undo</b> [chromium]"}],
        "tests": [{"title": "edit.undo: Ctrl+Z", "browser": "webkit", "file": "f", "outcome": "failed", "error": "x"}],
    }  # fmt: skip
    row = SUBMISSION | {"winner_status": "failed", "winner_severity": "medium", "penalty": 0.5}
    page = pages.submission_page(INFO, row, REPORT, "", {}, None, pages.OWNER, winner)
    assert "<h2>Winner check</h2>" in page and "&lt;b&gt;Undo&lt;/b&gt;" in page
    assert "1 failing tests" in page and "<b>Undo</b>" not in page
    assert pages.winner_badge(row) == '<span class="badge bad">medium issue, -0.50</span>'
    assert pages.winner_badge(SUBMISSION) == ""


def test_draft_pages_escape_the_request_and_offer_the_next_step() -> None:
    draft = Draft("add-x-1a2b3c", "pdf-toolkit", "feature", "Add <x>", "Please <script>")
    listing = draft_pages.drafts_page(INFO, [draft], None)
    assert "Add &lt;x&gt;" in listing and '<a href="/owner/drafts">Drafts</a>' in listing
    page = draft_pages.draft_page(INFO, draft, [], {})
    assert (
        "Please &lt;script&gt;" in page and "Build with Claude" in page and "Push live" not in page
    )
    draft.status, draft.session_id, draft.changed = "built", "s", ["product/spec/pdf-toolkit.yaml"]
    files = {"product/spec/pdf-toolkit.yaml": ("a: 1\n", "a: 2\n")}
    events = [{"type": "owner", "text": "<i>"}, {"type": "result", "result": "done"}]
    built = draft_pages.draft_page(INFO, draft, events, files)
    assert "Push live" in built and "Send to the session" in built and "&lt;i&gt;" in built
    assert '<span class="del">-a: 1</span>' in built and "http-equiv" not in built
    draft.status = "building"
    assert 'http-equiv="refresh"' in draft_pages.draft_page(INFO, draft, [], {})
