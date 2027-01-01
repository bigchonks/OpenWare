"""The next round opens when the last one's work is nearly done, and testing always finishes."""

from datetime import timedelta
from pathlib import Path

import pytest
from sqlalchemy import select

from coordinator.tests.loop_fixture import Loop
from openware_coordinator.models import Report, Round

pytestmark = pytest.mark.loop

MERGE = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    lp = Loop(tmp_path, ["Alice", "Bob"])
    lp.worker.tick()
    return lp


def rounds(loop: Loop) -> dict[int, str]:
    with loop.coordinator.sessions() as session:
        return {row.number: row.status for row in session.scalars(select(Round))}


def pass_time(loop: Loop, minutes: float) -> None:
    loop.clock.advance(minutes * 60)
    loop.index_until(loop.clock.now)
    loop.worker.tick_clock()


def remember(loop: Loop, minutes: float) -> None:
    """Makes the round that just ended one whose testing and merging took that long."""
    with loop.coordinator.sessions.begin() as session:
        row = session.scalars(select(Round).where(Round.status == "finalized")).one()
        assert row.finalized_at is not None
        row.evaluation_started_at = row.finalized_at - timedelta(minutes=minutes)


def evaluating(loop: Loop, name: str, feature: str, meets: list[str]) -> int:
    """Submits and closes the round, whose testing has begun and not ended."""
    number = loop.current_round().number
    loop.submit(name, [loop.bundle(name, "pdf-toolkit", feature, meets)])
    loop.reveal_round()
    loop.worker.tick_clock()
    loop.worker.advance()
    return number


def test_no_round_opens_until_the_first_ones_testing_has_ended(loop: Loop) -> None:
    number = evaluating(loop, "Alice", "merge", MERGE)
    pass_time(loop, 30)
    assert rounds(loop) == {number: "evaluating"}, "nothing says yet how long it takes"
    current = loop.http.get("/v1/rounds/current").json()
    assert (current["number"], current["status"], current["next_opens_at"]) == (
        number, "evaluating", None,
    )  # fmt: skip
    loop.validate()
    loop.worker.tick()
    assert rounds(loop) == {number: "finalized", number + 1: "open"}


def test_the_next_round_opens_half_an_hour_before_testing_ends(loop: Loop) -> None:
    loop.submit("Alice", [loop.bundle("Alice", "pdf-toolkit", "merge", MERGE)])
    loop.close_round()
    remember(loop, 50)
    number = evaluating(loop, "Bob", "split", SPLIT)
    assert number + 1 not in rounds(loop), "50 minutes of work are left"
    assert loop.http.get("/v1/rounds/current").json()["next_opens_at"]
    pass_time(loop, 15)
    assert number + 1 not in rounds(loop)
    pass_time(loop, 6)
    assert rounds(loop)[number] == "evaluating" and rounds(loop)[number + 1] == "open"
    pass_time(loop, 61)
    pass_time(loop, 200)
    assert rounds(loop)[number + 1] == "closed"
    assert number + 2 not in rounds(loop), "one round at most waits for its tests"


def test_a_round_with_little_or_no_work_is_followed_at_once(loop: Loop) -> None:
    number = loop.current_round().number
    loop.reveal_round()
    loop.worker.tick_clock()
    assert rounds(loop) == {number: "closed", number + 1: "open"}


def test_testing_goes_on_as_long_as_reports_keep_coming(loop: Loop) -> None:
    number = evaluating(loop, "Alice", "merge", MERGE)
    patience = loop.coordinator.rounds().report_seconds
    loop.validators[0].step()
    with loop.coordinator.sessions.begin() as session:
        for report in session.scalars(select(Report)):
            report.created_at = loop.clock.now + timedelta(seconds=patience * 0.9)
    loop.clock.advance(patience * 1.5)
    loop.worker.tick()
    assert rounds(loop)[number] == "evaluating", "the last report came not long ago"
    loop.clock.advance(patience)
    loop.worker.tick()
    assert rounds(loop)[number] == "finalized", "a validator that is gone holds nothing up for good"
