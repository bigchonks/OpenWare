from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from suite_devsim.gitrepo import MinerRef
from suite_devsim.rounds import Outcome, RoundMachine
from suite_devsim.store import Store


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 1, 1, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


class FakeOps:
    def __init__(self) -> None:
        self.head = "base1"
        self.prepared: list[str] = []
        self.refs: list[MinerRef] = []
        self.values: dict[str, float] = {}
        self.evaluated: list[str] = []
        self.merged: list[tuple[str, int]] = []
        self.errors_left = 0
        self.updates = 0

    def staging_head(self) -> str:
        return self.head

    def tree_of(self, commit: str) -> str:
        return "same-tree" if commit.startswith("twin") else f"tree-{commit}"

    def prepare(self, commit: str) -> None:
        self.prepared.append(commit)

    def owner_update(self) -> None:
        self.updates += 1
        self.head = "owner-commit"

    def freeze(self, number: int) -> list[MinerRef]:
        refs, self.refs = self.refs, []
        return refs

    def evaluate(self, submission: dict[str, Any]) -> Outcome:
        self.evaluated.append(submission["commit_sha"])
        if self.errors_left:
            self.errors_left -= 1
            return Outcome("error", "VALIDATOR_INTERNAL", 0, 0, 0, None)
        value = self.values.get(submission["commit_sha"], 0.0)
        return Outcome(
            "scored" if value else "failed",
            None if value else "MINER_TESTS",
            value,
            value / 10,
            10,
            "r.json",
            "w",
            self.head,
        )

    def merge(self, number: int, project: str, ranked: list[dict[str, Any]]) -> int | None:
        winner = ranked[0]
        self.merged.append((winner["commit_sha"], number))
        self.head = f"merged-{winner['commit_sha']}"
        return int(winner["id"])

    def after_round(self, number: int, merged: bool) -> None:
        if merged:
            self.prepare(self.head)


def machine(tmp_path: Path) -> tuple[RoundMachine, FakeOps, Clock, Store]:
    store, ops, clock = Store(tmp_path / "db.sqlite"), FakeOps(), Clock()
    return RoundMachine(store, ops, ("pdf-toolkit",), lambda: 60, clock), ops, clock, store


def run_until_idle(rounds: RoundMachine) -> None:
    while rounds.step():
        pass


def test_a_round_opens_on_the_prepared_base_and_waits_for_its_close(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    assert rounds.step()
    current = store.current_round()
    assert (current["number"], current["status"], current["base_commit"]) == (1, "open", "base1")
    assert ops.prepared == ["base1"]
    assert not rounds.step()
    clock.now += timedelta(minutes=61)
    assert rounds.step()


def test_an_empty_round_is_done_at_once_and_the_next_opens_on_the_same_base(tmp_path: Path) -> None:
    rounds, _ops, clock, store = machine(tmp_path)
    rounds.step()
    clock.now += timedelta(minutes=61)
    rounds.step()
    assert store.round(1)["status"] == "done"
    rounds.step()
    assert store.current_round()["number"] == 2
    assert store.current_round()["base_commit"] == "base1"


def test_the_best_submission_merges_and_twins_are_evaluated_once(tmp_path: Path) -> None:
    rounds, ops, _clock, store = machine(tmp_path)
    rounds.step()
    ops.refs = [
        MinerRef("a", "pdf-toolkit", "twin-a"),
        MinerRef("b", "pdf-toolkit", "twin-b"),
        MinerRef("c", "pdf-toolkit", "best"),
        MinerRef("d", "pdf-toolkit", "base1"),
        MinerRef("e", "other-project", "x"),
    ]
    ops.values = {"twin-a": 5.0, "twin-b": 5.0, "best": 9.0}
    store.record_push("b", "pdf-toolkit", "twin-b", "2026-01-01T00:01:00+00:00")
    store.record_push("a", "pdf-toolkit", "twin-a", "2026-01-01T00:02:00+00:00")
    assert rounds.close_now()
    while store.current_round()["status"] != "done":
        rounds.step()
    rows = {row["commit_sha"]: row for row in store.submissions(1)}
    assert set(rows) == {"twin-a", "twin-b", "best"}
    assert sorted(ops.evaluated) == ["best", "twin-a"]
    assert ops.merged == [("best", 1)]
    assert [rows[c]["rank"] for c in ("best", "twin-b", "twin-a")] == [1, 2, 3]
    assert ops.prepared[-1] == "merged-best"
    rounds.step()
    assert store.current_round()["base_commit"] == "merged-best"


def test_validator_errors_are_retried_once_then_left_out(tmp_path: Path) -> None:
    rounds, ops, _clock, store = machine(tmp_path)
    rounds.step()
    ops.refs = [MinerRef("a", "pdf-toolkit", "flaky")]
    ops.values = {"flaky": 4.0}
    ops.errors_left = 2
    rounds.close_now()
    while store.current_round()["status"] != "done":
        rounds.step()
    row = store.submissions(1)[0]
    assert (row["status"], row["attempts"]) == ("error", 2)
    assert ops.merged == []


def test_owner_updates_apply_at_the_next_round_boundary(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    rounds.step()
    rounds.update_pending = True
    clock.now += timedelta(minutes=61)
    rounds.step()
    assert ops.updates == 0
    rounds.step()
    assert ops.updates == 1
    assert store.current_round()["base_commit"] == "owner-commit"
