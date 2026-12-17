import asyncio
import base64
import html
import json
import re
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, NamedTuple

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from devsim.tests.test_publish import FakeReleases
from openware_devsim.api import (
    FORM_BYTES,
    FORM_FIELDS,
    LOGIN_BYTES,
    NO_PAGE,
    AppContext,
    create_app,
)
from openware_devsim.auth import (
    Auth,
    issue_miner_token,
    new_token,
    read_owner_token,
    session_cookie,
)
from openware_devsim.drafts import Drafts
from openware_devsim.settings import Settings
from openware_devsim.store import SESSION_SECONDS, Store
from openware_devsim.worker import Operations, Worker
from openware_shared.devsim import load_devsim

PUBLIC = {("GET", "/login"), ("POST", "/login"), ("POST", "/logout")}
"""The requests that are answered without a key: signing in and signing out."""
OWNER_PATHS = ("/owner", "/api/owner")
SAMPLES = {
    "project": "pdf-toolkit",
    "number": "1",
    "commit": "a" * 40,
    "submission_id": "1",
    "step": "lint",
    "name": "pc",
    "test_id": "1",
    "direct_id": "1",
    "path": "repo.git/info/refs",
}
"""A value for each name in a route's path. A route with a new name needs one here."""


class Sim(NamedTuple):
    """The sim with its worker and its drafts, neither started, so that a route which let a
    request through would act on it; one miner, one draft, and every route as a request."""

    app: TestClient
    store: Store
    drafts: Drafts
    worker: Worker
    miner: str
    requests: list[tuple[str, str]]

    def state(self) -> tuple[Any, ...]:
        """What an owner's routes change."""
        queued = [
            kind for kind in ("update", "full-test", "republish") if self.worker.pending(kind)
        ]
        drafts = [draft.id for draft in self.drafts.all()]
        return self.store.miners(), self.store.full_tests(), drafts, queued


@pytest.fixture
def sim(settings: Settings) -> Sim:
    store = Store(settings.db)
    ops = Operations(settings, store)
    worker, drafts = Worker(settings, store, ops), Drafts(settings.source, settings.cache)
    auth = Auth(store, settings.owner_token_file)
    app = create_app(AppContext(settings, store, auth, ops, worker, drafts))
    values = SAMPLES | {
        "draft_id": drafts.create("pdf-toolkit", "feature", "Add a thing", "Please add it").id
    }
    requests = []
    for route in app.routes:
        assert isinstance(route, APIRoute), f"{route} is not a route this test knows how to ask"
        # The draft's action that an unguarded route would show most plainly.
        action = "delete" if "{draft_id}" in route.path else "full-test"
        path = re.sub(
            r"{(\w+)(?::\w+)?}",
            lambda name, action=action: (values | {"action": action})[name[1]],  # type: ignore[misc]
            route.path,
        )
        requests += [(method, path) for method in sorted(route.methods or ())]
    return Sim(TestClient(app), store, drafts, worker, issue_miner_token(store, "pc"), requests)


def ask(app: TestClient, method: str, path: str, headers: dict[str, str]) -> Any:
    """The request with a body its route would act on: a miner's name, and a draft's fields."""
    body = None
    if method != "GET":
        form = "name=intruder&project=pdf-toolkit&title=A+title&request=A+request"
        body = '{"name": "intruder"}' if path.startswith("/api/") else form
    return app.request(method, path, content=body, headers=headers, follow_redirects=False)


@pytest.fixture
def client(settings: Settings) -> tuple[TestClient, str, str]:
    store = Store(settings.db)
    context = AppContext(
        settings, store, Auth(store, settings.owner_token_file), Operations(settings, store)
    )
    miner = issue_miner_token(store, "pc")
    return TestClient(create_app(context)), read_owner_token(settings.owner_token_file), miner


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_the_routes_asked_are_the_apps_own(sim: Sim) -> None:
    asked = set(sim.requests)
    assert asked > PUBLIC, "the requests that need no key are still routes"
    owners = {(method, path) for method, path in asked if path.startswith(OWNER_PATHS)}
    assert {
        ("POST", "/api/owner/full-tests"),
        ("DELETE", "/api/owner/miners/pc"),
        ("POST", "/owner/miners"),
        ("POST", "/owner/miners/pc/revoke"),
        ("POST", "/owner/update"),
        ("POST", "/owner/full-test"),
        ("POST", "/owner/drafts"),
        ("POST", f"/owner/drafts/{sim.drafts.all()[0].id}/delete"),
    } <= owners
    assert {("GET", "/git/repo.git/info/refs"), ("POST", "/git/repo.git/info/refs")} <= asked


def test_every_route_refuses_no_key_and_wrong_keys(sim: Sim) -> None:
    before = sim.state()
    wrong = "Basic " + base64.b64encode(b"x:wrong").decode()
    keys: tuple[dict[str, str], ...] = (
        {},
        bearer("wrong"),
        {"Authorization": wrong},
        {"Cookie": "devsim_session=wrong"},
    )
    for method, path in sim.requests:
        if (method, path) in PUBLIC:
            continue
        for key in keys:
            refused = ask(sim.app, method, path, key)
            where = f"{method} {path} with {key}"
            if path.startswith("/api/"):
                assert refused.status_code == 401, where
                assert refused.json() == {"error": "A devsim token is required"}, where
                assert refused.headers["www-authenticate"].startswith("Bearer"), where
            elif path.startswith("/git/"):
                assert refused.status_code == 401, where
                assert refused.headers["www-authenticate"].startswith("Basic"), where
                assert refused.text == "A devsim token is required", where
            else:
                assert (refused.status_code, refused.headers.get("location")) == (
                    303,
                    "/login",
                ), where
    assert sim.state() == before


def test_owner_routes_refuse_miner_keys(sim: Sim) -> None:
    app, miner, before = sim.app, sim.miner, sim.state()
    owners = [(method, path) for method, path in sim.requests if path.startswith(OWNER_PATHS)]

    def refuses_all(key: dict[str, str], how: str) -> None:
        for method, path in owners:
            refused = ask(app, method, path, key)
            where = f"{method} {path} with {how}"
            if path.startswith("/api/"):
                assert refused.status_code == 403, where
                assert refused.json() == {"error": "This needs an owner token"}, where
            else:
                assert (refused.status_code, refused.headers.get("location")) == (
                    303,
                    "/login",
                ), where

    refuses_all(bearer(miner), "a miner's key")
    assert app.post("/login", content=f"token={miner}", follow_redirects=False).status_code == 303
    assert app.get("/", follow_redirects=False).status_code == 200, "the miner is signed in"
    refuses_all({}, "a miner's session")
    assert sim.state() == before
    assert app.get("/api/me", headers=bearer(miner)).json()["name"] == "pc"


def test_keys_read_the_api_and_owners_issue_tokens(
    client: tuple[TestClient, str, str], settings: Settings
) -> None:
    app, owner, miner = client
    projects = list(load_devsim(settings.source).projects)
    assert app.get("/api/info", headers=bearer(miner)).json()["projects"] == projects
    spec = app.get("/api/spec/pdf-toolkit", headers=bearer(owner)).json()
    assert spec["features"][0]["controls"] == [{"role": "region", "name": "Merge PDFs", "note": ""}]
    assert [c["state"] for c in spec["features"][0]["criteria"]] == ["open", "open"]
    assert (spec["features"][0]["value"], spec["features"][0]["state"]) == (100.0, "open")
    refused = app.post(
        "/api/owner/update",
        json={"retire": ["tools/pdf-toolkit/src/main.tsx"]},
        headers=bearer(owner),
    )
    assert refused.status_code == 422 and "can be retired" in refused.json()["error"]
    issued = app.post("/api/owner/miners", json={"name": "laptop"}, headers=bearer(owner)).json()
    assert app.get("/api/me", headers=bearer(issued["token"])).json()["name"] == "laptop"
    assert (
        app.post("/api/owner/miners", json={"name": "laptop"}, headers=bearer(owner)).status_code
        == 409
    )
    assert app.delete("/api/owner/miners/laptop", headers=bearer(owner)).json() == {"revoked": True}
    assert app.get("/api/me", headers=bearer(issued["token"])).status_code == 401


def test_the_login_cookie_opens_pages(client: tuple[TestClient, str, str]) -> None:
    app, owner, _ = client
    assert app.post("/login", content="token=wrong", follow_redirects=False).status_code == 401
    response = app.post("/login", content=f"token={owner}", follow_redirects=False)
    assert response.status_code == 303
    assert "httponly" in response.headers["set-cookie"].lower()
    assert "samesite=strict" in response.headers["set-cookie"].lower()
    page = app.get("/owner")
    assert page.status_code == 200 and "Run the full test" in page.text
    spec_page = app.get("/spec/pdf-toolkit")
    assert spec_page.status_code == 200
    assert "How the tool fits together" in spec_page.text
    assert "One editor for one document at a time." in spec_page.text
    app.post("/logout")
    assert app.get("/", follow_redirects=False).status_code == 303


def test_the_pages_show_why_a_rounds_merge_stopped(settings: Settings) -> None:
    store = Store(settings.db)
    ops = Operations(settings, store)
    worker = Worker(settings, store, ops)
    context = AppContext(settings, store, Auth(store, settings.owner_token_file), ops, worker)
    app = TestClient(create_app(context))
    app.post("/login", content=f"token={read_owner_token(settings.owner_token_file)}")
    reason = "pdf-toolkit: round 3 merged nothing: the check of submission 7 did not run"
    assert reason not in app.get("/").text
    worker.machine.merge_problems["pdf-toolkit"] = reason
    assert reason in app.get("/").text and reason in app.get("/owner").text


def test_a_page_answers_an_error_with_a_page_and_the_api_with_json(
    client: tuple[TestClient, str, str],
) -> None:
    app, _, miner = client
    for path in ("/submissions/999", "/submissions/abc", "/rounds/pdf-toolkit/abc", "/nowhere"):
        unsigned = app.get(path, follow_redirects=False)
        assert (unsigned.status_code, unsigned.headers["location"]) == (303, "/login"), path
    too_long = app.post("/login", content=b"token=" + b"x" * LOGIN_BYTES)
    assert too_long.status_code == 413 and "<h1>Something went wrong</h1>" in too_long.text
    assert "The request is too large" in too_long.text and "<nav" not in too_long.text
    assert app.get("/api/nowhere").json() == {"detail": "Not Found"}
    unknown = app.get("/api/submissions/999", headers=bearer(miner))
    assert (unknown.status_code, unknown.json()) == (404, {"error": "Unknown submission"})
    malformed = app.get("/api/rounds/pdf-toolkit/abc", headers=bearer(miner))
    assert malformed.status_code == 422 and "detail" in malformed.json()
    refused = app.get("/api/me")
    assert refused.json() == {"error": "A devsim token is required"}
    assert refused.headers["www-authenticate"].startswith("Bearer")

    app.post("/login", content=f"token={miner}")
    pages = (
        ("/submissions/999", "Unknown submission"),
        ("/rounds/pdf-toolkit/9", "Unknown round"),
        ("/?project=nope", "Unknown project"),
        ("/submissions/abc", NO_PAGE),
        ("/rounds/pdf-toolkit/abc", NO_PAGE),
        ("/nowhere", NO_PAGE),
    )
    for path, message in pages:
        page = app.get(path)
        assert page.status_code == 404, path
        assert page.headers["content-type"].startswith("text/html"), path
        assert page.headers["cache-control"] == "no-store", path
        assert "<h1>Page not found</h1>" in page.text and message in page.text, path
        assert '<a href="/spec/pdf-toolkit">' in page.text and "Back to Rounds" in page.text, path
    wrong_method = app.post("/spec/pdf-toolkit")
    assert wrong_method.status_code == 405 and "Method Not Allowed" in wrong_method.text
    assert "<h1>Something went wrong</h1>" in wrong_method.text


def test_the_owner_page_shows_what_is_queued_until_the_worker_has_ended_it(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = Store(settings.db)
    ops = Operations(settings, store)
    worker = Worker(settings, store, ops)
    context = AppContext(settings, store, Auth(store, settings.owner_token_file), ops, worker)
    app = TestClient(create_app(context))
    app.post("/login", content=f"token={read_owner_token(settings.owner_token_file)}")
    assert "is queued" not in app.get("/owner").text
    retire = "tools/pdf-toolkit/tests/e2e/old.spec.ts"
    updated = app.post("/owner/update", content=f"retire={retire}")
    assert updated.url.path == "/owner" and "An owner update is queued." in updated.text
    assert f"It deletes {retire}." in updated.text
    assert "Republishing the releases is queued." in app.post("/owner/republish").text

    during: list[bool] = []
    monkeypatch.setattr(ops, "owner_update", lambda: during.append(worker.pending("update")))
    monkeypatch.setattr(ops, "reconcile", lambda: [])
    assert worker._step() and during == [True], "the update is applied in the step that takes it"
    assert not worker.pending("update") and worker.pending("republish")
    page = app.get("/owner").text
    assert "An owner update is queued." not in page and "The last owner update ended" in page
    assert "Republishing the releases is queued." in page
    assert worker._job() == "republish" and not worker.pending("republish")
    page = app.get("/owner").text
    assert "is queued" not in page and "The last queued republish ended" in page

    def fails() -> None:
        raise RuntimeError("no disk")

    monkeypatch.setattr(ops, "owner_update", fails)
    worker.submit("update")
    with pytest.raises(RuntimeError):
        worker._step()
    assert not worker.pending("update"), "an update that failed has ended too"


def test_the_republish_a_start_makes_is_not_shown_as_one_the_owner_queued(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = Store(settings.db)
    ops = Operations(settings, store)
    worker = Worker(settings, store, ops)
    context = AppContext(settings, store, Auth(store, settings.owner_token_file), ops, worker)
    app = TestClient(create_app(context))
    app.post("/login", content=f"token={read_owner_token(settings.owner_token_file)}")
    reconciled: list[bool] = []
    monkeypatch.setattr(ops, "reconcile", lambda: reconciled.append(True))
    monkeypatch.setattr(worker.thread, "start", lambda: None)
    monkeypatch.setattr(worker.clock, "start", lambda: None)
    worker.start()
    assert not worker.pending("republish") and "is queued" not in app.get("/owner").text
    assert worker._job() is not None and reconciled == [True], "the start still republishes"
    assert not worker.pending("republish") and "republish" not in worker.ended
    assert "The last queued republish ended" not in app.get("/owner").text
    assert "Republishing the releases is queued." in app.post("/owner/republish").text


def test_git_reads_with_basic_auth_and_hides_miner_refs(
    client: tuple[TestClient, str, str],
) -> None:
    app, owner, miner = client
    basic = {"Authorization": "Basic " + base64.b64encode(f"x:{miner}".encode()).decode()}
    response = app.get("/git/repo.git/info/refs?service=git-upload-pack", headers=basic)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/x-git-upload-pack-advertisement"
    assert b"refs/heads/staging" in response.content
    pushing = app.get("/git/repo.git/info/refs?service=git-receive-pack", headers=bearer(owner))
    assert pushing.status_code == 403


def test_tokens_never_look_like_a_command_line_flag() -> None:
    tokens = [new_token() for _ in range(200)]
    assert all(len(t) == 64 and t.isalnum() and not t.startswith("-") for t in tokens)


def test_rounds_are_found_by_project_and_number_and_submissions_name_them(
    client: tuple[TestClient, str, str], settings: Settings
) -> None:
    app, owner, miner = client
    store = Store(settings.db)
    times = ("2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00")
    store.open_round("audio-editor", "a" * 40, *times)
    second = store.open_round("pdf-toolkit", "b" * 40, *times)
    store.add_submission(second, "pc", "pdf-toolkit", "c" * 40, "tree", times[0])
    found = app.get("/api/rounds/pdf-toolkit/1", headers=bearer(owner)).json()
    assert (found["id"], found["number"], found["project"]) == (second, 1, "pdf-toolkit")
    assert [(s["round"], s["round_id"]) for s in found["submissions"]] == [(1, second)]
    assert app.get("/api/rounds/pdf-toolkit/2", headers=bearer(owner)).status_code == 404
    assert app.get("/api/rounds/shared/1", headers=bearer(owner)).status_code == 404
    [mine] = app.get("/api/me", headers=bearer(miner)).json()["submissions"]
    assert (mine["round"], mine["round_project"]) == (1, "pdf-toolkit")
    page = app.get("/rounds/pdf-toolkit/1", headers=bearer(owner))
    assert page.status_code == 200 and "<h1>Round 1 of pdf-toolkit</h1>" in page.text


def test_a_body_longer_than_its_limit_is_refused_before_it_is_parsed(
    client: tuple[TestClient, str, str],
) -> None:
    app, owner, miner = client
    assert app.post("/login", content=b"token=" + b"x" * LOGIN_BYTES).status_code == 413

    def unannounced() -> Iterator[bytes]:
        yield b"token="
        for _ in range(8):
            yield b"x" * 1024

    assert app.post("/login", content=unannounced()).status_code == 413, "a chunked body too"
    fields = "&".join(f"field{number}=1" for number in range(FORM_FIELDS + 1))
    assert app.post("/login", content=fields).status_code == 400
    long_name = json.dumps({"name": "x" * FORM_BYTES})
    refused = app.post("/api/owner/miners", content=long_name, headers=bearer(owner))
    assert refused.status_code == 413
    assert app.post("/api/owner/miners", content="[]", headers=bearer(owner)).status_code == 422
    push = app.post(
        "/git/repo.git/git-receive-pack", content=b"0" * (9 * 1024 * 1024), headers=bearer(miner)
    )
    assert push.status_code == 413, "longer than the repository lets a push be"


def test_a_post_that_rides_on_the_cookie_from_another_sites_page_is_refused(
    client: tuple[TestClient, str, str],
) -> None:
    app, owner, _ = client
    revoke = "/owner/miners/pc/revoke"
    elsewhere = (
        {"Sec-Fetch-Site": "same-site"},
        {"Sec-Fetch-Site": "cross-site", "Origin": "http://testserver"},
        {"Origin": "https://tools.example"},
        {"Origin": "null"},
    )
    for headers in elsewhere:
        assert app.post("/login", content=f"token={owner}", headers=headers).status_code == 200
        refused = app.post(revoke, headers=headers, follow_redirects=False)
        assert (refused.status_code, refused.json()) == (
            403,
            {"error": "This request came from another site"},
        ), headers
        assert refused.headers["x-content-type-options"] == "nosniff"
        api = app.post("/api/owner/rounds/close", headers=headers)
        assert api.status_code == 403, "the API takes the cookie too"
        with_key = app.post("/api/owner/rounds/close", headers=headers | bearer(owner))
        assert with_key.status_code == 200, "a key in the request is not the browser's doing"
    here = (
        {"Sec-Fetch-Site": "same-origin", "Origin": "null"},
        {"Sec-Fetch-Site": "none"},
        {"Origin": "http://testserver"},
        {"Origin": "http://127.0.0.1:8180"},
        {},
    )
    for headers in here:
        allowed = app.post(revoke, headers=headers, follow_redirects=False)
        assert allowed.status_code == 303, headers


def test_every_answer_carries_the_security_headers_and_pages_are_not_stored(
    client: tuple[TestClient, str, str],
) -> None:
    app, owner, _ = client
    for response in (app.get("/login"), app.get("/api/info", headers=bearer(owner))):
        policy = response.headers["content-security-policy"]
        assert policy.startswith("default-src 'none'") and "frame-ancestors 'none'" in policy
        assert "form-action 'self'" in policy and "script-src" not in policy
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "same-origin"
    assert app.get("/login").headers["cache-control"] == "no-store"
    app.post("/login", content=f"token={owner}")
    issued = app.post("/owner/miners", content="name=laptop")
    assert issued.status_code == 200 and issued.headers["cache-control"] == "no-store"
    assert "cache-control" not in app.get("/api/info", headers=bearer(owner)).headers


def test_a_session_ends_on_the_server_after_the_cookies_lifetime(
    client: tuple[TestClient, str, str], settings: Settings
) -> None:
    app, owner, _ = client
    response = app.post("/login", content=f"token={owner}", follow_redirects=False)
    assert f"max-age={SESSION_SECONDS}" in response.headers["set-cookie"].lower()
    assert app.get("/owner").status_code == 200
    store = Store(settings.db)
    session = app.cookies["devsim_session"]
    [stored] = store._all("SELECT id FROM sessions")
    assert stored["id"] != session, "a copy of the database holds no usable session"
    assert store.session_token(stored["id"]) is None
    old = datetime.now(UTC) - timedelta(seconds=SESSION_SECONDS + 60)
    store._run("UPDATE sessions SET created_at = ?", old.isoformat(timespec="seconds"))
    assert app.get("/owner", follow_redirects=False).status_code == 303, "though the cookie is sent"


def test_over_https_the_cookie_belongs_to_this_host_alone(settings: Settings) -> None:
    public = replace(settings, public_url="https://sim.example")
    store = Store(public.db)
    auth = Auth(store, public.owner_token_file, session_cookie(public.secure_cookies))
    context = AppContext(public, store, auth, Operations(public, store))
    app = TestClient(create_app(context), base_url="https://sim.example")
    owner = read_owner_token(public.owner_token_file)
    response = app.post("/login", content=f"token={owner}", follow_redirects=False)
    cookie = response.headers["set-cookie"].lower()
    assert cookie.startswith("__host-devsim_session=")
    assert "secure" in cookie and "path=/" in cookie and "domain" not in cookie
    assert app.get("/owner").status_code == 200
    cleared = app.post("/logout", follow_redirects=False).headers["set-cookie"].lower()
    assert cleared.startswith('__host-devsim_session="";') and "secure" in cleared
    assert "path=/" in cleared
    assert app.get("/owner", follow_redirects=False).status_code == 303


def test_owner_actions_that_wait_for_something_run_off_the_event_loop(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = Store(settings.db)
    ops = Operations(settings, store)
    drafts = Drafts(settings.source, settings.cache)
    auth = Auth(store, settings.owner_token_file)
    app = TestClient(create_app(AppContext(settings, store, auth, ops, None, drafts)))
    app.post("/login", content=f"token={read_owner_token(settings.owner_token_file)}")
    on_loop: list[bool] = []

    def note() -> None:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            on_loop.append(False)
        else:
            on_loop.append(True)

    class SlowReleases(FakeReleases):
        def state(self) -> dict[str, Any]:
            note()
            return super().state()

    ops.publisher.api = SlowReleases([], [])
    assert app.post("/owner/miners", content="name=laptop").status_code == 200
    assert app.post("/owner/miners", content="name=laptop").status_code == 409
    monkeypatch.setattr(Drafts, "save_file", lambda self, draft, path, text: note())
    monkeypatch.setattr(Drafts, "delete", lambda self, draft: note())
    draft = drafts.create("pdf-toolkit", "feature", "Add a thing", "Please add a thing")
    for action in ("file", "delete"):
        saved = app.post(
            f"/owner/drafts/{draft.id}/{action}", content="path=a&text=b", follow_redirects=False
        )
        assert saved.status_code == 303
    made = app.post(
        "/owner/drafts",
        content="project=pdf-toolkit&title=Another&request=Please",
        follow_redirects=False,
    )
    assert made.status_code == 303 and len(drafts.all()) == 2
    assert on_loop == [False, False, False, False]


def test_the_pages_show_why_publishing_failed_until_it_succeeds(
    client: tuple[TestClient, str, str], settings: Settings
) -> None:
    app, owner, _ = client
    ops = app.app.state.context.ops  # type: ignore[attr-defined]

    class Unreadable(FakeReleases):
        def state(self) -> dict[str, Any]:
            raise KeyError("environments")

    ops.publisher.api = Unreadable([], [])
    assert ops.reconcile() == []
    reason = "Publishing failed and is tried again: KeyError: 'environments'"
    app.post("/login", content=f"token={owner}")
    assert html.escape(reason) in app.get("/").text
    ops.publisher.api = FakeReleases([], [])
    assert ops.reconcile() == [] and reason not in app.get("/").text


def test_a_submission_is_given_with_what_the_winner_check_found(
    settings: Settings, tmp_path: Path
) -> None:
    store = Store(settings.db)
    context = AppContext(
        settings, store, Auth(store, settings.owner_token_file), Operations(settings, store)
    )
    miner = issue_miner_token(store, "pc")
    app = TestClient(create_app(context))
    round_id = store.open_round(
        "pdf-toolkit", "b" * 40, "2026-01-01T00:00:00", "2026-01-01T01:00:00"
    )
    first = store.add_submission(round_id, "pc", "pdf-toolkit", "c" * 40, "d" * 40, "2026-01-01")
    assert app.get(f"/api/submissions/{first}", headers=bearer(miner)).json()["winner"] is None
    verdict = {"status": "failed", "issues": [{"severity": "medium", "kind": "does not work",
                                              "detail": 'save: button "Save PDF"'}]}  # fmt: skip
    report = tmp_path / "winner.json"
    report.write_text(json.dumps(verdict))
    store.update_submission(first, winner_status="failed", winner_report=str(report))
    found = app.get(f"/api/submissions/{first}", headers=bearer(miner)).json()
    assert found["winner"] == verdict and found["submission"]["winner_status"] == "failed"
