import base64

import pytest
from fastapi.testclient import TestClient

from suite_devsim.api import AppContext, create_app
from suite_devsim.auth import Auth, issue_miner_token, new_token, read_owner_token
from suite_devsim.settings import Settings
from suite_devsim.store import Store
from suite_devsim.worker import Operations
from suite_shared.devsim import load_devsim

JSON_ROUTES = [
    ("GET", "/api/info"),
    ("GET", "/api/rounds/current"),
    ("GET", "/api/rounds"),
    ("GET", "/api/rounds/pdf-toolkit/1"),
    ("GET", f"/api/bases/{'a' * 40}/results"),
    ("GET", "/api/spec/pdf-toolkit"),
    ("GET", "/api/submissions/1"),
    ("GET", "/api/submissions/1/diff"),
    ("GET", "/api/submissions/1/logs/lint"),
    ("GET", "/api/me"),
]
OWNER_ROUTES = [
    ("POST", "/api/owner/miners"),
    ("DELETE", "/api/owner/miners/pc"),
    ("POST", "/api/owner/rounds/close"),
    ("POST", "/api/owner/update"),
    ("POST", "/api/owner/promote"),
    ("GET", "/api/owner/promotions/1"),
    ("POST", "/api/owner/republish"),
]
PAGES = ["/", "/rounds/pdf-toolkit/1", "/submissions/1", "/spec/pdf-toolkit", "/owner"]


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


def test_every_route_refuses_no_key_and_wrong_keys(client: tuple[TestClient, str, str]) -> None:
    app, _, _ = client
    for method, path in JSON_ROUTES + OWNER_ROUTES:
        assert app.request(method, path).status_code == 401, path
        assert app.request(method, path, headers=bearer("wrong")).status_code == 401, path
    for path in PAGES:
        response = app.get(path, follow_redirects=False)
        assert (response.status_code, response.headers["location"]) == (303, "/login"), path
    git = app.get("/git/repo.git/info/refs?service=git-upload-pack")
    assert git.status_code == 401 and git.headers["www-authenticate"].startswith("Basic")


def test_owner_routes_refuse_miner_keys(client: tuple[TestClient, str, str]) -> None:
    app, _, miner = client
    for method, path in OWNER_ROUTES:
        assert app.request(method, path, headers=bearer(miner)).status_code == 403, path
    assert app.get("/owner", headers=bearer(miner), follow_redirects=False).status_code == 303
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
    assert page.status_code == 200 and "Promote staging to production" in page.text
    spec_page = app.get("/spec/pdf-toolkit")
    assert spec_page.status_code == 200
    assert "How the tool fits together" in spec_page.text
    assert "One editor for one document at a time." in spec_page.text
    app.post("/logout")
    assert app.get("/", follow_redirects=False).status_code == 303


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
