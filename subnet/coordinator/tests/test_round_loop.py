import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from openware_chain.auth import sign_request
from openware_chain.keys import Keys
from openware_coordinator import api, merging, service
from openware_coordinator.ledger_store import append
from openware_coordinator.models import Report, Submission
from openware_harness.git import run_git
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
    loop.submit("Alice", [loop.bundle("Alice", "example", "convert", [*met, bug])])
    number = loop.close_round()
    merge = next(r for r in ledger(loop) if r.kind == "merge" and r.round == number)
    assert (merge.body["criteria"], merge.body["bugs"]) == (sorted(met), [bug])
    assert bug_state() is True

    # Main's own tree meets them now, so the same work adds nothing.
    loop.submit("Bob", [loop.bundle("Bob", "example", "convert", [*met, bug])])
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


def test_a_winner_that_fails_the_winner_check_is_penalised_and_the_next_best_merges(
    loop: Loop,
) -> None:
    alice, bob = (loop.miner_keys[n].hotkey_ss58 for n in ("Alice", "Bob"))
    criteria = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]
    faulty = loop.bundle("Alice", "pdf-toolkit", "merge", criteria, winner_issue="high")
    loop.submit("Alice", [faulty])
    loop.submit("Bob", [split_change(loop, "Bob")])
    number = loop.close_round()

    winner, runner_up = f"{number}-pdf-toolkit-{alice}", f"{number}-pdf-toolkit-{bob}"
    records = ledger(loop)
    record = next(r for r in records if r.kind == "round" and r.round == number)
    assert record.body["winners"] == {"pdf-toolkit": winner}
    assert record.body["merged"] == {"pdf-toolkit": runner_up}
    [refused] = record.body["refused_merges"]
    assert refused["reason"].startswith("MINER_WINNER_CHECK: The winner check found:")
    penalty = loop.coordinator.scoring().winner_check.penalty["high"]
    assert {k: v for k, v in refused.items() if k != "reason"} == {
        "submission_id": winner,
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
    assert results[bob].merged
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

    def stopping_at_the_second(round_number: int, submission_id: str, *rest: Any) -> bool:
        screened.append(submission_id)
        if len(screened) == 2:
            raise RuntimeError("stopped")
        return screen(round_number, submission_id, *rest)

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
    genuine = validator.evaluate_task(Task.from_json(task), main)
    assert genuine is not None and genuine["status"] == "scored"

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

    def evaluate_badly(task: Task, main: str) -> dict[str, Any]:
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

    assert scores() == {"scores": [], "weights": {}}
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
