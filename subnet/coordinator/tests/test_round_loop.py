import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from openware_chain.auth import sign_request
from openware_chain.keys import Keys
from openware_coordinator import api, merging, service, worker
from openware_coordinator.ledger_store import append
from openware_coordinator.models import Report, Submission
from openware_harness.git import run_git
from openware_harness.sandbox.lanes import Lane
from openware_indexer.models import CommitmentRow
from openware_shared.ledger import Record, digest, round_results
from openware_shared.sealing import Bundle
from openware_validator.tasks import Task

pytestmark = pytest.mark.loop


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    lp = Loop(tmp_path, ["Alice", "Bob", "Carol", "Dave"])
    lp.worker.tick()
    return lp


def statuses(loop: Loop) -> dict[str, tuple[str, float, int]]:
    with loop.coordinator.sessions() as session:
        return {
            s.id.split("-", 1)[1].rsplit("-", 1)[0] + ":" + s.hotkey[:6]: (
                s.status,
                round(s.score, 3),
                s.carry_left,
            )
            for s in session.query(Submission).all()
        }


# Each example feature has three criteria; a feature counts only when all of them are met.
STEPS = ("one", "two", "three")


def ledger(loop: Loop) -> list[Record]:
    return [Record.from_json(r) for r in loop.http.get("/v1/ledger").json()]


def test_rounds_merge_winners_carry_over_and_set_matching_weights(loop: Loop) -> None:
    alice, bob, carol, dave = (
        loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob", "Carol", "Dave")
    )
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "merge",
                ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"],
            )
        ],
    )
    loop.submit(
        "Bob", [loop.bundle("Bob", "example", "export", [f"example.export.{s}" for s in STEPS])]
    )
    loop.submit("Carol", [
        loop.bundle("Carol", "pdf-toolkit", "rotate", ["pdf.rotate.selected", "pdf.rotate.all"]),
        loop.bundle("Carol", "example", "convert", [f"example.convert.{s}" for s in STEPS]),
    ])  # fmt: skip
    clash = loop.bundle(
        "Dave", "pdf-toolkit", "rotate", ["pdf.rotate.selected", "pdf.rotate.all"], name="turn"
    )
    loop.submit("Dave", [clash])
    first = loop.close_round()

    records = ledger(loop)
    round_record = next(r for r in records if r.kind == "round" and r.round == first)
    merged = round_record.body["merged"]
    assert set(merged) == {"pdf-toolkit", "example"}
    assert merged["pdf-toolkit"].endswith(alice)
    assert merged["example"].endswith(carol)
    log = run_git(loop.bare, "log", "--format=%an %s", "main").splitlines()
    assert sum("Round 1:" in line for line in log) == 2

    after_first = statuses(loop)
    assert after_first[f"example:{bob[:6]}"][0] == "active"
    assert after_first[f"pdf-toolkit:{dave[:6]}"][0] == "active"
    assert after_first[f"pdf-toolkit:{carol[:6]}"][0] == "active"

    weights = [loop.chain.weights[k.hotkey_ss58] for k in loop.validator_keys]
    assert weights[0] == pytest.approx(weights[1])
    assert loop.chain.owner not in weights[0]

    # Round 2: Dave's carry-over conflicts with Alice's now-merged file, Carol's pdf work carries on,
    # and Bob resubmits a second project alongside his carried example work.
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "rotate",
                ["pdf.rotate.selected", "pdf.rotate.all"],
                seed="dave-like",
                name="turn",
            )
        ],
    )
    second = loop.close_round()
    after_second = statuses(loop)
    records = ledger(loop)
    second_record = next(r for r in records if r.kind == "round" and r.round == second)
    assert "pdf-toolkit" in second_record.body["merged"]
    assert after_second[f"pdf-toolkit:{dave[:6]}"][0] in ("failed", "active")
    assert all(
        loop.chain.weights[k.hotkey_ss58]
        == pytest.approx(loop.chain.weights[loop.validator_keys[0].hotkey_ss58])
        for k in loop.validator_keys
    )


def test_invalid_commitments_are_recorded_not_evaluated(loop: Loop) -> None:
    bundle = loop.bundle(
        "Alice",
        "pdf-toolkit",
        "split",
        ["pdf.split.extract", "pdf.split.every-page"],
    )
    loop.submit("Alice", [bundle])
    hotkey, fields = loop.pending[0]
    tampered = bytearray(fields[0])
    tampered[-1] ^= 1
    loop.pending[0] = (hotkey, [bytes(tampered)])
    number = loop.close_round()
    invalid = [r for r in ledger(loop) if r.kind == "submission" and r.round == number]
    assert [r.body["status"] for r in invalid] == ["invalid"]
    assert invalid[0].body["code"] == "MINER_SEAL"


def test_emergency_controls(loop: Loop) -> None:
    headers = {"authorization": "Bearer secret"}
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "split",
                ["pdf.split.extract", "pdf.split.every-page"],
            )
        ],
    )
    loop.close_round()
    merged = next(r for r in ledger(loop) if r.kind == "merge")
    before = loop.main()
    assert (
        loop.http.post(
            "/v1/admin/revert",
            json={"submission_id": merged.body["submission_id"], "reason": "test"},
        ).status_code
        == 401
    )
    response = loop.http.post(
        "/v1/admin/revert",
        json={"submission_id": merged.body["submission_id"], "reason": "broke export"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert loop.main() != before
    assert (
        loop.http.get("/v1/spec").json()["projects"]["pdf-toolkit"]["features"][1]["criteria"][0][
            "met"
        ]
        is False
    )
    unknown = loop.http.post(
        "/v1/admin/controls/pause", json={"target": "no-such", "reason": "test"}, headers=headers
    )
    assert unknown.status_code == 409 and unknown.json()["detail"] == "no-such is not a project"
    for action, target in [
        ("pause", "example"),
        ("ban", loop.miner_keys["Bob"].coldkey_ss58),
    ]:
        assert (
            loop.http.post(
                f"/v1/admin/controls/{action}",
                json={"target": target, "reason": "test"},
                headers=headers,
            ).status_code
            == 200
        )
    state = loop.http.get("/v1/controls").json()
    assert state["paused_projects"] == ["example"] and "disabled_tools" not in state
    actions = [r.body["action"] for r in ledger(loop) if r.kind == "control"]
    assert actions == ["revert", "pause", "ban"]
    dashboard = loop.http.get("/v1/dashboard", headers=headers).json()
    assert dashboard["merges"][0]["status"] == "reverted"


def test_permit_holders_that_never_report_do_not_stall_rounds(loop: Loop) -> None:
    loop.submit(
        "Alice",
        [
            loop.bundle(
                "Alice",
                "pdf-toolkit",
                "split",
                ["pdf.split.extract", "pdf.split.every-page"],
            )
        ],
    )
    loop.close_round()
    grown = loop.miner_keys["Bob"].hotkey_ss58
    loop.chain.neurons_list = [
        replace(n, stake=5000.0) if n.hotkey == grown else n for n in loop.chain.neurons_list
    ]
    loop.submit(
        "Alice",
        [loop.bundle("Alice", "pdf-toolkit", "rotate", ["pdf.rotate.selected", "pdf.rotate.all"])],
    )
    number = loop.close_round()
    round_record = next(r for r in ledger(loop) if r.kind == "round" and r.round == number)
    assert grown in {v["hotkey"] for v in round_record.body["validators"]}
    assert "pdf-toolkit" in round_record.body["merged"]


def test_a_merge_closes_its_criteria_and_bug_for_later_submissions_until_its_revert(
    loop: Loop,
) -> None:
    bug = "example.convert.bug-empty-input"
    met = [f"example.convert.{s}" for s in STEPS]

    def bug_state() -> bool:
        bugs = loop.http.get("/v1/spec").json()["projects"]["example"]["bugs"]
        found: bool = next(b for b in bugs if b["id"] == bug)["fixed"]
        return found

    assert bug_state() is False
    late_work = loop.bundle("Bob", "example", "convert", [*met, bug])
    loop.submit("Alice", [loop.bundle("Alice", "example", "convert", [*met, bug])])
    number = loop.close_round()
    merge = next(r for r in ledger(loop) if r.kind == "merge" and r.round == number)
    assert (merge.body["criteria"], merge.body["bugs"]) == (sorted(met), [bug])
    assert bug_state() is True

    # Main's own tree meets them now, so the same work adds nothing.
    loop.submit("Bob", [late_work])
    second = loop.close_round()
    late = next(r for r in ledger(loop) if r.kind == "submission" and r.round == second).body
    assert (late["status"], late["submission_score"]) == ("scored", 0.0)
    assert (late["criteria"], late["bugs"]) == ([], [])
    record = next(r for r in ledger(loop) if r.kind == "round" and r.round == second)
    assert record.body["merged"] == {}

    headers = {"authorization": "Bearer secret"}
    response = loop.http.post(
        "/v1/admin/revert",
        json={"submission_id": merge.body["submission_id"], "reason": "test"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert bug_state() is False


def test_a_winner_that_fails_the_winner_check_is_penalised_and_the_next_has_its_turn(
    loop: Loop,
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    criteria = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
    faulty = loop.bundle("Alice", "pdf-toolkit", "merge", criteria, winner_issue="high")
    loop.submit("Alice", [faulty])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.close_round()

    winner = f"{number}-pdf-toolkit-{alice}"
    records = ledger(loop)
    record = next(r for r in records if r.kind == "round" and r.round == number)
    assert record.body["winners"] == {"pdf-toolkit": winner}
    assert record.body["merged"] == {}, "nobody has tested what comes after it"
    [refused] = record.body["refused_merges"]
    assert refused["reason"].startswith("MINER_WINNER_CHECK: The winner check found:")
    penalty = loop.coordinator.scoring().winner_check.penalty["high"]
    assert {k: v for k, v in refused.items() if k != "reason"} == {
        "submission_id": winner,
        "code": "MINER_WINNER_CHECK",
        "severity": "high",
        "penalty": penalty,
        "project": "pdf-toolkit",
    }
    with loop.coordinator.sessions() as session:
        failed = session.get(Submission, winner)
        assert failed is not None
        assert (failed.status, failed.code) == ("failed", "MINER_WINNER_CHECK")
        scored = failed.score
    results = {r.hotkey: r for r in round_results(records, number)}
    assert results[alice].score == pytest.approx(scored - penalty) and results[alice].score < 0
    assert bob not in results
    following = loop.close_round()
    assert next(r for r in round_results(ledger(loop), following) if r.hotkey == bob).merged
    scores = loop.http.get("/v1/scores").json()
    assert [s["hotkey"] for s in scores["scores"]] == [bob]
    weights = loop.chain.weights[loop.validator_keys[0].hotkey_ss58]
    uid_of = {n.hotkey: n.uid for n in loop.chain.neurons_list}
    assert set(weights) == {uid_of[bob]}


class UnparsedBundle(Bundle):
    """Seals JSON the parser cannot load: an integer past the interpreter's digit limit."""

    def encode(self) -> bytes:
        return b'{"format":1,"x":' + b"1" * 5000 + b"}"


def split_change(loop: Loop, miner: str) -> Bundle:
    return loop.bundle(miner, "pdf-toolkit", "split", ["pdf.split.extract", "pdf.split.every-page"])


def merge_change(loop: Loop, miner: str) -> Bundle:
    criteria = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
    return loop.bundle(miner, "pdf-toolkit", "merge", criteria)


def export_change(loop: Loop, miner: str) -> Bundle:
    return loop.bundle(miner, "example", "export", [f"example.export.{s}" for s in STEPS])


def round_detail(loop: Loop, number: int) -> dict[str, Any]:
    detail: dict[str, Any] = loop.http.get(f"/v1/rounds/{number}").json()
    return detail


def invalid_records(loop: Loop, number: int) -> dict[str, dict[str, Any]]:
    """The round's rejected commitments and entries, by hotkey."""
    records = [r for r in ledger(loop) if r.kind == "submission" and r.round == number]
    return {r.body["hotkey"]: r.body for r in records if r.body["status"] == "invalid"}


def test_an_unreadable_bundle_and_a_replaced_commitment_are_rejected(loop: Loop) -> None:
    alice, bob, carol = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob", "Carol"))
    loop.submit("Alice", [UnparsedBundle("pdf-toolkit", {}, "")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    loop.submit("Carol", [export_change(loop, "Carol")])
    # Bob commits again before the chain reveals, sealed to a drand round the chain already has:
    # the reveal that follows is that commitment's, not the one he made inside the round.
    row = loop.current_round()
    loop.chain.block_number += 1
    with loop.coordinator.sessions.begin() as session:
        session.add(
            CommitmentRow(
                block=loop.chain.block_number,
                event_index=0,
                hotkey=bob,
                reveal_round=row.close_drand_round - 1,
                timestamp=row.closes_at,
            )
        )
    number = loop.reveal_round()
    loop.worker.tick()

    detail = round_detail(loop, number)
    assert detail["status"] == "evaluating"
    assert [e["submission_id"] for e in detail["evaluations"]] == [f"{number}-example-{carol}"]
    invalid = invalid_records(loop, number)
    assert set(invalid) == {alice, bob}
    assert invalid[alice]["code"] == "MINER_SEAL" and "not JSON" in invalid[alice]["message"]
    assert invalid[bob]["code"] == "MINER_SEAL" and "replaced" in invalid[bob]["message"]


class RawBundle(Bundle):
    """Seals a patch as JSON escapes, which carry characters that UTF-8 or Postgres cannot."""

    def encode(self) -> bytes:
        body = {
            "format": 1,
            "project": self.project,
            "manifest": self.manifest,
            "patch": self.patch,
        }
        return json.dumps(body).encode()


def finalized_beside(loop: Loop, bundle: Bundle) -> dict[str, dict[str, Any]]:
    """Runs a round with Alice's `bundle` and honest work by Bob, and asserts that Bob's merges.
    Gives the round's rejections."""
    bob = loop.miner_keys["Bob"].hotkey_ss58
    loop.submit("Alice", [bundle])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.close_round()
    detail = round_detail(loop, number)
    assert detail["status"] == "finalized"
    assert statuses(loop)[f"pdf-toolkit:{bob[:6]}"][0] == "merged"
    return invalid_records(loop, number)


@pytest.mark.parametrize("patch", ["\ud800", "diff --git \x00\n"])
def test_a_bundle_that_is_not_text_is_rejected_and_the_round_goes_on(
    loop: Loop, patch: str
) -> None:
    alice = loop.miner_keys["Alice"].hotkey_ss58
    manifest = split_change(loop, "Alice").manifest
    rejected = finalized_beside(loop, RawBundle("pdf-toolkit", manifest, patch))
    assert rejected[alice]["code"] == "MINER_SEAL" and "not text" in rejected[alice]["message"]


def test_a_failure_message_with_any_characters_is_stored(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A failing unit test prints what it likes, and the screen stores the end of it."""
    alice = loop.miner_keys["Alice"].hotkey_ss58
    evaluate = worker.evaluate

    def failing(config: Any, submission: Any) -> dict[str, Any]:
        if alice in submission.context.submission_id:
            error = {"code": "MINER_UNIT_TESTS", "message": "printed \x00 and \ud800"}
            return {"status": "failed", "error": error}
        return evaluate(config, submission)

    monkeypatch.setattr(worker, "evaluate", failing)
    finalized_beside(loop, merge_change(loop, "Alice"))
    with loop.coordinator.sessions() as session:
        [stored] = session.query(Submission).filter_by(hotkey=alice)
        assert stored.message == "printed \ufffd and \ufffd"


def test_a_refusal_with_any_characters_is_recorded(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice = loop.miner_keys["Alice"].hotkey_ss58
    number = loop.current_round().number
    check = merging._check

    def failing(*args: Any) -> dict[str, Any]:
        if args[1].hotkey == alice:
            return {"status": "failed", "error": {"code": "MINER_TESTS", "message": "\ud800\x00"}}
        return check(*args)

    monkeypatch.setattr(merging, "_check", failing)
    loop.submit("Alice", [merge_change(loop, "Alice")])
    assert loop.close_round() == number
    record = next(r for r in ledger(loop) if r.kind == "round" and r.round == number)
    assert record.body["refused_merges"][0]["reason"] == "MINER_TESTS: \ufffd\ufffd"


def test_a_submission_whose_screen_keeps_raising_holds_its_round_for_minutes_only(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.reveal_round()
    screen = loop.worker._screen

    def raising(submission_id: str, *rest: Any) -> dict[str, Any]:
        if alice in submission_id:
            raise ConnectionError("the blob store is away")
        return screen(submission_id, *rest)

    monkeypatch.setattr(loop.worker, "_screen", raising)
    with pytest.raises(ConnectionError):
        loop.worker.tick()
    assert round_detail(loop, number)["status"] == "closed", "a short outage fails nobody"
    loop.clock.advance(worker.SCREEN_PATIENCE.total_seconds())
    loop.worker.tick()
    detail = round_detail(loop, number)
    assert detail["status"] == "evaluating"
    assert {e["submission_id"] for e in detail["evaluations"]} == {
        f"{number}-pdf-toolkit-{hotkey}" for hotkey in (alice, bob)
    }


def test_a_ban_takes_a_submission_out_of_a_round_that_is_stuck_on_it(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n] for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.reveal_round()
    screen = loop.worker._screen

    def raising(submission_id: str, *rest: Any) -> dict[str, Any]:
        if alice.hotkey_ss58 in submission_id:
            raise ConnectionError("broken")
        return screen(submission_id, *rest)

    monkeypatch.setattr(loop.worker, "_screen", raising)
    with pytest.raises(ConnectionError):
        loop.worker.tick()
    banned = loop.http.post(
        "/v1/admin/controls/ban",
        json={"target": alice.coldkey_ss58, "reason": "stuck"},
        headers={"authorization": "Bearer secret"},
    )
    assert banned.status_code == 200
    loop.worker.tick()
    detail = round_detail(loop, number)
    assert [e["submission_id"] for e in detail["evaluations"]] == [
        f"{number}-pdf-toolkit-{bob.hotkey_ss58}"
    ]


def test_a_round_waits_for_the_indexer_to_pass_its_close(loop: Loop) -> None:
    loop.submit("Alice", [split_change(loop, "Alice")])
    row = loop.current_round()
    grace = loop.coordinator.rounds().reveal_grace_seconds
    loop.clock.now = row.closes_at + timedelta(seconds=grace + 1)
    loop.index_until(row.opens_at)
    loop.worker.tick()
    assert round_detail(loop, row.number)["status"] == "closed"
    assert invalid_records(loop, row.number) == {}, "a reveal not recorded yet is not a missing one"

    loop.record_reveals()
    loop.worker.tick()
    detail = round_detail(loop, row.number)
    assert detail["status"] == "evaluating" and len(detail["evaluations"]) == 1


def test_starting_evaluation_continues_after_it_stopped_while_screening(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [split_change(loop, "Alice")])
    loop.submit("Bob", [export_change(loop, "Bob")])
    loop.submit("Carol", [split_change(loop, "Carol")])
    hotkey, fields = loop.pending[2]
    loop.pending[2] = (hotkey, [fields[0][:-1]])
    number = loop.reveal_round()

    screen = loop.worker._screen
    screened: list[str] = []

    def stopping_at_the_second(submission_id: str, *rest: Any) -> dict[str, Any]:
        screened.append(submission_id)
        if len(screened) == 2:
            raise RuntimeError("stopped")
        return screen(submission_id, *rest)

    monkeypatch.setattr(loop.worker, "_screen", stopping_at_the_second)
    with pytest.raises(RuntimeError, match="stopped"):
        loop.worker.tick()
    assert round_detail(loop, number)["status"] == "closed"
    monkeypatch.undo()
    loop.worker.tick()

    detail = round_detail(loop, number)
    assert detail["status"] == "evaluating"
    assert sorted(e["submission_id"] for e in detail["evaluations"]) == sorted(
        [f"{number}-pdf-toolkit-{alice}", f"{number}-example-{bob}"]
    )
    rejected = [r for r in detail["ledger"] if r["body"].get("status") == "invalid"]
    assert len(rejected) == 1, "the rejection is recorded once"


def test_finalizing_continues_after_it_stopped_between_a_merge_and_its_record(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.reveal_round()
    loop.worker.tick()
    loop.validate()
    before = loop.main()

    def stopped(*_: Any) -> None:
        raise RuntimeError("stopped")

    monkeypatch.setattr(loop.worker, "_record_outcome", stopped)
    with pytest.raises(RuntimeError, match="stopped"):
        loop.worker.tick()
    merged_main = loop.main()
    assert merged_main != before and round_detail(loop, number)["status"] == "evaluating"
    monkeypatch.undo()
    loop.worker.tick()

    assert loop.main() == merged_main, "the runner-up does not merge on the second run"
    records = [r for r in ledger(loop) if r.round == number]
    assert [r.kind for r in records] == ["submission", "submission", "merge", "round"]
    winner = f"{number}-pdf-toolkit-{alice}"
    assert records[-1].body["merged"] == {"pdf-toolkit": winner}
    assert records[-1].body["refused_merges"] == []
    assert records[-1].body["main_commit_after"] == merged_main
    with loop.coordinator.sessions() as session:
        merged = session.get(Submission, winner)
        runner_up = session.get(Submission, f"{number}-pdf-toolkit-{bob}")
        assert merged is not None and runner_up is not None
        assert (merged.status, merged.merged_commit) == ("merged", merged_main)
        assert runner_up.status == "active"


def test_a_merge_check_that_cannot_run_twice_stops_the_projects_merging(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    check = merging._check
    faults = 2
    checked: list[str] = []

    def faulty(*args: Any) -> dict[str, Any]:
        nonlocal faults
        checked.append(args[1].id)
        if faults:
            faults -= 1
            return {
                "status": "error",
                "error": {"code": "VALIDATOR_DOCKER", "message": "Docker is not running"},
            }
        return check(*args)

    monkeypatch.setattr(merging, "_check", faulty)
    first = loop.close_round()
    winner = f"{first}-pdf-toolkit-{alice}"
    assert checked == [winner, winner], "checked twice; the runner-up is not tried"
    record = next(r for r in ledger(loop) if r.kind == "round" and r.round == first)
    assert record.body["merged"] == {}, "the runner-up does not merge in the winner's place"
    assert record.body["refused_merges"] == [
        {
            "submission_id": winner,
            "reason": "VALIDATOR_DOCKER: Docker is not running",
            "project": "pdf-toolkit",
        }
    ]
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"][0] == "active"
    assert statuses(loop)[f"pdf-toolkit:{bob[:6]}"][0] == "active"

    faults = 1
    second = loop.close_round()
    record = next(r for r in ledger(loop) if r.kind == "round" and r.round == second)
    assert record.body["merged"] == {"pdf-toolkit": winner}, "a check that runs the second time"


def test_a_submission_worth_nothing_is_not_evaluated_again(loop: Loop) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    stale = merge_change(loop, "Alice")
    loop.submit("Bob", [merge_change(loop, "Bob")])
    loop.close_round()
    loop.submit("Alice", [stale])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.close_round()
    loop.close_round()
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"] == ("expired", 0.0, 0)
    assert statuses(loop)[f"pdf-toolkit:{bob[:6]}"][0] == "merged"
    loop.close_round()
    assert round_detail(loop, number + 2)["evaluations"] == []


def refusing(code: str, refused: str, checked: list[str]) -> Any:
    """The merge check, which fails with `code` for the submission `refused`."""
    check = merging._check

    def checking(*args: Any) -> dict[str, Any]:
        checked.append(args[1].id)
        if args[1].id == refused:
            return {"status": "failed", "error": {"code": code, "message": "over the limit"}}
        return check(*args)

    return checking


@pytest.mark.parametrize(
    ("code", "after"),
    [("MINER_TIMEOUT", "failed"), ("MINER_TESTS", "failed"), ("VALIDATOR_DOCKER", "active")],
)
def test_a_winner_that_fails_the_merge_check_makes_way_unless_the_fault_is_ours(
    loop: Loop, monkeypatch: pytest.MonkeyPatch, code: str, after: str
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.current_round().number
    winner, checked = f"{number}-pdf-toolkit-{alice}", list[str]()
    monkeypatch.setattr(merging, "_check", refusing(code, winner, checked))
    loop.close_round()
    assert set(checked) == {winner}
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"][0] == after
    # The one behind it is tested in the next round, once the first is out of the way.
    if after == "failed":
        assert checked == [winner], "it is checked once"
        loop.close_round()
        assert statuses(loop)[f"pdf-toolkit:{bob[:6]}"][0] == "merged"


def test_a_project_tries_no_further_submission_once_its_merge_time_is_used_up(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.current_round().number
    winner, checked = f"{number}-pdf-toolkit-{alice}", list[str]()
    monkeypatch.setattr(merging, "_check", refusing("MINER_TESTS", winner, checked))
    rounds = loop.coordinator.rounds
    monkeypatch.setattr(
        loop.coordinator, "rounds", lambda commit=None: replace(rounds(commit), merge_seconds=0)
    )
    loop.close_round()
    assert checked == [winner]
    assert statuses(loop)[f"pdf-toolkit:{bob[:6]}"][0] == "active", "it keeps its place"


@pytest.mark.parametrize("pushed", [False, True])
def test_a_merge_queue_that_breaks_holds_up_no_other_project(
    loop: Loop, monkeypatch: pytest.MonkeyPatch, pushed: bool
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [merge_change(loop, "Alice")])
    loop.submit("Bob", [export_change(loop, "Bob")])
    merge_project = worker.merge_project

    def breaking(*args: Any) -> Any:
        if args[2] != "pdf-toolkit":
            return merge_project(*args)
        if pushed:
            merge_project(*args)
        raise OSError("disk full")

    monkeypatch.setattr(worker, "merge_project", breaking)
    number = loop.close_round()
    detail = round_detail(loop, number)
    assert detail["status"] == "finalized"
    record = next(r for r in ledger(loop) if r.kind == "round" and r.round == number)
    merged = {"example": f"{number}-example-{bob}"}
    if pushed:
        merged["pdf-toolkit"] = f"{number}-pdf-toolkit-{alice}"
    assert record.body["merged"] == merged
    expected = "merged" if pushed else "active"
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"][0] == expected


def test_a_round_run_side_by_side_records_its_submissions_in_their_order(tmp_path: Path) -> None:
    names = ["Alice", "Bob", "Carol", "Dave"]
    results = []
    for parallel in (1, 3):
        loop = Loop(tmp_path / str(parallel), names)
        loop.coordinator.settings = replace(loop.coordinator.settings, parallel=parallel)
        for validator in loop.validators:
            validator.settings.parallel = parallel
        loop.worker.tick()
        outside = Bundle(
            "pdf-toolkit",
            loop.bundle("Dave", "pdf-toolkit", "merge", [], claim=0.5).manifest,
            loop.bundle("Dave", "example", "merge", [], claim=0.5).patch,
        )
        loop.submit("Alice", [merge_change(loop, "Alice"), export_change(loop, "Alice")])
        loop.submit("Bob", [split_change(loop, "Bob"), export_change(loop, "Bob")])
        loop.submit("Carol", [merge_change(loop, "Carol")])
        loop.submit("Dave", [outside])
        number = loop.close_round()
        results.append(
            [
                (r.kind, r.body.get("submission_id"), r.body.get("code"), r.body.get("value"))
                for r in ledger(loop)
                if r.round == number and r.kind != "merge"
            ]
        )
    assert results[0] == results[1]
    assert [r[2] for r in results[0]].count("MINER_SCOPE") == 1 and len(results[0]) == 7


def test_a_round_without_usable_reports_uses_up_a_carry_over_round(loop: Loop) -> None:
    alice = loop.miner_keys["Alice"].hotkey_ss58
    settings = loop.coordinator.rounds()
    loop.submit("Alice", [split_change(loop, "Alice")])
    loop.reveal_round()
    loop.worker.tick()
    loop.clock.advance(settings.report_seconds + 1)
    loop.worker.tick()
    carried = settings.carry_over_rounds
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"] == ("active", 0.0, carried)

    loop.index_until(loop.clock.now)
    loop.worker.tick()
    loop.clock.advance(settings.report_seconds + 1)
    loop.worker.tick()
    assert statuses(loop)[f"pdf-toolkit:{alice[:6]}"] == ("active", 0.0, carried - 1)


def report_body(keys: Keys, number: int, submission_id: str, report: Any) -> dict[str, Any]:
    signature = keys.sign(bytes.fromhex(digest(report))).hex()
    return {
        "round": number,
        "submission_id": submission_id,
        "report": report,
        "signature": signature,
    }


def post_report(loop: Loop, keys: Keys, body: dict[str, Any]) -> tuple[int, str]:
    raw = json.dumps(body).encode()
    headers = sign_request(keys, "POST", "/v1/reports", raw, loop.coordinator.keys.hotkey_ss58)
    response = loop.http.post("/v1/reports", content=raw, headers=headers)
    return response.status_code, str(response.json().get("detail", ""))


def test_a_report_is_stored_only_if_it_is_well_formed_and_filed_where_it_was_signed(
    loop: Loop,
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    loop.submit("Alice", [split_change(loop, "Alice")])
    loop.submit("Bob", [export_change(loop, "Bob")])
    number = loop.reveal_round()
    loop.worker.tick()
    validator, keys = loop.validators[0], loop.validator_keys[0]
    evaluations = loop.http.get(f"/v1/rounds/{number}/evaluations").json()
    main = evaluations["round"]["main_commit"]
    mine, other = f"{number}-pdf-toolkit-{alice}", f"{number}-example-{bob}"
    task = next(t for t in evaluations["tasks"] if t["submission_id"] == mine)
    validator._fetch_main(main)
    given = Task.from_json(task)
    bundle = validator._opened(number, given)
    assert bundle is not None
    genuine = validator.evaluate_task(given, bundle, main, Lane(0, ""))
    assert genuine["status"] == "scored"

    def posted(report: Any, submission_id: str = mine, by: Keys = keys) -> tuple[int, str]:
        return post_report(loop, by, report_body(by, number, submission_id, report))

    status, detail = posted(genuine | {"value": "x"})
    assert status == 400 and "/value" in detail
    assert posted(genuine | {"value": float("nan")})[0] == 400
    assert posted({"status": "error", "seconds": float("inf")})[0] == 400
    assert posted({"status": "scored", "value": 1.0})[0] == 400, "not the report schema"
    status, detail = posted(genuine, other)
    assert status == 400 and f"for submission {mine}" in detail
    moved = genuine | {"submission": genuine["submission"] | {"main_commit": "b" * 40}}
    assert posted(moved)[0] == 400
    assert posted(genuine | {"value": "x"}, by=loop.miner_keys["Carol"])[0] == 403
    body = report_body(keys, number, mine, genuine)
    assert post_report(loop, keys, body | {"signature": "not hex"})[0] == 400
    assert post_report(loop, keys, body | {"signature": "00" * 64})[0] == 400

    assert posted({"status": "error", "error": "the harness could not say more"})[0] == 200
    assert posted(genuine) == (200, "")
    with loop.coordinator.sessions() as session:
        [stored] = session.query(Report).all()
        assert stored.report == genuine and stored.report_sha256 == digest(genuine)


def test_a_round_finalizes_past_a_malformed_report_and_then_takes_no_more_reports(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice = loop.miner_keys["Alice"].hotkey_ss58
    loop.submit("Alice", [split_change(loop, "Alice")])
    number = loop.reveal_round()
    loop.worker.tick()
    submission_id = f"{number}-pdf-toolkit-{alice}"
    malformed = {"status": "scored", "value": "x", "submission_score": 0.0}
    careless, honest = loop.validators
    evaluated: list[str] = []

    def evaluate_badly(task: Task, _bundle: Bundle, main: str, _lane: Lane) -> dict[str, Any]:
        evaluated.append(task.submission_id)
        return malformed

    sent: list[dict[str, Any]] = []
    post = honest.client.post_json_signed

    def recording(path: str, body: dict[str, Any]) -> Any:
        sent.append(body)
        return post(path, body)

    monkeypatch.setattr(careless, "evaluate_task", evaluate_badly)
    monkeypatch.setattr(honest.client, "post_json_signed", recording)
    loop.validate()
    loop.validate()
    assert evaluated == [submission_id], "a refused report is not evaluated again"
    assert len(sent) == 1

    # A row from before reports were checked: consensus leaves it out instead of stopping.
    stored = {**malformed, "criteria": ["x", {"id": 1}], "bugs": "x"}
    with loop.coordinator.sessions.begin() as session:
        signed = report_body(careless.keys, number, submission_id, stored)
        session.add(
            Report(
                round=number,
                submission_id=submission_id,
                validator=careless.keys.hotkey_ss58,
                stake=2000.0,
                report=stored,
                report_sha256=digest(stored),
                signature=signed["signature"],
                created_at=datetime.now(UTC),
            )
        )

    merge_all = loop.worker._merge_all
    late: list[tuple[int, str]] = []

    def posting_late(*args: Any) -> Any:
        late.append(post_report(loop, honest.keys, sent[0]))
        return merge_all(*args)

    monkeypatch.setattr(loop.worker, "_merge_all", posting_late)
    loop.worker.tick()
    assert [status for status, _ in late] == [409], "the consensus is written; the report is late"
    assert round_detail(loop, number)["status"] == "finalized"
    record = next(r for r in ledger(loop) if r.kind == "submission" and r.round == number)
    assert record.body["status"] == "scored"
    assert record.body["submission_score"] == sent[0]["report"]["submission_score"]
    published = loop.http.get(f"/v1/rounds/{number}/reports").json()
    assert sorted(r["report_sha256"] for r in published) == sorted(
        h["sha256"] for h in record.body["report_hashes"]
    )
    shown = loop.http.get("/v1/dashboard", headers={"authorization": "Bearer secret"})
    assert shown.status_code == 200
    merged = next(m for m in shown.json()["merges"] if m["submission_id"] == submission_id)
    assert merged["signals"]["disagreement"] == 1.0, "a value that is no number counts as zero"
    assert merged["signals"]["flaky"] == 0.0
    loop.validate()
    assert loop.chain.weights[honest.keys.hotkey_ss58]


def test_scores_are_replayed_once_per_ledger_state_and_skip_a_banned_coldkey(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    alice, bob = loop.miner_keys["Alice"], loop.miner_keys["Bob"]
    replays: list[int] = []
    replay = api.replay_scores

    def counting(history: list[Record]) -> dict[tuple[str, str], float]:
        replays.append(len(history))
        return replay(history)

    monkeypatch.setattr(api, "replay_scores", counting)

    def record(kind: str, body: dict[str, Any]) -> None:
        with loop.coordinator.sessions.begin() as session:
            append(session, loop.coordinator.keys, kind, 1, body)

    def scores() -> dict[str, Any]:
        found: dict[str, Any] = loop.http.get("/v1/scores").json()
        return found

    assert scores() == {"scores": [], "weights": {}, "flags": []}
    for keys in (alice, bob):
        scored = {
            "submission_id": f"1-pdf-toolkit-{keys.hotkey_ss58}",
            "project": "pdf-toolkit",
            "hotkey": keys.hotkey_ss58,
            "coldkey": keys.coldkey_ss58,
            "status": "scored",
            "submission_score": 0.5,
        }
        record("submission", scored)
    record("round", {"length_seconds": 3600, "half_life_hours": 24, "winner_boost": 0.5})
    assert set(scores()["weights"]) == {alice.hotkey_ss58, bob.hotkey_ss58}
    assert scores() == scores()
    assert replays == [0, 3], "the ledger is replayed again only after it grew"

    record("control", {"action": "ban", "target": alice.coldkey_ss58, "reason": "test"})
    rejected = {
        "submission_id": None,
        "project": "pdf-toolkit",
        "hotkey": alice.hotkey_ss58,
        "status": "invalid",
        "code": "MINER_NOT_ELIGIBLE",
        "message": "The coldkey is banned",
    }
    record("submission", rejected)
    assert set(scores()["weights"]) == {bob.hotkey_ss58}
    assert len(scores()["scores"]) == 2
    assert replays == [0, 3, 5]


def test_each_spec_is_parsed_once_per_main_commit(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    parsed: list[str] = []
    load_spec = service.load_spec

    def counting(root: Path, project: str) -> Any:
        parsed.append(project)
        return load_spec(root, project)

    monkeypatch.setattr(service, "load_spec", counting)
    first = loop.http.get("/v1/spec").json()
    assert loop.http.get("/v1/spec").json() == first
    assert sorted(parsed) == sorted(first["projects"])


def test_the_spec_names_each_app_and_gives_its_words_in_full(loop: Loop) -> None:
    listed = loop.http.get("/v1/spec").json()
    project = listed["projects"]["pdf-toolkit"]
    assert project["name"] == "PDF toolkit"
    assert project["description"].startswith("Merge, split")
    assert {f["value"] for f in project["features"] if f["priority"] == 2} == {50.0}

    text = loop.http.get("/v1/spec/pdf-toolkit").json()
    assert text["main_commit"] == listed["main_commit"]
    assert text["interface"]
    assert set(text["features"]) == {f["id"] for f in project["features"]}
    workspace = text["features"]["pdf.workspace"]
    assert workspace["criteria"][0] == {
        "id": "pdf.workspace.open",
        "given": "the PDF toolkit is open with no document",
        "when": "the user opens alpha.pdf from the File menu",
        "then": workspace["criteria"][0]["then"],
    }
    alert = next(c for c in workspace["controls"] if c["role"] == "alert")
    assert alert["name"] == ""
    assert "command" not in alert
    select = next(c for c in workspace["commands"] if c["id"] == "pages.select")
    assert [arg["name"] for arg in select["args"]] == ["position", "mode"]

    assert loop.http.get("/v1/spec/nothing").status_code == 404
