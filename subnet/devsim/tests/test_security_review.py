"""The AI security review in the owner's checks: the last step of the winner check, and the model
the owner sets on the owner page."""

import json
import socket
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from devsim.tests.test_project_bases import (
    PDF,
    WHOLE,
    Staging,
    _evaluator,
    _interface_runs,
    _submission,
)
from harness.tests.model_stub import Step, serving
from openware_devsim import gitrepo, pages
from openware_devsim.api import AppContext, create_app
from openware_devsim.auth import Auth, read_owner_token
from openware_devsim.merge import Merger
from openware_devsim.rounds import Outcome
from openware_devsim.security import NO_MODEL, NOT_REACHED, load_model, model_file
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations
from openware_harness.git import run_git
from openware_harness.model import store as model_store
from openware_harness.model.config import ModelConfig
from openware_harness.review import RUBRIC

AUDIO = "audio-editor"
CHANGED = "tools/pdf-toolkit/src/feature.ts"
KEY = "sk-test-0123456789abcdef"
INFO = {"projects": [PDF], "git_url": "", "version": "0", "round_minutes": 60}


def found(*severities: str, file: str = CHANGED) -> Step:
    """One review run's reply, with a finding of each severity."""
    findings = [{"severity": s, "file": file, "summary": f"a {s} problem"} for s in severities]
    return Step(text=json.dumps({"findings": findings}))


def use_model(settings: Settings, url: str) -> None:
    model_store.save(model_file(settings), ModelConfig(api="openai", url=url, name="reviewer"))


def closed_port() -> str:
    """An address where nothing answers."""
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        return f"http://127.0.0.1:{free.getsockname()[1]}"


@pytest.fixture
def winner(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Store, Merger, dict[str, Any]]:
    """A checked submission whose interface check passes, and the merge that runs its winner
    check with the security review."""
    store = Store(settings.db)
    ops = Operations(settings, store)
    row = _submission(ops, store, settings, Staging(settings, tmp_path), tmp_path)
    _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": WHOLE})

    def recheck(_row: dict[str, Any], _head: str) -> Outcome:
        raise AssertionError("staging has not moved")

    evaluator = _evaluator(ops, settings, tmp_path)
    merger = Merger(settings.repo, settings.cache, recheck, ops.unaffected, evaluator.winner)
    return store, merger, row


def checked(store: Store, row: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """The submission after its winner check, and the check's report."""
    after = store.submission(row["id"])
    assert after is not None
    return after, json.loads(Path(after["winner_report"]).read_text())


def test_a_high_finding_fails_the_winner_check_with_the_high_penalty(
    winner: tuple[Store, Merger, dict[str, Any]], settings: Settings
) -> None:
    store, merger, row = winner
    head = gitrepo.head(settings.repo, "staging")
    with serving() as stub:
        stub.script = [found("high", "low")] * 3
        use_model(settings, stub.url)
        assert merger.merge(store, row["round"], PDF, [row]) is None
    prompt = stub.seen[0].body["messages"][0]["content"]
    rubric = run_git(settings.repo, "show", f"{head}:{RUBRIC}")
    assert len(stub.seen) == 3 and f"+++ b/{CHANGED}" in prompt and rubric in prompt
    assert gitrepo.head(settings.repo, "staging") == head, "not merged"
    after, report = checked(store, row)
    assert (after["winner_status"], after["winner_severity"], after["penalty"]) == (
        "failed",
        "high",
        1.0,
    )
    assert after["score"] == round(row["score"] - 1.0, 4)
    assert report["issues"] == [
        {"severity": "high", "kind": "security review", "detail": f"{CHANGED}: a high problem"}
    ]
    assert report["security_review"]["status"] == "failed"
    assert report["security_review"]["model"] == "reviewer"


def test_medium_and_low_findings_merge_and_are_shown_with_the_winner_check(
    winner: tuple[Store, Merger, dict[str, Any]], settings: Settings
) -> None:
    store, merger, row = winner
    with serving() as stub:
        stub.script = [found("low", "medium")] * 3
        use_model(settings, stub.url)
        assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    after, report = checked(store, row)
    assert (after["winner_status"], after["penalty"]) == ("passed", 0)
    assert [f["severity"] for f in report["security_review"]["findings"]] == ["low", "medium"]
    page = pages.submission_page(INFO, after, {}, "", {}, None, pages.OWNER, report)
    assert "<h2>Security review findings</h2>" in page
    assert page.index("a medium problem") < page.index("a low problem"), "worst first"
    assert "Reviewed by reviewer. No high or critical finding. Lesser findings: 2." in page


def test_without_a_model_the_winner_check_skips_the_review_and_says_so(
    winner: tuple[Store, Merger, dict[str, Any]],
) -> None:
    store, merger, row = winner
    assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    after, report = checked(store, row)
    assert after["winner_status"] == "passed"
    assert report["security_review"] == {"status": "skipped", "reason": NO_MODEL}
    page = pages.submission_page(INFO, after, {}, "", {}, None, pages.OWNER, report)
    assert (
        '<dt>Security review</dt><dd><span class="muted">Not reviewed: no AI model is set.' in page
    )


def test_a_winner_that_fails_the_rest_of_the_check_is_not_reviewed(
    winner: tuple[Store, Merger, dict[str, Any]],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store, merger, row = winner
    _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": replace(WHOLE, timed_out=True)})  # fmt: skip
    with serving() as stub:
        use_model(settings, stub.url)
        assert merger.merge(store, row["round"], PDF, [row]) is None
    assert stub.seen == [], "the model is not asked"
    after, report = checked(store, row)
    assert (after["winner_status"], after["winner_severity"]) == ("failed", "medium")
    assert report["security_review"] == {"status": "skipped", "reason": NOT_REACHED}


@pytest.mark.parametrize("answer", ["unreachable", "no valid reply"])
def test_a_review_that_cannot_run_is_a_winner_check_that_could_not_run(
    winner: tuple[Store, Merger, dict[str, Any]], settings: Settings, answer: str
) -> None:
    store, merger, row = winner
    head = gitrepo.head(settings.repo, "staging")
    with serving() as stub:
        stub.script = [Step(text="I would rather not.")] * 3
        use_model(settings, closed_port() if answer == "unreachable" else stub.url)
        assert merger.merge(store, row["round"], PDF, [row, row]) is None
    assert gitrepo.head(settings.repo, "staging") == head
    after, report = checked(store, row)
    assert (after["winner_status"], after["penalty"]) == ("error", 0), "nobody is penalised"
    assert report["message"].startswith("The security review could not run: ")
    assert report["security_review"]["status"] == "error"


def owner_client(settings: Settings, store: Store) -> TestClient:
    context = AppContext(
        settings, store, Auth(store, settings.owner_token_file), Operations(settings, store)
    )
    token = read_owner_token(settings.owner_token_file)
    return TestClient(create_app(context), headers={"Authorization": f"Bearer {token}"})


@pytest.fixture
def owner(settings: Settings) -> TestClient:
    return owner_client(settings, Store(settings.db))


def test_the_owner_checks_saves_and_removes_the_model_and_the_key_is_never_shown(
    owner: TestClient, settings: Settings
) -> None:
    form = {"api": "anthropic", "model": "claude-test", "api_key": KEY, "settings": ""}
    with serving() as stub:
        stub.script = [
            Step(text="OK"),
            Step(status=401, error="invalid x-api-key"),
            Step(text="OK"),
        ]
        form |= {"url": stub.url, "settings": '{"temperature": 0}'}
        saved = owner.post("/owner/model", data=form, follow_redirects=False)
        assert (saved.status_code, saved.headers["location"]) == (303, "/owner")
        assert stub.seen[0].path == "/v1/messages"
        assert any(KEY in value for value in stub.seen[0].headers.values())
        assert stub.seen[0].body["messages"][0]["content"] == model_store.CHECK_PROMPT
        refused = owner.post("/owner/model", data=form | {"model": "other", "api_key": ""})
        assert refused.status_code == 409 and "nothing was saved" in refused.text
        assert 'value="other"' in refused.text, "what was sent is not typed again"
        kept = owner.post("/owner/model", data=form | {"api_key": ""}, follow_redirects=False)
        assert kept.status_code == 303
        assert any(KEY in value for value in stub.seen[2].headers.values()), "the saved key"
    model = load_model(settings)
    assert (model.name, model.api_key, model.settings) == ("claude-test", KEY, {"temperature": 0})
    moved = owner.post("/owner/model", data=form | {"url": "https://other.test", "api_key": ""})
    assert moved.status_code == 409 and "enter its API key again" in moved.text
    unparsed = owner.post("/owner/model", data=form | {"settings": "[1]"})
    assert unparsed.status_code == 409 and "must be a JSON object" in unparsed.text
    assert len(stub.seen) == 3, "a refused form sends nothing"
    page = owner.get("/owner").text
    assert "Saved, ending in <code>cdef</code>" in page and "claude-test" in page
    for text in (saved.text, refused.text, moved.text, unparsed.text, page):
        assert KEY not in text
    file = model_file(settings)
    assert file.parent == settings.data and file.stat().st_mode & 0o777 == 0o600

    removed = owner.post("/owner/model/remove", follow_redirects=False)
    assert removed.status_code == 303 and not file.exists()
    assert "No AI model is set, so winner checks are not reviewed." in (owner.get("/owner").text)
