import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from harness.tests.model_stub import Step, serving
from openware_coordinator import staging_review
from openware_coordinator.audit_model import model_file
from openware_coordinator.models import Submission
from openware_coordinator.staging_review import (
    INTERFACE,
    OWNER_APP,
    UNCHANGED,
    StagingReviewWorker,
    promotion_ahead,
)
from openware_harness.config import HarnessConfig
from openware_harness.git import run_git
from openware_harness.local.winner import Issue
from openware_harness.model import client, store
from openware_harness.model.config import ModelConfig
from openware_harness.review import BROKE_REVIEW, ISSUE_KIND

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
def test_a_winner_with_a_high_finding_is_penalised_and_a_medium_one_merges_after_it(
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
        assert len(stub.seen) == 3, "nobody has tested what comes after the winner"
        loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", split_criteria)])
        following = loop.close_round()
    assert len(stub.seen) == 6
    assert stub.seen[0].body["messages"][0]["content"].startswith("SECURITY REVIEW")

    winner, runner_up = f"{number}-pdf-toolkit-{alice}", f"{following}-pdf-toolkit-{bob}"
    body = round_record(loop, number)
    assert body["merged"] == {}
    assert round_record(loop, following)["merged"] == {"pdf-toolkit": runner_up}
    [refused] = body["refused_merges"]
    assert refused["submission_id"] == winner and refused["severity"] == "high"
    assert f"high: {ISSUE_KIND}: tools/pdf-toolkit/a.ts: sends the file away" in refused["reason"]
    assert refused["penalty"] == loop.coordinator.scoring().winner_check.penalty["high"]

    reviews = loop.http.get("/v1/dashboard", headers=ADMIN).json()["audits"]
    shown = {r["submission_id"]: (r["severity"], r["merged"]) for r in reviews}
    assert shown == {winner: ("high", False), runner_up: ("medium", True)}


@pytest.mark.loop
@pytest.mark.parametrize("answers_others", [True, False])
def test_a_model_that_fails_on_one_change_only_does_not_stop_the_project(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, answers_others: bool
) -> None:
    monkeypatch.setattr(client, "RETRY_WAITS", (0, 0))
    loop = Loop(tmp_path, ["Alice", "Bob"])
    loop.worker.tick()
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    merge = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
    loop.submit("Alice", [loop.bundle("Alice", "pdf-toolkit", "merge", merge)])
    split = ["pdf.split.extract", "pdf.split.every-page"]
    loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", split)])
    refused = Step(status=400, text="refused by the content filter")
    clean = Step(text=json.dumps({"findings": []}))
    with serving() as stub:
        stub.script = [refused] * 2 + ([clean] * 6 if answers_others else [refused] * 20)
        use_model(loop, stub.url)
        number = loop.close_round()
        loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", split)])
        following = loop.close_round()
    body = round_record(loop, number)
    winner, runner_up = f"{number}-pdf-toolkit-{alice}", f"{following}-pdf-toolkit-{bob}"
    merged = round_record(loop, following)["merged"]
    assert body["merged"] == {}
    assert merged == ({"pdf-toolkit": runner_up} if answers_others else {})
    assert [r["submission_id"] for r in body["refused_merges"]] == [winner]
    assert "penalty" not in body["refused_merges"][0], "nothing was found against it"
    with loop.coordinator.sessions() as session:
        passed_over = session.get(Submission, winner)
        assert passed_over is not None
        assert passed_over.status == ("failed" if answers_others else "expired")


class FakeReleases:
    def __init__(self, staging: list[dict[str, Any]], production: list[dict[str, Any]]) -> None:
        self.staging, self.production = staging, production
        self.schedule = {"enabled": True, "hours_utc": [9]}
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
            "schedule": self.schedule,
        }

    def review(self, tool: str, build: str, review: dict[str, Any]) -> dict[str, Any]:
        self.sent[(tool, build)] = review
        return {"review": review}


def at(hour: int, minute: int = 0, day: int = 5) -> Any:
    return lambda: datetime(2026, 11, day, hour, minute, tzinfo=UTC)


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
    worker = StagingReviewWorker(loop.coordinator, releases, at(8))  # type: ignore[arg-type]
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
    worker.clock = at(8, day=6)
    worker.last.path.unlink()
    assert worker.step() == 0, "a model that cannot be reached sends nothing"
    assert worker.step() == 0, "and is not asked again at once"


def test_a_review_is_due_in_the_twelve_hours_before_a_scheduled_promotion() -> None:
    schedule = {"enabled": True, "hours_utc": [9]}
    named = {hour: promotion_ahead(schedule, at(hour, 59)()) for hour in range(24)}
    assert [hour for hour, name in named.items() if name] == [*range(9), 21, 22, 23]
    assert promotion_ahead(schedule, at(8)()) == named[8] == "2026-11-05T09:00:00+00:00"
    assert promotion_ahead(schedule, at(23)()) == "2026-11-06T09:00:00+00:00"
    twice = {"enabled": True, "hours_utc": [0, 9]}
    assert promotion_ahead(twice, at(23)()) == "2026-11-06T00:00:00+00:00", "the next one"
    assert promotion_ahead(schedule | {"enabled": False}, at(8)()) is None


class App:
    """A tool on main whose commits the staging review reads, with a model that records requests."""

    def __init__(self, tmp_path: Path) -> None:
        self.loop = Loop(tmp_path, [])
        self.clone = tmp_path / "clone"
        run_git(tmp_path, "clone", "--quiet", str(self.loop.bare), "clone")
        self.production = tool("pdf-toolkit", self.loop.main(), "0" * 32)
        self.releases = FakeReleases([self.production], [self.production])
        self.builds = 0
        self.worker = StagingReviewWorker(self.loop.coordinator, self.releases)  # type: ignore[arg-type]

    def merge(self, **files: str) -> str:
        for name, text in files.items():
            path = self.clone / f"tools/pdf-toolkit/src/{name}.ts"
            path.write_text(text)
        run_git(self.clone, "add", "-A")
        run_git(self.clone, "commit", "--quiet", "-m", "change")
        run_git(self.clone, "push", "--quiet", "origin", "HEAD:main")
        self.builds += 1
        commit = self.loop.main()
        self.releases.staging = [tool("pdf-toolkit", commit, f"{self.builds:032x}")]
        return commit

    def review(self, stub: Any, day: int, *steps: Step) -> tuple[dict[str, Any] | None, str]:
        """The daily review: what it sent for staging's build, and all the model was asked."""
        before = len(stub.seen)
        stub.script = [Step()] * before + list(steps)
        self.worker.clock = at(8, day=day)
        self.worker.step()
        sent = self.releases.sent.get(("pdf-toolkit", self.releases.staging[0]["build"]))
        asked = [
            step.body["messages"][0]["content"].split("Change:")[1] for step in stub.seen[before:]
        ]
        return sent, "".join(asked)


@pytest.mark.loop
def test_staging_is_read_once_a_day_and_only_what_changed_since(tmp_path: Path) -> None:
    app = App(tmp_path)
    clean = [Step(text=json.dumps({"findings": []}))] * 3
    with serving() as stub:
        use_model(app.loop, stub.url)
        for n in range(5):
            app.merge(one=f"export const one = {n};\n", two="export const two = 2;\n")
            app.worker.clock = at(12 + n)
            assert app.worker.step() == 0
        assert stub.seen == [], "merges during the day ask the model nothing"

        first, asked = app.review(stub, 6, *clean)
        assert first is not None and first["verdict"] == "passed"
        assert "one.ts" in asked and "two.ts" in asked and len(stub.seen) == 3
        app.merge(three="export const three = 3;\n")
        app.worker.clock = at(8, 30, day=6)
        assert app.worker.step() == 0 and len(stub.seen) == 3, "a later build waits for tomorrow"

        app.worker = StagingReviewWorker(app.loop.coordinator, app.releases)  # type: ignore[arg-type]
        _, asked = app.review(stub, 7, *clean)
        assert "three.ts" in asked and "one.ts" not in asked and "two.ts" not in asked
        app.releases.staging = [app.releases.staging[0] | {"build": "f" * 32}]
        same, asked = app.review(stub, 8)
        assert same is not None and (same["verdict"], same["note"], asked) == (
            "passed",
            UNCHANGED,
            "",
        )


@pytest.mark.loop
def test_a_serious_finding_stays_until_its_file_is_read_whole_and_clean(tmp_path: Path) -> None:
    app = App(tmp_path)
    clean = [Step(text=json.dumps({"findings": []}))] * 3
    bad = {"severity": "critical", "file": "src/one.ts:1", "summary": "sends files away"}
    with serving() as stub:
        use_model(app.loop, stub.url)
        app.merge(one="export const one = send();\n", two="export const two = 2;\n")
        found_bad = [Step(text=json.dumps({"findings": [bad]}))] * 3
        held, _ = app.review(stub, 6, *found_bad)
        assert held is not None and held["verdict"] == "held"
        assert held["findings"][0]["file"] == "tools/pdf-toolkit/src/one.ts"

        app.releases.staging = [app.releases.staging[0] | {"build": "f" * 32}]
        still, asked = app.review(stub, 7)
        assert still is not None and (still["verdict"], asked) == ("held", "")

        app.merge(one="export const one = send();\n// tidied\n")
        _, asked = app.review(stub, 8, *found_bad)
        assert "+export const one = send();" in asked, "the old line is shown as a change still"
        assert "two.ts" not in asked

        app.merge(one="export const one = 1;\n")
        fixed, _ = app.review(stub, 9, *clean)
        assert fixed is not None and (fixed["verdict"], fixed["findings"]) == ("passed", [])


@pytest.mark.loop
def test_code_the_model_could_not_read_is_read_again_and_an_earlier_review_is_taken_over(
    tmp_path: Path,
) -> None:
    app = App(tmp_path)
    clean = [Step(text=json.dumps({"findings": []}))] * 3
    with serving() as stub:
        use_model(app.loop, stub.url)
        app.merge(one="export const one = 1;\n", two="export const two = 2;\n")
        held, _ = app.review(stub, 6, *[Step(text="APPROVED")] * 3, *clean)
        assert held is not None and held["findings"][0]["summary"] == BROKE_REVIEW
        app.merge(two="export const two = 3;\n")
        _, asked = app.review(stub, 7, *clean)
        assert "one.ts" in asked and "two.ts" in asked, "nothing counts as read before"

        app.worker.last.path.unlink()
        app.worker.clock = at(12, day=7)
        app.worker.step()
        app.merge(three="export const three = 3;\n")
        _, asked = app.review(stub, 8, *clean)
        assert "three.ts" in asked and "one.ts" not in asked, "the stored review was taken over"


@pytest.mark.loop
def test_a_control_that_stopped_working_holds_the_tool_until_staging_works_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = App(tmp_path)
    before = app.production["commit"]
    asked: list[tuple[str, str, str | None]] = []
    problems = [Issue("medium", "stopped working", "edit.undo: Ctrl+Z [webkit]")]

    def check(config: HarnessConfig, project: str, commit: str | None) -> list[Issue]:
        asked.append((config.main_ref, project, commit))
        return problems

    monkeypatch.setattr(staging_review, "interface_problems", check)
    clean = [Step(text=json.dumps({"findings": []}))] * 3
    with serving() as stub:
        use_model(app.loop, stub.url)
        broken = app.merge(one="export const one = 1;\n")
        held, _ = app.review(stub, 6, *clean)
        assert held is not None and (held["verdict"], held["severity"]) == ("held", "medium")
        assert [f["file"] for f in held["findings"]] == [INTERFACE]
        problems = [Issue("low", "accessibility", "label at input")]
        fixed = app.merge(one="export const one = 2;\n")
        passed, _ = app.review(stub, 7, *clean)
    assert passed is not None and passed["verdict"] == "passed", "only a note is left"
    assert len(passed["findings"]) == 1, "and nothing of the day before"
    assert asked == [(broken, "pdf-toolkit", before), (fixed, "pdf-toolkit", before)]
