from openware_devsim import draft_pages, pages
from openware_devsim.drafts import Draft
from openware_shared.pagestyle import BASE, TONES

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
    page = pages.login_page("That token is not valid.")
    assert "--openware-bg:" in page and "prefers-color-scheme: dark" in page
    assert "http://" not in page and "https://" not in page
    assert 'role="alert"' in page


def test_the_sign_in_page_calls_the_credential_a_token_throughout() -> None:
    page = pages.login_page("That token is not valid.")
    assert "<title>Sign in · Dev sim</title>" in page
    assert '<label for="token">Token</label>' in page and "miner token or the owner token" in page
    assert "Key" not in page and "key" not in page.split("</style>")[1]


def test_controls_and_status_tones_are_the_ones_shared_with_the_miners_page() -> None:
    assert pages.STYLE.startswith(BASE), "the pages' own rules come after the shared ones"
    assert "\ninput{" not in pages.STYLE, "fields are styled by the shared rule"
    shown = {status: pages.badge(status) for status in ("scored", "error", "queued", "closed")}
    assert shown == {
        "scored": '<span class="badge good">scored</span>',
        "error": '<span class="badge bad">error</span>',
        "queued": '<span class="badge warn">queued</span>',
        "closed": '<span class="badge ">closed</span>',
    }
    assert all(
        pages.badge(status, "") == f'<span class="badge ">{status}</span>' for status in TONES
    )


def test_buttons_are_neutral_unless_marked_and_a_disabled_one_looks_disabled() -> None:
    style = pages.STYLE
    plain = style[style.index("\nbutton{") : style.index("\nbutton:hover")]
    assert "background:var(--openware-surface)" in plain and "accent-fill" not in plain
    assert "button.primary{background:var(--openware-accent-fill)" in style
    disabled = "button:disabled{background:var(--openware-surface-hover);color:var(--openware-text-subtle);border-color:transparent;cursor:not-allowed}"
    assert disabled in style
    assert style.index(disabled) > style.index("button.danger{"), "wins over the marked buttons"
    assert "button:hover{" not in style and "button.primary:hover{" not in style
    assert "button.danger:hover:enabled{" in style, "a disabled button does not answer the pointer"
    assert '<button class="primary" type="submit">Sign in</button>' in pages.login_page()
    assert 'class="secondary"' not in pages.login_page()


def test_a_submission_shows_an_accessibility_score_only_when_its_report_has_one() -> None:
    def page(score: dict[str, object]) -> str:
        report = REPORT | {"score": REPORT["score"] | score}  # type: ignore[operator]
        return pages.submission_page(INFO, SUBMISSION, report, "", {}, None, pages.OWNER)

    now = page({"components": {"complexity": 1.0, "tests": 1.0}, "details": {"proving_tests": {}}})
    assert "<dt>Accessibility</dt>" not in now and "new violations" not in now
    assert "<dt>Complexity</dt>" in now and "<dt>Tests</dt>" in now
    before = page({"components": {"accessibility": 0.5, "tests": 1.0}})
    assert "<dt>Accessibility</dt><dd>0.50 (1 new violations)" in before
    assert "<code>label</code> on <code>&lt;input&gt;</code>" in before


def test_an_error_is_a_page_with_the_site_header_and_a_way_back() -> None:
    page = pages.error_page(
        404, "Unknown <round>", pages.Viewer("miner", "laptop"), ["pdf-toolkit"]
    )
    assert "<title>Page not found · Dev sim</title>" in page and "<h1>Page not found</h1>" in page
    assert '<p class="notice notice--danger" role="alert">Unknown &lt;round&gt;</p>' in page
    assert '<a href="/">Back to Rounds</a>' in page and '<a href="/spec/pdf-toolkit">' in page
    unsigned = pages.error_page(413, "The request is too large")
    assert (
        "<h1>Something went wrong</h1>" in unsigned and '<a href="/login">Sign in</a>' in unsigned
    )
    assert "<nav" not in unsigned and "Back to Rounds" not in unsigned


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


def test_round_pages_load_again_by_themselves_only_while_a_round_is_evaluated() -> None:
    def row(status: str) -> dict[str, object]:
        return {"id": 4, "number": 2, "project": "pdf-toolkit", "status": status, "base_commit": "c" * 40,
                "opens_at": "2026-01-01T00:00:00+00:00", "closes_at": "2026-01-01T00:30:00+00:00",
                "finished_at": None}  # fmt: skip

    again = '<meta http-equiv="refresh" content="15">'
    for status, reloads in (("open", False), ("evaluating", True), ("done", False)):
        current = {"pdf-toolkit": row(status)}
        index = pages.index_page(INFO, current, [row(status)], {}, pages.OWNER, [])
        one = pages.round_page(INFO, row(status), [], [], {}, pages.OWNER)
        assert (again in index, again in one) == (reloads, reloads), status
    other = {"pdf-toolkit": row("done"), "audio-editor": row("evaluating")}
    info = INFO | {"projects": ["pdf-toolkit", "audio-editor"]}
    assert again in pages.index_page(info, other, [], {}, pages.OWNER, [])
    chosen = pages.index_page(info, other, [], {}, pages.OWNER, [], "pdf-toolkit")
    assert again not in chosen, "the round being evaluated is not on the page"


def test_a_rounds_close_is_ahead_while_it_is_open_and_behind_afterwards() -> None:
    row = {"id": 4, "number": 2, "project": "pdf-toolkit", "status": "open", "base_commit": "c" * 40,
           "opens_at": "2026-01-01T00:00:00+00:00", "closes_at": "2026-01-01T00:30:00+00:00",
           "finished_at": None}  # fmt: skip
    opened = pages.round_page(INFO, row, [], [], {}, pages.OWNER)
    assert (
        "<dt>Closes</dt><dd>2026-01-01 00:30 UTC</dd>" in opened and "<dt>Closed</dt>" not in opened
    )
    for status in ("evaluating", "done"):
        closed = pages.round_page(INFO, row | {"status": status}, [], [], {}, pages.OWNER)
        assert "<dt>Closed</dt><dd>2026-01-01 00:30 UTC</dd>" in closed
        assert "<dt>Closes</dt>" not in closed
    history = [row, row | {"id": 3, "number": 1, "status": "done"}]
    index = pages.index_page(INFO, {"pdf-toolkit": row}, history, {}, pages.OWNER, [])
    assert index.count('<th scope="col">Closes</th>') == 1, "the latest round, shown while open"
    assert index.count('<th scope="col">Close</th>') == 1, "the history, open or over"
    assert index.count("2026-01-01 00:30 UTC") == 3


def folded(page: str, action: str) -> str:
    """The confirmation the form posting to `action` is folded into, which is all of the page
    that posts there."""
    assert page.count(f'action="{action}"') == 1, action
    start = page.rindex('<details class="confirm">', 0, page.index(f'action="{action}"'))
    block = page[start : page.index("</details>", start)]
    assert f'action="{action}"' in block, "the form is not outside a confirmation"
    return block


def test_owner_actions_that_cannot_be_taken_back_ask_first() -> None:
    miners = [
        {"name": "pc", "created_at": "2026-01-01T00:00:00+00:00", "revoked_at": None, "direct": 0},
        {"name": "old", "created_at": "2026-01-01T00:00:00+00:00", "revoked_at": "2026-01-02",
         "direct": 0},
    ]  # fmt: skip
    page = pages.owner_page(INFO, miners, [], {}, None, [])
    allow = folded(page, "/owner/miners/pc/direct?on=1")
    assert '<summary aria-label="Allow direct merges for pc">Allow direct merges</summary>' in allow
    assert "/owner/miners/old/direct" not in page
    revoke = folded(page, "/owner/miners/pc/revoke")
    assert '<summary aria-label="Revoke pc">Revoke</summary>' in revoke
    assert "The token and the page sessions of pc stop working at once." in revoke
    assert '<button class="danger" type="submit">Revoke pc</button>' in revoke
    assert "/owner/miners/old/revoke" not in page
    assert '<th scope="col">Actions</th>' in page and '<th scope="col"></th>' not in page
    promote = folded(page, "/owner/promote")
    assert "<summary>Promote staging to production</summary>" in promote
    assert '<button class="primary" type="submit">Promote to production</button>' in promote
    close = folded(page, "/owner/close")
    assert "<summary>Close the open rounds</summary>" in close
    assert '<button class="danger" type="submit">Close the rounds now</button>' in close
    assert "details.confirm{display:inline-block" in page
    for at_once in ("/owner/republish", "/owner/update", "/owner/miners"):
        before = page[: page.index(f'action="{at_once}"')]
        assert before.count("<details") == before.count("</details>"), at_once


def test_the_owner_page_says_what_is_queued_and_when_it_last_ended() -> None:
    quiet = pages.owner_page(INFO, [], [], {}, None, [])
    assert 'role="status"' not in quiet and "The last" not in quiet
    jobs = pages.OwnerJobs(
        updating=True,
        retire=["tools/pdf-toolkit/tests/e2e/<old>.spec.ts"],
        reset=["tools/pdf-toolkit"],
        republishing=True,
        republished_at="2026-01-01T00:00:00+00:00",
    )
    page = pages.owner_page(INFO, [], [], {}, None, [], jobs=jobs)
    assert (
        '<p class="notice" role="status">An owner update is queued. Staging takes it once the '
        "worker is free and its checks pass. It deletes "
        "tools/pdf-toolkit/tests/e2e/&lt;old&gt;.spec.ts. It puts tools/pdf-toolkit back to your "
        "copy.</p>"
    ) in page
    assert '<p class="notice" role="status">Republishing the releases is queued.</p>' in page
    assert '<p class="muted">The last queued republish ended 2026-01-01 00:00 UTC.</p>' in page
    assert "http-equiv" not in page, "a reload would drop a token shown once"
    done = pages.owner_page(
        INFO, [], [], {}, None, [], jobs=pages.OwnerJobs(updated_at="2026-01-01T00:00:00+00:00")
    )
    assert "The last owner update ended 2026-01-01 00:00 UTC." in done
    assert 'role="status"' not in done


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


def test_the_drafts_list_has_the_rounds_pages_project_filter() -> None:
    info = INFO | {"projects": ["pdf-toolkit", "audio-editor"]}
    every = draft_pages.drafts_page(info, [], None)
    assert pages.project_filter(info["projects"], None, "/owner/drafts") in every
    assert '<a href="/owner/drafts" aria-current="page">All projects</a>' in every
    one = draft_pages.drafts_page(info, [], "audio-editor")
    assert (
        '<a href="/owner/drafts?project=audio-editor" aria-current="page">audio-editor</a>' in one
    )
    assert '<a href="/owner/drafts?project=pdf-toolkit">pdf-toolkit</a>' in one


def test_a_draft_asks_before_it_goes_live_or_is_deleted_and_names_each_files_editor() -> None:
    draft = Draft("add-x-1a2b3c", "pdf-toolkit", "feature", "Add x", "Please")
    draft.status, draft.session_id = "built", "s"
    draft.changed = ["product/spec/pdf-toolkit.yaml", 'tests/a"b.spec.ts']
    files = dict.fromkeys(draft.changed, ("a: 1\n", "a: 2\n"))
    page = draft_pages.draft_page(INFO, draft, [], files)
    push = folded(page, "/owner/drafts/add-x-1a2b3c/push")
    assert "<summary>Push live</summary>" in push and "an owner update is queued" in push
    assert '<button class="primary" type="submit">Push this draft live</button>' in push
    delete = folded(page, "/owner/drafts/add-x-1a2b3c/delete")
    assert "<summary>Delete draft</summary>" in delete and "cannot be brought back" in delete
    assert '<button class="danger" type="submit">Delete this draft</button>' in delete
    assert '<label for="edit-product/spec/pdf-toolkit.yaml">Edit product/spec/pdf-toolkit.yaml</label>' in page  # fmt: skip
    assert '<button type="submit" aria-label="Save file product/spec/pdf-toolkit.yaml">Save file</button>' in page  # fmt: skip
    assert 'aria-label="Save file tests/a&quot;b.spec.ts"' in page and 'a"b' not in page
    draft.problems = ["The spec does not load"]
    blocked = draft_pages.draft_page(INFO, draft, [], files)
    assert '<button class="primary" type="submit" disabled>Push live</button>' in blocked
    assert "Push this draft live" not in blocked, "nothing to confirm while its checks fail"
    assert '<p class="notice notice--danger">The spec does not load</p>' in blocked
