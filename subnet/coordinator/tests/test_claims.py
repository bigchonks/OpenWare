"""Rounds that test submissions by the score their miners claim, and what a false claim costs."""

from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select

from coordinator.tests.loop_fixture import Loop
from openware_coordinator.models import Submission
from openware_coordinator.uploads import UploadRefusedError
from openware_shared.ledger import round_changes

pytestmark = pytest.mark.loop

MERGE = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]
PROJECT = "pdf-toolkit"


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    lp = Loop(tmp_path, ["Alice", "Bob", "Carol"])
    lp.worker.tick()
    return lp


def outcome(loop: Loop, number: int) -> dict[str, dict[str, Any]]:
    """Each miner's submission record in the round's ledger."""
    names = {keys.hotkey_ss58: name for name, keys in loop.miner_keys.items()}
    rows = loop.http.get(f"/v1/rounds/{number}").json()["ledger"]
    return {names[r["body"]["hotkey"]]: r["body"] for r in rows if r["kind"] == "submission"}


def stored(loop: Loop, number: int, miner: str) -> Submission:
    with loop.coordinator.sessions() as session:
        hotkey = loop.miner_keys[miner].hotkey_ss58
        found = session.scalars(
            select(Submission).where(Submission.round == number, Submission.hotkey == hotkey)
        ).one()
        session.expunge(found)
        return found


def test_a_true_highest_claim_wins_and_the_rest_ends_untested(loop: Loop) -> None:
    loop.submit("Bob", [loop.bundle("Bob", PROJECT, "split", SPLIT, claim=0.5)])
    loop.submit("Alice", [loop.bundle("Alice", PROJECT, "merge", MERGE)])
    loop.submit("Carol", [loop.bundle("Carol", PROJECT, "merge", MERGE)])
    number = loop.close_round()
    found = outcome(loop, number)
    assert {name: body["status"] for name, body in found.items()} == {
        "Alice": "scored", "Bob": "untested", "Carol": "untested",
    }  # fmt: skip
    assert found["Alice"]["submission_score"] == pytest.approx(found["Alice"]["claim"], abs=0.001)
    bob, carol = stored(loop, number, "Bob"), stored(loop, number, "Carol")
    assert (bob.status, carol.status) == ("untested", "untested") and bob.fingerprints

    loop.close_round()
    assert outcome(loop, number + 1) == {}, "every round starts fresh"
    loop.submit("Bob", [loop.bundle("Bob", PROJECT, "split", SPLIT)])
    loop.close_round()
    assert outcome(loop, number + 2)["Bob"]["status"] == "scored", "sent again, it is his own work"


def test_a_false_claim_scores_nothing_and_shuts_nobody_out(loop: Loop) -> None:
    loop.submit("Alice", [loop.bundle("Alice", PROJECT, "split", SPLIT, claim=0.99)])
    loop.submit("Bob", [loop.bundle("Bob", PROJECT, "merge", MERGE)])
    number = loop.close_round()
    found = outcome(loop, number)
    alice = found["Alice"]
    assert (alice["status"], alice["code"], alice["submission_score"]) == (
        "failed",
        "MINER_CLAIM",
        0,
    )
    assert 0 < alice["measured"] < alice["claim"] and found["Bob"]["status"] == "scored"
    assert stored(loop, number, "Bob").status == "merged"
    ledger = loop.validators[0].state.ledger
    assert loop.miner_keys["Alice"].hotkey_ss58 not in {
        change.hotkey for change in round_changes(ledger, number)
    }

    loop.submit("Alice", [loop.bundle("Alice", PROJECT, "split", SPLIT)])
    loop.close_round()
    assert outcome(loop, number + 1)["Alice"]["status"] == "scored"


def test_a_miner_who_keeps_lying_is_flagged_and_then_blacklisted(loop: Loop) -> None:
    keys = loop.miner_keys["Alice"]

    def lie(seed: str) -> list[dict[str, Any]]:
        bundle = loop.bundle("Alice", PROJECT, "split", [], seed=seed, claim=0.99)
        loop.submit("Alice", [bundle])
        loop.close_round()
        flags: list[dict[str, Any]] = loop.http.get("/v1/scores").json()["flags"]
        return flags

    assert lie("one") == [], "one wrong claim proves nothing"
    [flag] = lie("two")
    assert (flag["coldkey"], flag["blacklisted"], len(flag["claims"])) == (
        keys.coldkey_ss58, False, 2,
    )  # fmt: skip
    [flag] = lie("three")
    assert flag["blacklisted"] and flag["share"] == 1 and len(flag["claims"]) == 3
    assert loop.http.get("/v1/controls").json()["banned_coldkeys"] == [keys.coldkey_ss58]
    records = loop.http.get("/v1/ledger").json()
    [ban] = [r["body"] for r in records if r["kind"] == "control"]
    assert (ban["action"], ban["by"], len(ban["claims"])) == ("ban", "anti-cheat", 3)
    with pytest.raises(UploadRefusedError, match="banned"):
        loop.submit("Alice", [loop.bundle("Alice", PROJECT, "merge", MERGE)])


def test_a_claim_made_before_main_changed_is_not_held_against_its_miner(loop: Loop) -> None:
    late = loop.bundle("Bob", PROJECT, "merge", MERGE)
    loop.submit("Alice", [loop.bundle("Alice", PROJECT, "merge", MERGE)])
    number = loop.close_round()
    assert stored(loop, number, "Alice").status == "merged"
    loop.submit("Bob", [late])
    loop.close_round()
    bob = outcome(loop, number + 1)["Bob"]
    assert (bob["status"], bob["submission_score"]) == ("scored", 0.0), "worth nothing any more"
    loop.submit("Bob", [loop.bundle("Bob", PROJECT, "split", SPLIT)])


def test_a_submission_without_a_claim_is_refused_before_anything_is_tested(loop: Loop) -> None:
    loop.submit("Alice", [loop.bundle("Alice", PROJECT, "merge", MERGE, claim=0.0)])
    number = loop.close_round()
    found = outcome(loop, number)["Alice"]
    assert (found["code"], found["screened"]) == ("MINER_MANIFEST_INVALID", True)
