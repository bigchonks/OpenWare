"""Answers that never change are made once and sent as they were made."""

import json
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from openware_coordinator import published
from openware_coordinator.ledger_store import append
from openware_coordinator.models import LedgerRow
from openware_coordinator.published import KeptAnswers, LedgerText
from openware_coordinator.repo import main_commit
from openware_harness.git import run_git


def control(loop: Loop, number: int) -> None:
    with loop.coordinator.sessions.begin() as session:
        append(session, loop.coordinator.keys, "control", 0, {"action": "pause", "target": number})


@pytest.mark.loop
def test_the_ledger_is_read_once_and_every_page_is_right(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    loop = Loop(tmp_path, [])
    read: list[int] = []
    records = published.records

    def counting(session: Any, after: int, limit: int) -> Any:
        read.append(after)
        return records(session, after, limit)

    monkeypatch.setattr(published, "records", counting)
    monkeypatch.setattr(published, "READ_AT_ONCE", 3)

    def page(**params: int) -> tuple[list[int], str]:
        response = loop.http.get("/v1/ledger", params=params)
        return [r["seq"] for r in response.json()], response.headers["cache-control"]

    assert page() == ([], "no-cache")
    for number in range(7):
        control(loop, number)
    assert page() == (list(range(7)), "no-cache")
    assert read == [-1, 2, 5]
    assert page(after=1, limit=3) == ([2, 3, 4], published_forever())
    assert page(after=5, limit=3) == ([6], "no-cache") and page(after=99)[0] == []
    assert page(after=-50, limit=2)[0] == [0, 1]
    assert read == [-1, 2, 5], "nothing is read twice"
    control(loop, 7)
    assert page(after=6)[0] == [7] and read == [-1, 2, 5, 6]
    with loop.coordinator.sessions() as session:
        stored = [r.to_json() for r in records(session, limit=100)]
    assert loop.http.get("/v1/ledger").json() == stored


def published_forever() -> str:
    from openware_coordinator.api import FOREVER  # noqa: PLC0415

    return FOREVER


@pytest.mark.loop
def test_a_restored_ledger_replaces_the_one_in_memory(tmp_path: Path) -> None:
    loop = Loop(tmp_path, [])
    for number in range(4):
        control(loop, number)
    text = LedgerText(loop.coordinator.sessions)
    assert len(text.page(-1, 100)) == 4
    with loop.coordinator.sessions.begin() as session:
        for row in session.query(LedgerRow).filter(LedgerRow.seq >= 2):
            session.delete(row)
    assert len(text.page(-1, 100)) == 2
    for number in (12, 13):
        control(loop, number)
    targets = [json.loads(r)["body"]["target"] for r in text.page(-1, 100)]
    assert targets == [0, 1, 12, 13]


def test_an_answer_is_made_once_while_it_is_kept() -> None:
    made: list[int] = []
    kept = KeptAnswers(count=2)

    def answer(key: int) -> bytes:
        return kept.get(key, lambda: made.append(key) or [key])

    assert [answer(k) for k in (1, 1, 2, 1, 3)] == [b"[1]", b"[1]", b"[2]", b"[1]", b"[3]"]
    assert made == [1, 2, 3]
    answer(1)
    answer(2)
    assert made == [1, 2, 3, 2], "the one asked for longest ago goes first"


def test_main_is_read_from_its_file_and_from_git_once_packed(tmp_path: Path) -> None:
    run_git(tmp_path, "init", "--quiet", "-b", "main", "work")
    work = tmp_path / "work"
    run_git(work, "commit", "--quiet", "--allow-empty", "-m", "one")
    run_git(tmp_path, "clone", "--quiet", "--bare", "work", "main.git")
    bare = tmp_path / "main.git"
    first = main_commit(bare)
    assert first == run_git(work, "rev-parse", "HEAD").strip()
    run_git(work, "commit", "--quiet", "--allow-empty", "-m", "two")
    run_git(work, "push", "--quiet", str(bare), "HEAD:main")
    assert main_commit(bare) == run_git(work, "rev-parse", "HEAD").strip() != first
    run_git(bare, "pack-refs", "--all")
    assert not (bare / "refs/heads/main").exists()
    assert main_commit(bare) == run_git(work, "rev-parse", "HEAD").strip()
