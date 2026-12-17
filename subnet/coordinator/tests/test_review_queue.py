import json
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from harness.tests.model_stub import Step, serving
from openware_coordinator.audit_model import model_file
from openware_coordinator.staging_review import OWNER_APP, UNCHANGED, StagingReviewWorker
from openware_harness.model import store
from openware_harness.model.config import ModelConfig
from openware_harness.review import ISSUE_KIND

ADMIN = {"authorization": "Bearer secret"}
BUILD = "a" * 32


def found(severity: str, summary: str) -> Step:
    reply = {
        "findings": [{"severity": severity, "file": "tools/pdf-toolkit/a.ts", "summary": summary}]
    }
    return Step(text=json.dumps(reply))


def use_model(loop: Loop, url: str) -> None:
    config = ModelConfig(api="openai", url=f"{url}/v1", name="reviewer")
    store.save(model_file(loop.coordinator.settings), config)


def round_record(loop: Loop, number: int) -> dict[str, Any]:
    records = loop.http.get("/v1/ledger").json()
    record: dict[str, Any] = next(
        r for r in records if r["kind"] == "round" and r["round"] == number
    )
    return record["body"]


@pytest.mark.loop
def test_a_winner_with_a_high_finding_is_penalised_and_a_medium_one_still_merges(
    tmp_path: Path,
) -> None:
    loop = Loop(tmp_path, ["Alice", "Bob"])
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.worker.tick()
    merge_criteria = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
    loop.submit("Alice", [loop.bundle("Alice", "pdf-toolkit", "merge", merge_criteria)])
    split_criteria = ["pdf.split.extract", "pdf.split.every-page"]
    loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", split_criteria)])
    with serving() as stub:
        stub.script = [found("high", "sends the file away")] * 3
        stub.script += [found("medium", "no size limit")] * 3
        use_model(loop, stub.url)
        number = loop.close_round()
    assert len(stub.seen) == 6
    assert stub.seen[0].body["messages"][0]["content"].startswith("SECURITY REVIEW")

    winner, runner_up = f"{number}-pdf-toolkit-{alice}", f"{number}-pdf-toolkit-{bob}"
    body = round_record(loop, number)
    assert body["merged"] == {"pdf-toolkit": runner_up}
    [refused] = body["refused_merges"]
    assert refused["submission_id"] == winner and refused["severity"] == "high"
    assert f"high: {ISSUE_KIND}: tools/pdf-toolkit/a.ts: sends the file away" in refused["reason"]
    assert refused["penalty"] == loop.coordinator.scoring().winner_check.penalty["high"]

    reviews = loop.http.get("/v1/dashboard", headers=ADMIN).json()["audits"]
    shown = {r["submission_id"]: (r["severity"], r["merged"]) for r in reviews}
    assert shown == {winner: ("high", False), runner_up: ("medium", True)}


class FakeReleases:
    def __init__(self, staging: list[dict[str, Any]], production: list[dict[str, Any]]) -> None:
        self.staging, self.production = staging, production
        self.sent: dict[tuple[str, str], dict[str, Any]] = {}

    def state(self) -> dict[str, Any]:
        changed = {
            tool["id"]: self.sent.get((tool["id"], tool["build"]))
            for tool in self.staging
            if tool not in self.production
        }
        return {
            "environments": {
                "staging": {"current": {"tools": self.staging}},
                "production": {"current": {"tools": self.production}},
            },
            "reviews": changed,
        }

    def review(self, tool: str, build: str, review: dict[str, Any]) -> dict[str, Any]:
        self.sent[(tool, build)] = review
        return {"review": review}


def tool(name: str, commit: str, build: str = BUILD) -> dict[str, Any]:
    return {"id": name, "project": "pdf-toolkit", "build": build, "commit": commit}


@pytest.mark.loop
def test_staging_builds_new_to_production_are_reviewed_and_held_on_a_high_finding(
    tmp_path: Path,
) -> None:
    loop = Loop(tmp_path, ["Alice"])
    before = loop.main()
    loop.worker.tick()
    split_criteria = ["pdf.split.extract", "pdf.split.every-page"]
    loop.submit("Alice", [loop.bundle("Alice", "pdf-toolkit", "split", split_criteria)])
    loop.close_round()
    after = loop.main()
    assert after != before

    releases = FakeReleases(
        [tool("pdf-toolkit", after), tool("openware", after), tool("pdf-viewer", before, "b" * 32)],
        [tool("pdf-toolkit", before, "c" * 32), tool("pdf-viewer", before, "d" * 32)],
    )
    worker = StagingReviewWorker(loop.coordinator, releases)  # type: ignore[arg-type]
    assert worker.step() == 0, "nothing is sent without a model"
    with serving() as stub:
        stub.script = [found("critical", "runs remote code")] * 3
        use_model(loop, stub.url)
        assert worker.step() == 3
        closed = stub.url
    held = releases.sent[("pdf-toolkit", BUILD)]
    assert (held["verdict"], held["severity"]) == ("held", "critical")
    assert (held["from_commit"], held["commit"], held["model"]) == (before, after, "reviewer")
    assert "tools/pdf-toolkit/" in stub.seen[0].body["messages"][0]["content"]
    assert releases.sent[("openware", BUILD)] | {"commit": ""} == {
        "verdict": "passed", "severity": "none", "findings": [], "commit": "",
        "from_commit": None, "model": "reviewer", "note": OWNER_APP,
    }  # fmt: skip
    unchanged = releases.sent[("pdf-viewer", "b" * 32)]
    assert (unchanged["verdict"], unchanged["note"]) == ("passed", UNCHANGED)
    assert len(stub.seen) == 3, "only a tool whose own files changed is sent to the model"

    releases.staging[0] = tool("pdf-toolkit", after, "e" * 32)
    use_model(loop, closed)
    assert worker.step() == 0, "a model that cannot be reached sends nothing"
    assert worker.step() == 0, "and is not asked again at once"
