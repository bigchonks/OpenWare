import hashlib
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from openware_devsim.store import SESSION_SECONDS, Store


def test_sessions_end_when_a_miner_is_revoked(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.add_miner("pc", "hash-1")
    store.add_session("s1", "hash-1")
    assert store.miner_by_token("hash-1") == "pc"
    assert store.revoke_miner("pc")
    assert store.miner_by_token("hash-1") is None
    assert store.session_token("s1") is None
    assert not store.revoke_miner("pc")


def test_each_project_numbers_its_rounds_from_one_and_ids_count_across_them(
    tmp_path: Path,
) -> None:
    store = Store(tmp_path / "db.sqlite")
    times = ("2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00")
    assert store.open_round("pdf-toolkit", "b" * 40, *times) == 1
    assert store.open_round("audio-editor", "c" * 40, *times) == 2
    assert store.open_round("pdf-toolkit", "d" * 40, *times) == 3
    pdf = store.current_round("pdf-toolkit")
    assert (pdf["id"], pdf["number"]) == (3, 2)
    audio = store.current_round("audio-editor")
    assert (audio["id"], audio["number"], audio["base_commit"]) == (2, 1, "c" * 40)
    assert store.current_round("audio-editor-native") is None
    assert [r["number"] for r in store.rounds(project="pdf-toolkit")] == [2, 1]
    assert store.numbered_round("pdf-toolkit", 2) == pdf
    assert store.numbered_round("audio-editor", 2) is None
    assert store.last_base("audio-editor-native") is None


def test_a_database_from_before_project_rounds_gains_the_column_and_keeps_its_rounds(
    tmp_path: Path,
) -> None:
    path = tmp_path / "db.sqlite"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE rounds (number INTEGER PRIMARY KEY, base_commit TEXT NOT NULL, opens_at TEXT NOT NULL, closes_at TEXT NOT NULL, status TEXT NOT NULL, finished_at TEXT)"
    )
    old.execute("INSERT INTO rounds VALUES (7, 'shared', 'a', 'b', 'done', 'c')")
    old.commit()
    old.close()
    store = Store(path)
    assert (store.round(7)["project"], store.round(7)["number"]) == (None, 7)
    assert store.last_base("pdf-toolkit") == "shared"
    assert store.open_round("pdf-toolkit", "new", "a", "b") == 8
    assert store.round(8)["number"] == 1, "a project's first round is its round 1"
    assert store.last_base("pdf-toolkit") == "new"


def test_rounds_numbered_across_projects_are_numbered_again_within_each(tmp_path: Path) -> None:
    path = tmp_path / "db.sqlite"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE rounds (number INTEGER PRIMARY KEY, base_commit TEXT NOT NULL, opens_at TEXT NOT NULL, closes_at TEXT NOT NULL, status TEXT NOT NULL, finished_at TEXT, project TEXT)"
    )
    old.execute("CREATE INDEX rounds_project ON rounds (project, number)")
    old.execute(
        "CREATE TABLE submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, round INTEGER NOT NULL, miner TEXT NOT NULL, project TEXT NOT NULL, commit_sha TEXT NOT NULL, tree TEXT NOT NULL, pushed_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', code TEXT, value REAL NOT NULL DEFAULT 0, score REAL NOT NULL DEFAULT 0, changed_lines INTEGER NOT NULL DEFAULT 0, rank INTEGER, merged INTEGER NOT NULL DEFAULT 0, report_path TEXT, work_path TEXT, rebased_onto TEXT, attempts INTEGER NOT NULL DEFAULT 0)"
    )
    rows = [(206, None), (209, "pdf-toolkit"), (210, "audio-editor"), (212, "pdf-toolkit")]
    for number, project in rows:
        old.execute(
            "INSERT INTO rounds VALUES (?, 'b', 'a', 'c', 'done', NULL, ?)", (number, project)
        )
    old.execute(
        "INSERT INTO submissions (round, miner, project, commit_sha, tree, pushed_at) VALUES (206, 'pc', 'audio-editor', 'c1', 't', 'x')"
    )
    old.commit()
    old.close()
    store = Store(path)
    found = {r["id"]: (r["project"], r["number"]) for r in store.rounds()}
    assert found == {
        206: (None, 206),
        209: ("pdf-toolkit", 1),
        210: ("audio-editor", 1),
        212: ("pdf-toolkit", 2),
    }
    [submission] = store.miner_submissions("pc")
    assert (submission["round"], submission["round_number"], submission["round_project"]) == (
        206, 206, None,
    )  # fmt: skip
    assert store.open_round("pdf-toolkit", "b", "a", "c") == 213
    assert store.round(213)["number"] == 3
    assert Store(path).round(213)["number"] == 3, "opening the database again changes nothing"


def test_submissions_rank_and_twins(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.open_round(
        "pdf-toolkit", "b" * 40, "2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00"
    )
    first = store.add_submission(1, "a", "pdf-toolkit", "c1", "tree", "2026-01-01T00:10:00+00:00")
    second = store.add_submission(1, "b", "pdf-toolkit", "c2", "tree", "2026-01-01T00:20:00+00:00")
    assert store.next_queued(1)["id"] == first
    assert store.evaluated_twin(1, "tree", "pdf-toolkit") is None
    store.update_submission(first, status="scored", value=3.5, rank=1)
    assert store.evaluated_twin(1, "tree", "pdf-toolkit")["id"] == first
    assert [row["id"] for row in store.submissions(1)] == [first, second]
    with pytest.raises(ValueError, match="Unknown submission fields"):
        store.update_submission(first, miner="someone else")


def test_interrupted_promotions_fail_and_queued_ones_come_back(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    running, queued = store.add_promotion(), store.add_promotion()
    store.update_promotion(running, status="running")
    assert store.interrupted_promotions() == [queued]
    assert store.promotion(running)["status"] == "failed"


def test_published_builds_are_listed_newest_first(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.record_published("staging", "c1", {"pdf-toolkit": "b1"}, "r1")
    store.record_published("staging", "c2", {"pdf-toolkit": "b2"}, "r2")
    assert [row["build"] for row in store.published("staging")] == ["b2", "b1"]


def test_sessions_are_stored_under_a_hash_and_run_out(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.add_session("s1", "hash-1")
    assert store.session_token("s1") == "hash-1"
    [stored] = store._all("SELECT id FROM sessions")
    assert stored["id"] == hashlib.sha256(b"s1").hexdigest()
    assert store.session_token(stored["id"]) is None, "what the database holds opens nothing"

    old = datetime.now(UTC) - timedelta(seconds=SESSION_SECONDS + 60)
    stamp = old.isoformat(timespec="seconds")
    store._run("UPDATE sessions SET created_at = ?", stamp)
    assert store.session_token("s1") is None
    store._run(
        "INSERT INTO sessions (id, token_sha256, created_at) VALUES ('plain', 'hash-1', ?)", stamp
    )
    assert store.session_token("plain") is None, "a session from before ids were hashed"
    store.add_session("s2", "hash-1")
    assert len(store._all("SELECT id FROM sessions")) == 1, "the ones that ran out are forgotten"
    store.delete_session("s2")
    assert store.session_token("s2") is None


def test_a_merge_is_recorded_whole(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.open_round(
        "pdf-toolkit", "b" * 40, "2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00"
    )
    row = store.add_submission(1, "a", "pdf-toolkit", "c1", "tree", "2026-01-01T00:10:00+00:00")
    store.add_merge(1, "pdf-toolkit", row, "before", "after")
    assert store.submission(row)["merged"] == 1
    assert [merge["staging_after"] for merge in store.merges(1)] == ["after"]
