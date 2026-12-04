import json
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from openware_coordinator.audit import (
    DIFF_LIMIT,
    RETRY_SECONDS,
    RUNS,
    UNREACHABLE,
    AuditWorker,
    audit_diff,
    diff_parts,
)
from openware_coordinator.models import Audit
from openware_harness.model.client import Reply
from openware_shared.errors import ErrorCode, HarnessError


class ScriptedChat:
    """Answers each audit run with the next scripted reply."""

    def __init__(self, *replies: Any) -> None:
        self.replies = [r if isinstance(r, str) else json.dumps(r) for r in replies]

    def complete(self, messages: list[dict[str, Any]], tools: Any = None) -> Reply:
        assert messages[0]["content"].startswith("SECURITY AUDIT")
        return Reply(text=self.replies.pop(0), tool_calls=(), message={})


class UnreachableChat:
    def complete(self, messages: list[dict[str, Any]], tools: Any = None) -> Reply:
        raise HarnessError(ErrorCode.VALIDATOR_MODEL, "Model request failed: connection reset")


def finding(severity: str) -> dict[str, list[dict[str, str]]]:
    return {"findings": [{"severity": severity, "file": "a.ts", "summary": f"{severity} issue"}]}


def test_the_severity_is_the_median_of_the_runs() -> None:
    outcome = audit_diff(ScriptedChat(finding("high"), {"findings": []}, finding("low")), "+x", "")
    assert outcome["severity"] == "low"
    assert outcome["findings"] == finding("low")["findings"]

    outcome = audit_diff(ScriptedChat(finding("critical"), finding("high"), "not json"), "+x", "")
    assert outcome["severity"] == "critical"
    assert len(outcome["runs"]) == 3 and "invalid" in outcome["runs"][2]


def test_an_audit_with_no_valid_reply_fails() -> None:
    with pytest.raises(ValueError):
        audit_diff(ScriptedChat("x", "y", "z"), "+x", "")


class MarkerChat:
    """Reports a finding for every request whose diff holds the marker."""

    MARKER = "eval(input)"

    def complete(self, messages: list[dict[str, Any]], tools: Any = None) -> Reply:
        found = finding("high") if self.MARKER in messages[0]["content"] else {"findings": []}
        return Reply(text=json.dumps(found), tool_calls=(), message={})


def added_file(path: str, lines: list[str]) -> str:
    body = "".join(f"+{line}\n" for line in lines)
    return (
        f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n"
        f"@@ -0,0 +1,{len(lines)} @@\n{body}"
    )


def test_a_diff_longer_than_one_request_is_audited_to_its_end() -> None:
    padding = added_file("tools/pdf/aaa/fixture.txt", ["harmless"] * 30_000)
    diff = padding + added_file("tools/pdf/src/run.ts", [MarkerChat.MARKER])
    assert len(padding) > 2 * DIFF_LIMIT
    parts = diff_parts(diff)
    assert len(parts) == 3 and all(len(part) <= DIFF_LIMIT for part in parts)
    assert all(part.startswith("diff --git a/tools/pdf/aaa/fixture.txt") for part in parts)
    assert sum(part.count("+harmless\n") for part in parts) == 30_000

    outcome = audit_diff(MarkerChat(), diff, "")
    assert outcome["severity"] == "high"
    assert outcome["findings"] == finding("high")["findings"]
    assert [run["part"] for run in outcome["runs"]] == [n for n in (1, 2, 3) for _ in range(RUNS)]
    assert all(run["parts"] == 3 for run in outcome["runs"])

    with pytest.raises(ValueError):
        audit_diff(ScriptedChat(*[{"findings": []}] * RUNS, "x", "y", "z"), diff, "")


def test_a_single_line_longer_than_one_request_is_cut() -> None:
    parts = diff_parts(added_file("tools/pdf/min.js", ["z" * (2 * DIFF_LIMIT)]))
    assert len(parts) > 2 and all(len(part) <= DIFF_LIMIT for part in parts)
    assert all(part.startswith("diff --git a/tools/pdf/min.js") for part in parts)
    assert sum(part.count("z") for part in parts) == 2 * DIFF_LIMIT
    assert diff_parts("+x") == ["+x"]


@pytest.mark.loop
def test_merges_are_audited_after_merging_and_reported_to_the_owner(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    loop = Loop(tmp_path, ["Alice", "Bob"])
    loop.worker.tick()
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "split",
                ["pdf.split.extract", "pdf.split.every-page"],
            )
        ],
    )
    loop.close_round()

    def audits() -> list[dict[str, Any]]:
        headers = {"authorization": "Bearer secret"}
        found: list[dict[str, Any]] = loop.http.get("/v1/dashboard", headers=headers).json()[
            "audits"
        ]
        return found

    worker = AuditWorker(loop.coordinator)
    worker.chat = lambda: None  # type: ignore[method-assign]
    assert (worker.step(), worker.step()) == (0, 0)
    waiting = [r for r in caplog.records if "wait for their audit" in r.getMessage()]
    assert len(waiting) == 1, "a merge that waits for a model is reported once"
    worker.chat = UnreachableChat  # type: ignore[method-assign]
    assert worker.step() == 1
    [audit] = audits()
    assert audit["status"] == "error" and "Model request failed" in audit["message"]
    assert worker.step() == 0, "the model is not asked again at once"

    with loop.coordinator.sessions.begin() as session:
        row = session.get(Audit, audit["submission_id"])
        assert row is not None
        row.created_at -= timedelta(seconds=RETRY_SECONDS)
    worker.chat = lambda: ScriptedChat(finding("high"), finding("high"), {"findings": []})  # type: ignore[method-assign]
    assert worker.step() == 1
    assert worker.step() == 0

    [audit] = audits()
    assert (audit["status"], audit["severity"], audit["project"]) == ("done", "high", "pdf-toolkit")
    assert audit["message"] == ""
    fetched: list[str] = []
    get = loop.coordinator.blobs.get

    def counting(sha256: str) -> bytes | None:
        fetched.append(sha256)
        return get(sha256)

    monkeypatch.setattr(loop.coordinator.blobs, "get", counting)
    dashboard = loop.http.get("/v1/dashboard", headers={"authorization": "Bearer secret"}).json()
    assert dashboard["merges"][0]["signals"]["security"] == 0.75
    assert dashboard["merges"][0]["files"] and fetched == [], "a merged bundle is read once"


def test_only_audits_that_could_not_reach_the_model_run_again() -> None:
    for message in ("Model request failed: timed out", "Model returned 503: busy", "Model returned 429: slow down"):  # fmt: skip
        assert UNREACHABLE.match(str(HarnessError(ErrorCode.VALIDATOR_MODEL, message)))
    for error in (
        HarnessError(ErrorCode.VALIDATOR_MODEL, "Model returned 400: context too long"),
        HarnessError(ErrorCode.VALIDATOR_MODEL, "Unexpected model reply: {}"),
        ValueError("The audit returned no valid JSON"),
    ):
        assert not UNREACHABLE.match(str(error))
