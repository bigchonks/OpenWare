from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from harness.tests.model_stub import Step, serving
from openware_coordinator.audit_model import load
from openware_harness.model import store

ADMIN = {"authorization": "Bearer secret"}
KEY = "sk-test-0123456789abcdef"


@pytest.mark.loop
def test_the_owner_sets_checks_and_removes_the_ai_model(tmp_path: Path) -> None:
    loop = Loop(tmp_path, ["Alice"])

    def shown() -> dict[str, Any]:
        found: dict[str, Any] = loop.http.get("/v1/dashboard", headers=ADMIN).json()["audit_model"]
        return found

    assert not shown()["configured"]
    with serving() as stub:
        stub.script = [Step(text="OK"), Step(status=401, error="invalid x-api-key")]
        body = {"api": "anthropic", "url": stub.url, "model": "claude-test", "api_key": KEY}
        assert loop.http.post("/v1/admin/audit-model", json=body).status_code == 401
        saved = loop.http.post("/v1/admin/audit-model", json=body, headers=ADMIN)
        assert saved.status_code == 200 and saved.json()["key_ending"] == "cdef"
        assert stub.seen[0].body["messages"][0]["content"] == store.CHECK_PROMPT
        refused = loop.http.post(
            "/v1/admin/audit-model", json=body | {"model": "other"}, headers=ADMIN
        )
    assert refused.status_code == 409 and "nothing was saved" in refused.json()["detail"]
    assert shown() | {"url": ""} == {
        "configured": True,
        "api": "anthropic",
        "url": "",
        "model": "claude-test",
        "settings": {},
        "key_set": True,
        "key_ending": "cdef",
    }
    assert load(loop.coordinator.settings).api == "anthropic"
    removed = loop.http.post("/v1/admin/audit-model/remove", headers=ADMIN)
    assert removed.status_code == 200 and not shown()["configured"]
    assert not load(loop.coordinator.settings).configured


@pytest.mark.loop
def test_the_admin_token_alone_signs_the_owner_in(tmp_path: Path) -> None:
    loop = Loop(tmp_path, ["Alice"])
    assert loop.http.get("/v1/admin/session").status_code == 401
    without = loop.http.get("/v1/admin/session", headers=ADMIN)
    assert without.json() == {"release_token": None}
    assert without.headers["cache-control"] == "no-store"

    settings = loop.coordinator.settings
    loop.coordinator.settings = replace(settings, release_token="release")
    signed_in = loop.http.get("/v1/admin/session", headers=ADMIN)
    assert signed_in.json() == {"release_token": "release"}
