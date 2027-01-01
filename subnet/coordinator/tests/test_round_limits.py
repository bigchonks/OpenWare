"""What a round takes in: what was submitted in it, and no copies of what the last one left."""

from pathlib import Path

import pytest
from sqlalchemy import select

from coordinator.tests.loop_fixture import Loop
from openware_coordinator.models import Submission, Upload

pytestmark = pytest.mark.loop

MERGE = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]
ROTATE = ["pdf.rotate.selected", "pdf.rotate.all"]


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    """After a round that Alice won, with the work of Bob and Carol never tested."""
    lp = Loop(tmp_path, ["Alice", "Bob", "Carol"])
    lp.worker.tick()
    for miner, feature, meets in (
        ("Alice", "merge", MERGE), ("Bob", "split", SPLIT), ("Carol", "rotate", ROTATE)
    ):  # fmt: skip
        lp.submit(miner, [lp.bundle(miner, "pdf-toolkit", feature, meets)])
    lp.close_round()
    assert {m: of(lp, 1, m).status for m in ("Alice", "Bob", "Carol")} == {
        "Alice": "merged", "Bob": "untested", "Carol": "untested",
    }  # fmt: skip
    return lp


def of(loop: Loop, number: int, miner: str) -> Submission:
    with loop.coordinator.sessions() as session:
        found = session.get_one(
            Submission, f"{number}-pdf-toolkit-{loop.miner_keys[miner].hotkey_ss58}"
        )
        session.expunge(found)
        return found


def test_a_copy_of_work_that_was_never_tested_is_worth_nothing(loop: Loop) -> None:
    """Everybody can read Bob's work once round 1 has closed, and he sends it again as well."""
    for miner in ("Carol", "Bob"):
        loop.submit(miner, [loop.bundle("Bob", "pdf-toolkit", "split", SPLIT)])
    loop.close_round()
    bob, carol = of(loop, 2, "Bob"), of(loop, 2, "Carol")
    assert (bob.status, carol.status) == ("merged", "expired") and carol.score == 0


def test_a_round_taken_in_twice_takes_in_the_same(loop: Loop) -> None:
    loop.submit("Bob", [loop.bundle("Bob", "pdf-toolkit", "split", SPLIT)])
    number = loop.reveal_round()
    loop.worker.tick_clock()
    first = loop.worker._take_in(number)
    assert first[1] == [of(loop, number, "Bob").id], "nothing of an earlier round"
    assert loop.worker._take_in(number) == first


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
