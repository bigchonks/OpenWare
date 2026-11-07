from pathlib import Path

import pytest

from suite_devsim.store import Store


def test_sessions_end_when_a_miner_is_revoked(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.add_miner("pc", "hash-1")
    store.add_session("s1", "hash-1")
    assert store.miner_by_token("hash-1") == "pc"
    assert store.revoke_miner("pc")
    assert store.miner_by_token("hash-1") is None
    assert store.session_token("s1") is None
    assert not store.revoke_miner("pc")


def test_submissions_rank_and_twins(tmp_path: Path) -> None:
    store = Store(tmp_path / "db.sqlite")
    store.open_round(1, "b" * 40, "2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00")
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
