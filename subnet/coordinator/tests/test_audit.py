import json
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from suite_coordinator.audit import AuditWorker, audit_diff
from suite_harness.model.client import Reply


class ScriptedChat:
    """Answers each audit run with the next scripted reply."""

    def __init__(self, *replies: Any) -> None:
        self.replies = [r if isinstance(r, str) else json.dumps(r) for r in replies]

    def complete(self, messages: list[dict[str, Any]], tools: Any = None) -> Reply:
        assert messages[0]["content"].startswith("SECURITY AUDIT")
        return Reply(text=self.replies.pop(0), tool_calls=(), message={})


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


@pytest.mark.loop
def test_merges_are_audited_after_merging_and_reported_to_the_owner(tmp_path: Path) -> None:
    loop = Loop(tmp_path, ["Alice", "Bob"])
    loop.worker.tick()
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "split",
                ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
            )
        ],
    )
    loop.close_round()

    worker = AuditWorker(loop.coordinator)
    worker.chat = lambda: ScriptedChat(finding("high"), finding("high"), {"findings": []})  # type: ignore[method-assign]
    assert worker.step() == 1
    assert worker.step() == 0

    dashboard = loop.http.get("/v1/dashboard", headers={"authorization": "Bearer secret"}).json()
    [audit] = dashboard["audits"]
    assert (audit["status"], audit["severity"], audit["project"]) == ("done", "high", "pdf-toolkit")
    assert dashboard["merges"][0]["signals"]["security"] == 0.75
