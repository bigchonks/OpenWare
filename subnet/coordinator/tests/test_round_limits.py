"""What a round takes in: the newest submission of a miner to a project, within the project's places."""

from dataclasses import replace
from pathlib import Path

import pytest
from sqlalchemy import select

from coordinator.tests.loop_fixture import Loop
from openware_coordinator.models import Evaluation, Submission, Upload
from openware_shared.rounds import UploadSettings

pytestmark = pytest.mark.loop

MERGE = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]
ROTATE = ["pdf.rotate.selected", "pdf.rotate.all"]


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    """After a round that Alice won, with the work of Bob and Carol carried over."""
    lp = Loop(tmp_path, ["Alice", "Bob", "Carol"])
    lp.worker.tick()
    for miner, feature, meets in (
        ("Alice", "merge", MERGE), ("Bob", "split", SPLIT), ("Carol", "rotate", ROTATE)
    ):  # fmt: skip
        lp.submit(miner, [lp.bundle(miner, "pdf-toolkit", feature, meets)])
    lp.close_round()
    assert {m: of(lp, 1, m).status for m in ("Alice", "Bob", "Carol")} == {
        "Alice": "merged", "Bob": "active", "Carol": "active",
    }  # fmt: skip
    return lp


def of(loop: Loop, number: int, miner: str) -> Submission:
    with loop.coordinator.sessions() as session:
        found = session.get_one(
            Submission, f"{number}-pdf-toolkit-{loop.miner_keys[miner].hotkey_ss58}"
        )
        session.expunge(found)
        return found


def competed(loop: Loop, number: int) -> set[str]:
    with loop.coordinator.sessions() as session:
        rows = session.scalars(select(Evaluation.submission_id).where(Evaluation.round == number))
        return set(rows)


def places(loop: Loop, monkeypatch: pytest.MonkeyPatch, count: int) -> None:
    settings = replace(loop.coordinator.rounds(), uploads=UploadSettings(1024, 2, count))
    monkeypatch.setattr(loop.coordinator, "rounds", lambda commit=None: settings)


def test_a_new_submission_replaces_the_miners_earlier_one(loop: Loop) -> None:
    loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", SPLIT, seed="better")])
    loop.close_round()
    old, new, carol = of(loop, 1, "Bob"), of(loop, 2, "Bob"), of(loop, 1, "Carol")
    assert (old.status, old.carry_left) == ("expired", 0)
    assert old.message == "Replaced by the miner's submission of round 2"
    assert competed(loop, 2) == {new.id, carol.id}


def test_without_a_place_the_work_carried_over_waits_and_uses_up_the_round(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    places(loop, monkeypatch, 1)
    with loop.coordinator.sessions.begin() as session:
        session.get_one(Submission, of(loop, 1, "Carol").id).claim = 0.99
    bob, carol = of(loop, 1, "Bob"), of(loop, 1, "Carol")
    loop.close_round()
    assert competed(loop, 2) == {carol.id}, "the best of them has the place"
    waited = of(loop, 1, "Bob")
    assert (waited.status, waited.carry_left) == ("active", bob.carry_left - 1)


def test_new_work_goes_before_work_carried_over(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    places(loop, monkeypatch, 1)
    with loop.coordinator.sessions.begin() as session:
        session.get_one(Submission, of(loop, 1, "Carol").id).carry_left = 1
    loop.submit("Alice", [loop.bundle("Alice", "pdf-toolkit", "split", SPLIT)])
    loop.close_round()
    assert competed(loop, 2) == {of(loop, 2, "Alice").id}
    assert of(loop, 1, "Carol").status == "expired", "that was its last round"


def test_a_round_taken_in_twice_takes_in_the_same(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    places(loop, monkeypatch, 1)
    number = loop.reveal_round()
    loop.worker.tick_clock()
    first = loop.worker._take_in(number)
    left = [of(loop, 1, miner).carry_left for miner in ("Bob", "Carol")]
    assert loop.worker._take_in(number) == first and len(first[1]) == 1
    assert [of(loop, 1, miner).carry_left for miner in ("Bob", "Carol")] == left


def test_uploads_that_became_no_submission_are_deleted(loop: Loop) -> None:
    for seed in ("first", "second"):
        loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", SPLIT, seed=seed)])
    loop.pending = loop.pending[-1:]
    with loop.coordinator.sessions() as session:
        before = list(session.scalars(select(Upload.blob_sha256).where(Upload.round == 2)))
    assert len(before) == 2
    loop.close_round()
    kept = of(loop, 2, "Bob").blob_sha256
    with loop.coordinator.sessions() as session:
        assert list(session.scalars(select(Upload.blob_sha256).where(Upload.round == 2))) == [kept]
    for digest in before:
        assert (loop.coordinator.blobs.get(digest) is not None) == (digest == kept)
