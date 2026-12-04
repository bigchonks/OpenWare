from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from openware_devsim.gitrepo import MinerRef
from openware_devsim.rounds import (
    MAX_ATTEMPTS,
    RETRIES,
    RETRY_MINUTES,
    CheckDidNotRunError,
    Outcome,
    RoundMachine,
)
from openware_devsim.store import Store
from openware_shared.errors import ErrorCode, HarnessError

PDF, AUDIO = "pdf-toolkit", "audio-editor"


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 1, 1, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


class FakeOps:
    def __init__(self) -> None:
        self.head = "base1"
        self.ready: set[tuple[str, str]] = {("base1", PDF), ("base1", AUDIO)}
        self.reusable: set[str] = set()
        """Projects whose results stand on any commit, as when staging moves only elsewhere."""
        self.prepared: list[tuple[str, str]] = []
        self.broken: set[str] = set()
        self.faults: dict[str, int] = {}
        """How often each project's next preparations fail by a fault of the machine."""
        self.refs: list[MinerRef] = []
        self.frozen: dict[int, list[MinerRef]] = {}
        """What each round's close moved out of the miners' refs, as the repository keeps it."""
        self.heads_read = 0
        self.unreadable: set[str] = set()
        """Commits whose tree cannot be read just now."""
        self.merge_errors: list[Exception] = []
        """What the next merges raise, one each, before one goes through."""
        self.values: dict[str, float] = {}
        self.evaluated: list[str] = []
        self.merged: list[tuple[str, int]] = []
        self.unchecked: set[str] = set()
        """Commits whose check on a staging head that moved cannot run."""
        self.errors_left = 0
        self.updates = 0

    def projects(self, commit: str | None = None) -> tuple[str, ...]:
        if commit is None:
            self.heads_read += 1
        return (PDF, AUDIO)

    def staging_head(self) -> str:
        self.heads_read += 1
        return self.head

    def tree_of(self, commit: str) -> str:
        if commit in self.unreadable:
            raise HarnessError(ErrorCode.VALIDATOR_REPO, f"cannot read {commit}")
        return "same-tree" if commit.startswith("twin") else f"tree-{commit}"

    def base_ready(self, commit: str, project: str) -> bool:
        return (commit, project) in self.ready or project in self.reusable

    def prepare(self, commit: str, project: str) -> None:
        self.prepared.append((commit, project))
        if project in self.broken:
            raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "the build failed")
        if self.faults.get(project):
            self.faults[project] -= 1
            raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, "the build was killed")
        self.ready.add((commit, project))

    def owner_update(self) -> None:
        self.updates += 1
        self.head = "owner-commit"

    def freeze(self, number: int, project: str | None) -> list[MinerRef]:
        moved = [ref for ref in self.refs if project is None or ref.project == project]
        self.refs = [ref for ref in self.refs if ref not in moved]
        self.frozen.setdefault(number, []).extend(moved)
        return [ref for ref in self.frozen[number] if project is None or ref.project == project]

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
        if self.merge_errors:
            raise self.merge_errors.pop(0)
        if winner["commit_sha"] in self.unchecked:
            raise CheckDidNotRunError(f"the check of submission {winner['id']} did not run")
        self.merged.append((winner["commit_sha"], number))
        self.head = f"merged-{winner['commit_sha']}"
        return int(winner["id"])

    def after_round(self, number: int, merged: bool) -> None:
        pass


def machine(tmp_path: Path) -> tuple[RoundMachine, FakeOps, Clock, Store]:
    store, ops, clock = Store(tmp_path / "db.sqlite"), FakeOps(), Clock()
    return RoundMachine(store, ops, lambda: 60, clock), ops, clock, store


def settle(rounds: RoundMachine) -> None:
    """Runs both threads' steps until neither has anything left to do."""
    while rounds.tick() or rounds.work():
        pass


def test_each_project_opens_its_own_round_once_its_base_is_ready(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    ops.ready.discard(("base1", AUDIO))
    assert rounds.tick()
    pdf = store.current_round(PDF)
    assert (pdf["number"], pdf["project"], pdf["status"], pdf["base_commit"]) == (
        1, PDF, "open", "base1",
    )  # fmt: skip
    assert store.current_round(AUDIO) is None
    assert rounds.work()
    assert ops.prepared == [("base1", AUDIO)]
    assert rounds.tick()
    audio = store.current_round(AUDIO)
    assert (audio["id"], audio["number"]) == (2, 1), "each project numbers its rounds from 1"
    assert not rounds.tick() and not rounds.work()
    clock.now += timedelta(minutes=61)
    assert rounds.tick()


def test_an_empty_round_is_done_at_once_and_the_next_opens_on_the_same_base(
    tmp_path: Path,
) -> None:
    rounds, _ops, clock, store = machine(tmp_path)
    settle(rounds)
    clock.now += timedelta(minutes=61)
    rounds.tick()
    assert store.round(1)["status"] == "done"
    rounds.tick()
    assert store.current_round(PDF)["number"] == 2
    assert store.current_round(PDF)["base_commit"] == "base1"


def test_one_projects_evaluation_does_not_hold_up_another_projects_rounds(
    tmp_path: Path,
) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "pdf-change")]
    ops.values = {"pdf-change": 5.0}
    clock.now += timedelta(minutes=61)
    rounds.tick()
    assert store.round(1)["status"] == "evaluating"
    assert store.round(2)["status"] == "done"
    rounds.tick()
    audio = store.current_round(AUDIO)
    assert (audio["number"], audio["status"]) == (2, "open"), "audio goes on while pdf evaluates"
    ops.reusable.add(AUDIO)
    settle(rounds)
    assert ops.merged == [("pdf-change", 1)]
    pdf = store.current_round(PDF)
    assert (pdf["number"], pdf["base_commit"]) == (2, "merged-pdf-change")
    assert ops.prepared == [("merged-pdf-change", PDF)], "only the merged project is tested again"
    assert store.current_round(AUDIO)["number"] == 2, "audio's open round keeps its own clock"


def test_the_best_submission_merges_and_twins_are_evaluated_once(tmp_path: Path) -> None:
    rounds, ops, _clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [
        MinerRef("a", PDF, "twin-a"),
        MinerRef("b", PDF, "twin-b"),
        MinerRef("c", PDF, "best"),
        MinerRef("d", PDF, "base1"),
        MinerRef("e", AUDIO, "audio-work"),
    ]
    ops.values = {"twin-a": 5.0, "twin-b": 5.0, "best": 9.0}
    store.record_push("b", PDF, "twin-b", "2026-01-01T00:01:00+00:00")
    store.record_push("a", PDF, "twin-a", "2026-01-01T00:02:00+00:00")
    assert rounds.close_now(PDF) == [PDF]
    rounds.tick()
    while store.round(1)["status"] != "done":
        rounds.work()
    rows = {row["commit_sha"]: row for row in store.submissions(1)}
    assert set(rows) == {"twin-a", "twin-b", "best"}
    assert sorted(ops.evaluated) == ["best", "twin-a"]
    assert ops.merged == [("best", 1)]
    assert [rows[c]["rank"] for c in ("best", "twin-b", "twin-a")] == [1, 2, 3]
    assert [ref.commit for ref in ops.refs] == ["audio-work"], "audio's push waits for its close"
    settle(rounds)
    assert store.current_round(PDF)["base_commit"] == "merged-best"


def test_work_cut_short_by_a_stop_is_no_result_and_runs_again(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "work")]
    ops.values = {"work": 5.0}
    clock.now += timedelta(minutes=61)
    rounds.tick()

    stopped = [True]
    rounds.stopping = lambda: stopped[0]
    ops.values = {}  # what a check reports once its commands are ended: a failure
    assert rounds.work()
    row = store.submissions(1)[0]
    assert (row["status"], row["attempts"], row["code"]) == ("queued", 0, None)
    assert store.round(1)["status"] == "evaluating"

    stopped[0] = False
    ops.values = {"work": 5.0}
    assert rounds.work()
    assert store.submissions(1)[0]["status"] == "scored"
    stopped[0] = True
    assert rounds.work()
    assert store.round(1)["status"] == "evaluating", "a merge cut short leaves the round to finish"
    stopped[0] = False
    settle(rounds)
    assert store.round(1)["status"] == "done"
    assert ops.merged[-1] == ("work", 1)


def test_a_merge_stopped_by_a_check_that_cannot_run_is_kept_until_a_later_round_merges(
    tmp_path: Path,
) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "work"), MinerRef("b", AUDIO, "other")]
    ops.values = {"work": 5.0, "other": 5.0}
    ops.unchecked = {"work"}
    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert store.round(1)["status"] == "done", "the round ends without a merge"
    assert ops.merged == [("other", 2)], "the other project's merge goes on"
    assert rounds.merge_problems == {
        PDF: "pdf-toolkit: round 1 merged nothing: the check of submission 1 did not run"
    }
    assert store.current_round(PDF)["number"] == 2, "its next round opens all the same"

    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert rounds.merge_problems == {PDF: rounds.merge_problems[PDF]}, "no submissions: it stays"
    ops.refs = [MinerRef("a", PDF, "again")]
    ops.values = {"again": 5.0}
    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert ops.merged[-1][0] == "again" and rounds.merge_problems == {}


def test_validator_errors_are_retried_once_then_left_out(tmp_path: Path) -> None:
    rounds, ops, _clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "flaky")]
    ops.values = {"flaky": 4.0}
    ops.errors_left = 2
    rounds.close_now(PDF)
    rounds.tick()
    while store.round(1)["status"] != "done":
        rounds.work()
    row = store.submissions(1)[0]
    assert (row["status"], row["attempts"]) == ("error", 2)
    assert ops.merged == []


def test_owner_updates_apply_at_once_and_open_rounds_keep_their_base(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    rounds.update_pending = True
    assert rounds.work()
    assert ops.updates == 1
    assert store.current_round(PDF)["base_commit"] == "base1"
    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert {store.current_round(p)["base_commit"] for p in (PDF, AUDIO)} == {"owner-commit"}
    assert sorted(ops.prepared) == [("owner-commit", AUDIO), ("owner-commit", PDF)]


def test_a_head_that_left_an_open_round_behind_is_prepared_while_the_round_is_open(
    tmp_path: Path,
) -> None:
    """As after a direct merge: the round keeps its base, and what the head fails shows at once."""
    rounds, ops, _clock, store = machine(tmp_path)
    settle(rounds)
    assert ops.prepared == []
    ops.head, ops.broken = "direct", {AUDIO}
    settle(rounds)
    assert sorted(ops.prepared) == [("direct", AUDIO), ("direct", PDF)]
    assert {store.current_round(p)["base_commit"] for p in (PDF, AUDIO)} == {"base1"}
    assert {store.current_round(p)["status"] for p in (PDF, AUDIO)} == {"open"}
    assert "audio-editor: its next round cannot open" in rounds.problems[AUDIO]
    ops.head, ops.broken = "repaired", set()
    settle(rounds)
    assert AUDIO not in rounds.problems and ("repaired", AUDIO) in ops.prepared


def test_a_project_whose_base_fails_waits_for_staging_to_move(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.head, ops.broken = "next", {AUDIO}
    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert ops.prepared == [("next", PDF), ("next", AUDIO)]
    assert store.current_round(PDF)["base_commit"] == "next"
    assert store.current_round(AUDIO)["status"] == "done"
    assert "audio-editor: its next round cannot open" in rounds.problems[AUDIO]
    ops.head, ops.broken = "fixed", set()
    settle(rounds)
    assert store.current_round(AUDIO)["base_commit"] == "fixed"
    assert AUDIO not in rounds.problems


def test_a_base_the_machine_kept_from_being_prepared_is_tried_again_a_few_times(
    tmp_path: Path,
) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.head, ops.faults = "next", {AUDIO: 1}
    clock.now += timedelta(minutes=61)
    settle(rounds)
    assert ops.prepared == [("next", PDF), ("next", AUDIO)], "not again before the wait is over"
    assert f"tried again in {RETRY_MINUTES} minutes: the build was killed" in rounds.problems[AUDIO]
    clock.now += timedelta(minutes=RETRY_MINUTES)
    settle(rounds)
    assert ops.prepared[2:] == [("next", AUDIO)]
    assert store.current_round(AUDIO)["base_commit"] == "next" and AUDIO not in rounds.problems

    ops.head, ops.faults = "later", {AUDIO: 99}
    clock.now += timedelta(minutes=61)
    for _ in range(RETRIES + 3):
        settle(rounds)
        clock.now += timedelta(minutes=RETRY_MINUTES)
    assert ops.prepared.count(("later", AUDIO)) == RETRIES + 1, "a fault that stays ends the tries"
    assert "its next round cannot open" in rounds.problems[AUDIO]


def test_a_round_every_project_shared_closes_at_once_before_project_rounds_open(
    tmp_path: Path,
) -> None:
    rounds, ops, _clock, store = machine(tmp_path)
    store._run(
        "INSERT INTO rounds (id, number, base_commit, opens_at, closes_at, status) VALUES (9, 9, 'base1', ?, ?, 'open')",
        "2026-01-01T00:00:00+00:00", "2026-01-01T09:00:00+00:00",
    )  # fmt: skip
    ops.refs = [MinerRef("a", PDF, "pdf-change"), MinerRef("b", AUDIO, "audio-change")]
    ops.values = {"pdf-change": 3.0, "audio-change": 4.0}
    assert rounds.tick()
    assert store.round(9)["status"] == "evaluating"
    assert store.current_round(PDF) is None and store.current_round(AUDIO) is None
    while store.round(9)["status"] != "done":
        rounds.work()
    assert sorted(ops.merged) == [("audio-change", 9), ("pdf-change", 9)]
    settle(rounds)
    assert (store.current_round(PDF)["id"], store.current_round(PDF)["number"]) == (10, 1)
    assert (store.current_round(AUDIO)["id"], store.current_round(AUDIO)["number"]) == (11, 1)


def test_closing_now_closes_one_project_or_every_project(tmp_path: Path) -> None:
    rounds, _ops, _clock, store = machine(tmp_path)
    settle(rounds)
    assert rounds.close_now(AUDIO) == [AUDIO]
    rounds.tick()
    assert (store.round(1)["status"], store.round(2)["status"]) == ("open", "done")
    rounds.tick()
    assert rounds.close_now() == [PDF, AUDIO]


def test_a_close_cut_short_after_the_refs_were_frozen_closes_again_with_its_submissions(
    tmp_path: Path,
) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "first"), MinerRef("b", PDF, "second")]
    ops.values = {"first": 3.0, "second": 5.0}
    ops.unreadable = {"second"}
    clock.now += timedelta(minutes=61)
    with pytest.raises(HarnessError):
        rounds.tick()
    assert ops.refs == [], "the refs are frozen by then"
    assert store.round(1)["status"] == "open" and store.submissions(1) == []

    ops.unreadable = set()
    assert rounds.tick()
    assert store.round(1)["status"] == "evaluating"
    assert [row["commit_sha"] for row in store.submissions(1)] == ["first", "second"]
    assert store.close_round(1, []) == 2, "closing once more adds nothing"
    settle(rounds)
    assert ops.merged == [("second", 1)]


def test_a_round_whose_merge_keeps_failing_ends_without_one_and_says_why(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "work"), MinerRef("b", AUDIO, "other")]
    ops.values = {"work": 5.0, "other": 5.0}
    clock.now += timedelta(minutes=61)
    rounds.tick()
    while store.next_queued(1) or store.next_queued(2):
        rounds.work()
    ops.merge_errors = [OSError("ports 4177 and 4178 are taken")] * MAX_ATTEMPTS
    for _ in range(MAX_ATTEMPTS - 1):
        with pytest.raises(OSError, match="ports"):
            rounds.work()
        assert store.round(1)["status"] == "evaluating", "tried again after the worker's pause"
    assert rounds.work()
    assert store.round(1)["status"] == "done" and ops.merged == []
    assert rounds.merge_problems[PDF].startswith(
        f"pdf-toolkit: round 1 merged nothing: its merge failed {MAX_ATTEMPTS} times, last with "
        "OSError: ports 4177 and 4178 are taken"
    )
    settle(rounds)
    assert ops.merged == [("other", 2)], "the other project's round is not held up"


def test_a_merge_error_while_the_sim_stops_is_not_counted(tmp_path: Path) -> None:
    rounds, ops, clock, store = machine(tmp_path)
    settle(rounds)
    ops.refs = [MinerRef("a", PDF, "work")]
    ops.values = {"work": 5.0}
    clock.now += timedelta(minutes=61)
    rounds.tick()
    rounds.work()
    stopped = [True]
    rounds.stopping = lambda: stopped[0]
    ops.merge_errors = [OSError("killed")] * MAX_ATTEMPTS
    for _ in range(MAX_ATTEMPTS):
        assert rounds.work()
    assert store.round(1)["status"] == "evaluating" and rounds.merge_problems == {}
    stopped[0] = False
    settle(rounds)
    assert ops.merged == [("work", 1)]


def test_an_idle_pass_of_the_worker_reads_the_staging_head_once(tmp_path: Path) -> None:
    rounds, ops, _clock, _store = machine(tmp_path)
    settle(rounds)
    ops.heads_read = 0
    assert not rounds.work()
    assert ops.heads_read == 1
