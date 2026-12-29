from pathlib import Path
from typing import Any

import httpx
import pytest

from miner.tests.test_miner_patch import clone, work
from openware_miner import cli
from openware_miner.merge import AdminClient, MergeError, outcome_lines, owner_merge
from openware_miner.patch import Change, project_change

__all__ = ["clone"]

MERGED = {
    "id": 4,
    "project": "pdf-toolkit",
    "status": "merged",
    "recorded": True,
    "message": "",
    "commit": "c" * 40,
    "criteria": ["pdf.merge.add"],
    "bugs": ["pdf.merge.bug-order"],
    "reopened_criteria": [],
    "reopened_bugs": ["pdf.split.bug-empty"],
}


class FakeAdmin:
    """Answers the status of merge 4 with each of `states` in turn, the last one for good."""

    def __init__(self, states: list[dict[str, Any] | MergeError]) -> None:
        self.states = states
        self.posted: list[dict[str, Any]] = []

    def request(self, method: str, path: str, data: Any = None) -> Any:
        if method == "POST":
            assert path == "/v1/admin/merges"
            self.posted.append(data)
            return {"id": 4}
        assert path == "/v1/admin/merges/4"
        found = self.states[0] if len(self.states) == 1 else self.states.pop(0)
        if isinstance(found, MergeError):
            raise found
        return found


CHANGE = Change({"project": "pdf-toolkit", "base_commit": "b" * 40}, "the patch", "tools/x", [])


def waited(admin: FakeAdmin, wait_seconds: float = 60) -> tuple[dict[str, Any], list[str]]:
    said: list[str] = []
    now = [0.0]

    def sleep(seconds: float) -> None:
        now[0] += seconds

    state = owner_merge(admin, CHANGE, "why", wait_seconds, said.append, sleep, lambda: now[0])
    return state, said


def test_the_change_is_queued_and_each_stage_is_said_once_until_the_merge_is_recorded() -> None:
    running = MERGED | {"status": "running", "recorded": False, "commit": None}
    on_main = MERGED | {"recorded": False}
    unreachable = MergeError("Cannot reach the coordinator", unreachable=True)
    admin = FakeAdmin([running, running, unreachable, on_main, on_main, MERGED])

    state, said = waited(admin)

    assert admin.posted == [
        {"project": "pdf-toolkit", "base_commit": "b" * 40, "patch": "the patch", "reason": "why"}
    ]
    assert state == MERGED
    assert said == [
        "Owner merge 4: The coordinator is checking that the change is in scope, applies and builds",
        "Owner merge 4: Cannot reach the coordinator; asking again",
        f"Owner merge 4: On main as {'c' * 40}; waiting for what main's validation tests say of it",
    ]
    assert outcome_lines(state) == [
        f"Merged pdf-toolkit into main as {'c' * 40}",
        "  Criteria met: pdf.merge.add",
        "  Bugs fixed: pdf.merge.bug-order",
        "  Bugs open again: pdf.split.bug-empty",
    ]


def test_a_refusal_ends_the_wait_and_a_merge_that_never_ends_is_given_up_on() -> None:
    refused = MERGED | {"status": "refused", "recorded": False, "message": "MINER_SCOPE: docs/a"}
    state, _ = waited(FakeAdmin([refused]))
    assert outcome_lines(state) == ["Refused: MINER_SCOPE: docs/a"]

    with pytest.raises(MergeError, match="has not ended after 1 minutes"):
        waited(FakeAdmin([MERGED | {"status": "queued", "recorded": False}]), wait_seconds=60)
    with pytest.raises(MergeError, match="401: Admin token required"):
        waited(FakeAdmin([MergeError("401: Admin token required")]))


def test_the_admin_client_sends_the_token_and_reads_refusals() -> None:
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.method == "POST":
            return httpx.Response(409, json={"detail": "x is not a project"})
        return httpx.Response(200, json={"id": 1})

    client = AdminClient("http://coordinator.test/", "secret")
    client.http = httpx.Client(
        base_url=client.url, headers=client.http.headers, transport=httpx.MockTransport(answer)
    )
    assert client.request("GET", "/v1/admin/merges/1") == {"id": 1}
    assert seen[0].headers["authorization"] == "Bearer secret"
    with pytest.raises(MergeError, match="409: x is not a project") as refused:
        client.request("POST", "/v1/admin/merges", {"project": "x"})
    assert not refused.value.unreachable

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    client.http = httpx.Client(base_url=client.url, transport=httpx.MockTransport(down))
    with pytest.raises(MergeError, match=r"Cannot reach http://coordinator\.test") as failed:
        client.request("GET", "/v1/admin/merges/1")
    assert failed.value.unreachable


def test_merge_sends_the_patch_submit_would_and_needs_the_admin_token(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    work(clone)
    admins: list[FakeAdmin] = []

    def admin(url: str, token: str) -> FakeAdmin:
        assert (url, token) == ("http://coordinator.test", "secret")
        admins.append(FakeAdmin([MERGED]))
        return admins[-1]

    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli, "AdminClient", admin)
    monkeypatch.delenv("OPENWARE_ADMIN_TOKEN", raising=False)
    arguments = ["merge", "--project", "pdf-toolkit", "--repo", str(clone)]
    arguments += ["--coordinator", "http://coordinator.test", "--reason", "foundation"]
    with pytest.raises(SystemExit, match="OPENWARE_ADMIN_TOKEN"):
        cli.main(arguments)

    monkeypatch.setenv("OPENWARE_ADMIN_TOKEN", "secret")
    assert cli.main(arguments) == 0

    sent = project_change(clone, "origin/main", "pdf-toolkit")
    assert admins[0].posted == [sent.manifest | {"patch": sent.patch, "reason": "foundation"}]
    output = capsys.readouterr()
    assert f"Merged pdf-toolkit into main as {'c' * 40}" in output.out
    assert "docs/notes.md" in output.err and "are not part of the merge" in output.err


def test_merge_reports_a_refusal_and_a_project_the_repository_lacks(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    work(clone)
    refused = MERGED | {"status": "refused", "message": "MINER_BUILD: build failed"}
    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setattr(cli, "AdminClient", lambda url, token: FakeAdmin([refused]))
    monkeypatch.setenv("OPENWARE_ADMIN_TOKEN", "secret")
    arguments = ["merge", "--repo", str(clone), "--coordinator", "http://coordinator.test"]

    assert cli.main([*arguments, "--project", "pdf-toolkit"]) == 1
    assert "Refused: MINER_BUILD: build failed" in capsys.readouterr().err
    assert cli.main([*arguments, "--project", "unknown"]) == 1
    assert "Not merged: unknown is no project of this repository" in capsys.readouterr().err


def test_the_count_command_sends_the_tests_that_passed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    sent: list[Any] = []

    def request(_: cli.AdminClient, method: str, path: str, data: Any = None) -> Any:
        sent.append((method, path, data))
        return {"criteria": ["audio.import.wav"], "bugs": []}

    monkeypatch.setattr(cli, "load_local_env", lambda: None)
    monkeypatch.setenv("OPENWARE_ADMIN_TOKEN", "secret")
    monkeypatch.setattr(cli.AdminClient, "request", request)
    outcomes = tmp_path / "outcomes.txt"
    outcomes.write_text("passed   audio.import.wav\nfailed   audio.export.mp3\nnot a line of it\n")
    arguments = ["count", "--project", "audio", "--outcomes", str(outcomes), "--reason", "sim"]
    assert cli.main([*arguments, "--coordinator", "http://coordinator.test"]) == 0
    body = {"project": "audio", "passing": ["audio.import.wav"], "reason": "sim"}
    assert sent == [("POST", "/v1/admin/count", body)]
    assert "1 criteria met" in capsys.readouterr().out
    outcomes.write_text("failed   audio.export.mp3\n")
    with pytest.raises(SystemExit, match="names no test that passed"):
        cli.main([*arguments, "--coordinator", "http://coordinator.test"])
