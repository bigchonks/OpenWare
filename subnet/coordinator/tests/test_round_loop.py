from dataclasses import replace
from pathlib import Path

import pytest

from coordinator.tests.loop_fixture import Loop
from suite_coordinator.models import Submission
from suite_harness.git import run_git
from suite_shared.ledger import Record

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
                "split",
                ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
            )
        ],
    )
    loop.submit(
        "Bob", [loop.bundle("Bob", "example", "export", [f"example.export.{s}" for s in STEPS])]
    )
    loop.submit("Carol", [
        loop.bundle("Carol", "pdf-toolkit", "rotate", ["pdf.rotate.all", "pdf.rotate.one"]),
        loop.bundle("Carol", "example", "convert", [f"example.convert.{s}" for s in STEPS]),
    ])  # fmt: skip
    clash = loop.bundle(
        "Dave", "pdf-toolkit", "rotate", ["pdf.rotate.all", "pdf.rotate.one"], name="turn"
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
                ["pdf.rotate.all", "pdf.rotate.one"],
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
        ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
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
                ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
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
                ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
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
        [loop.bundle("Alice", "pdf-toolkit", "rotate", ["pdf.rotate.all", "pdf.rotate.one"])],
    )
    number = loop.close_round()
    round_record = next(r for r in ledger(loop) if r.kind == "round" and r.round == number)
    assert grown in {v["hotkey"] for v in round_record.body["validators"]}
    assert "pdf-toolkit" in round_record.body["merged"]


def test_a_spec_bug_is_fixed_by_a_merge_and_reopened_by_its_revert(loop: Loop) -> None:
    bug = "example.convert.bug-empty-input"

    def bug_state() -> bool:
        bugs = loop.http.get("/v1/spec").json()["projects"]["example"]["bugs"]
        found: bool = next(b for b in bugs if b["id"] == bug)["fixed"]
        return found

    assert bug_state() is False
    loop.submit("Alice", [loop.bundle("Alice", "example", "convert", [], bug=bug)])
    number = loop.close_round()
    merge = next(r for r in ledger(loop) if r.kind == "merge" and r.round == number)
    assert merge.body["bugs"] == [bug]
    assert bug_state() is True

    again = loop.bundle("Bob", "example", "convert", [], bug=bug)
    loop.submit("Bob", [again])
    second = loop.close_round()
    refused = next(r for r in ledger(loop) if r.kind == "submission" and r.round == second).body
    assert (refused["status"], refused["code"]) == ("failed", "MINER_CLAIM_INVALID")

    headers = {"authorization": "Bearer secret"}
    response = loop.http.post(
        "/v1/admin/revert",
        json={"submission_id": merge.body["submission_id"], "reason": "test"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert bug_state() is False
