from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from suite_releaser.client import ReleaseApi, ReleaseApiError
from suite_shared.ledger import Record

pytestmark = pytest.mark.loop

HEADERS = {"authorization": "Bearer secret"}
RELEASE = {
    "id": "20261105T090000Z-0a1b2c3d",
    "created_at": "2026-11-05T09:00:00.000Z",
    "commit": "a" * 40,
    "origin": "promotion",
    "from": "20261105T080000Z-00000000",
    "tools": [
        {"id": "demo", "name": "Demo", "build": "b" * 32, "commit": "a" * 40, "project": "demo"}
    ],
}


class StubApi(ReleaseApi):
    def __init__(self) -> None:
        self.calls: list[tuple[str, Any]] = []

    def state(self) -> dict[str, Any]:
        environment = {"current": RELEASE, "history": [RELEASE["id"]]}
        return {
            "environments": {"staging": environment, "production": environment},
            "schedule": {"enabled": True, "hours_utc": [9]},
            "last_promoted": RELEASE["from"],
            "disabled_tools": [],
        }

    def promote(self) -> dict[str, Any]:
        self.calls.append(("promote", None))
        return {"release": RELEASE, "promoted": True}

    def rollback(self, environment: str, release: str | None = None) -> dict[str, Any]:
        if environment == "nowhere":
            raise ReleaseApiError(404, "Unknown environment")
        self.calls.append(("rollback", (environment, release)))
        return {"release": RELEASE}

    def set_schedule(self, enabled: bool, hours_utc: list[int]) -> dict[str, Any]:
        self.calls.append(("schedule", (enabled, hours_utc)))
        return {"schedule": {"enabled": enabled, "hours_utc": hours_utc}}


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    return Loop(tmp_path, ["Alice"])


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch) -> StubApi:
    stub = StubApi()
    monkeypatch.setattr("suite_coordinator.api.release_api", lambda _coordinator: stub)
    monkeypatch.setattr("suite_coordinator.releases.release_api", lambda _coordinator: stub)
    return stub


def control_actions(loop: Loop) -> list[dict[str, Any]]:
    records = [Record.from_json(r) for r in loop.http.get("/v1/ledger").json()]
    return [record.body for record in records if record.kind == "control"]


def test_dashboard_says_when_releases_are_not_connected(loop: Loop) -> None:
    dashboard = loop.http.get("/v1/dashboard", headers=HEADERS).json()
    assert dashboard["releases"]["status"] == "not_connected"
    response = loop.http.post("/v1/admin/releases/promote", json={"reason": "x"}, headers=HEADERS)
    assert response.status_code == 503


def test_release_controls_reach_the_platform_and_the_ledger(loop: Loop, api: StubApi) -> None:
    dashboard = loop.http.get("/v1/dashboard", headers=HEADERS).json()
    production = dashboard["releases"]["environments"]["production"]
    assert production["current"]["id"] == RELEASE["id"]
    assert production["current"]["tools"] == [
        {"id": "demo", "name": "Demo", "build": "b" * 32, "commit": "a" * 40}
    ]

    assert loop.http.post("/v1/admin/releases/promote", json={"reason": "x"}).status_code == 401
    promoted = loop.http.post(
        "/v1/admin/releases/promote", json={"reason": "daily"}, headers=HEADERS
    )
    assert promoted.status_code == 200 and promoted.json()["promoted"] is True
    rolled = loop.http.post(
        "/v1/admin/releases/rollback",
        json={"environment": "production", "reason": "broken export"},
        headers=HEADERS,
    )
    assert rolled.status_code == 200
    refused = loop.http.post(
        "/v1/admin/releases/rollback",
        json={"environment": "nowhere", "reason": "x"},
        headers=HEADERS,
    )
    assert refused.status_code == 404
    schedule = loop.http.post(
        "/v1/admin/releases/schedule",
        json={"enabled": True, "hours_utc": [6, 18], "reason": "twice a day"},
        headers=HEADERS,
    )
    assert schedule.status_code == 200

    assert api.calls == [
        ("promote", None),
        ("rollback", ("production", None)),
        ("schedule", (True, [6, 18])),
    ]
    actions = [(entry["action"], entry["reason"]) for entry in control_actions(loop)]
    assert actions == [
        ("promote", "daily"),
        ("rollback", "broken export"),
        ("schedule", "twice a day"),
    ]
