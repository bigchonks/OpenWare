import threading
import time
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from coordinator.tests.loop_fixture import Loop
from e2e.scenario import change_files
from openware_chain.keys import verify
from openware_coordinator import owner_merges
from openware_coordinator.api import BODY_LIMIT
from openware_coordinator.models import FixedBug, MetCriterion, OwnerMerge, Submission
from openware_coordinator.owner_merges import OwnerMergeWorker
from openware_harness.git import run_git
from openware_harness.pipeline import build_only, main_outcomes
from openware_shared.ledger import Record, banned_coldkeys, chain_problems, replay_scores

pytestmark = pytest.mark.loop

ADMIN = {"authorization": "Bearer secret"}
STEPS = ("one", "two", "three")
BUG = "example.convert.bug-empty-input"


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    lp = Loop(tmp_path, ["Alice", "Bob"])
    lp.worker.tick()
    return lp


@pytest.fixture
def worker(loop: Loop) -> OwnerMergeWorker:
    return OwnerMergeWorker(loop.coordinator)


def added(path: str, lines: list[str]) -> str:
    hunk = "".join(f"+{line}\n" for line in lines)
    return (
        f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n"
        f"@@ -0,0 +1,{len(lines)} @@\n{hunk}"
    )


def removed(path: str, lines: list[str]) -> str:
    hunk = "".join(f"-{line}\n" for line in lines)
    return (
        f"diff --git a/{path} b/{path}\ndeleted file mode 100644\n--- a/{path}\n+++ /dev/null\n"
        f"@@ -1,{len(lines)} +0,0 @@\n{hunk}"
    )


def files(project: str, directory: str, meets: list[str]) -> dict[str, list[str]]:
    """One source file of the project whose markers meet `meets`, without its closing blank."""
    found, _ = change_files(project, directory, meets, f"owner-{directory}", "0" * 40)
    return {path: lines[:-1] for path, lines in found.items()}


def send(loop: Loop, project: str, patch: str, reason: str = "foundation") -> Any:
    body = {"project": project, "base_commit": loop.main(), "patch": patch, "reason": reason}
    return loop.http.post("/v1/admin/merges", json=body, headers=ADMIN)


def queue(loop: Loop, project: str, directory: str, meets: list[str]) -> int:
    patch = "".join(added(path, lines) for path, lines in files(project, directory, meets).items())
    response = send(loop, project, patch)
    assert response.status_code == 200, response.text
    merge_id: int = response.json()["id"]
    return merge_id


def state(loop: Loop, merge_id: int) -> dict[str, Any]:
    found: dict[str, Any] = loop.http.get(f"/v1/admin/merges/{merge_id}", headers=ADMIN).json()
    return found


def ledger(loop: Loop) -> list[Record]:
    return [Record.from_json(r) for r in loop.http.get("/v1/ledger").json()]


def met(loop: Loop, project: str) -> set[str]:
    listed = loop.http.get("/v1/spec").json()["projects"][project]
    criteria = {c["id"] for f in listed["features"] for c in f["criteria"] if c["met"]}
    return criteria | {b["id"] for b in listed["bugs"] if b["fixed"]}


def test_an_owner_merge_reaches_main_without_a_round_and_the_spec_and_ledger_say_so(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    criteria = [f"example.convert.{step}" for step in STEPS]
    patch = "".join(added(p, body) for p, body in files("example", "convert", criteria).items())
    body = {"project": "example", "base_commit": loop.main(), "patch": patch, "reason": "start"}
    assert loop.http.post("/v1/admin/merges", json=body).status_code == 401
    assert loop.http.get("/v1/admin/merges/1").status_code == 401
    assert loop.http.get("/v1/admin/merges/1", headers=ADMIN).status_code == 404
    before = loop.main()
    merge_id = queue(loop, "example", "convert", [*criteria, BUG])
    assert state(loop, merge_id)["status"] == "queued" and loop.main() == before

    assert worker.step() is True
    assert worker.step() is False, "nothing is left to do"

    found = state(loop, merge_id)
    assert (found["status"], found["recorded"], found["message"]) == ("merged", True, "")
    assert (found["main_before"], found["commit"]) == (before, loop.main())
    assert (found["criteria"], found["bugs"]) == (sorted(criteria), [BUG])
    assert (found["reopened_criteria"], found["reopened_bugs"]) == ([], [])
    author, message = run_git(loop.bare, "log", "-1", "--format=%an%x00%B", "main").split("\x00")
    assert author == "Owner"
    assert message.strip().splitlines() == [
        "Owner merge: example",
        "",
        "foundation",
        "",
        f"Owner-merge: {merge_id}",
    ]
    assert met(loop, "example") == {*criteria, BUG}

    records = ledger(loop)
    assert [r.kind for r in records] == ["control"]
    assert records[0].body == {
        "action": "owner_merge",
        "target": "example",
        "reason": "foundation",
        "owner_merge": merge_id,
        "commit": loop.main(),
        "main_before": before,
        "criteria": sorted(criteria),
        "bugs": [BUG],
        "reopened_criteria": [],
        "reopened_bugs": [],
    }
    assert chain_problems(records, loop.coordinator.keys.hotkey_ss58, verify) == []
    with loop.coordinator.sessions() as session:
        assert session.query(Submission).count() == 0, "an owner merge is no submission"
    assert loop.http.get("/v1/scores").json() == {"scores": [], "weights": {}, "flags": []}
    dashboard = loop.http.get("/v1/dashboard", headers=ADMIN).json()
    assert [m["id"] for m in dashboard["owner_merges"]] == [merge_id]
    assert "patch" not in dashboard["owner_merges"][0]


def test_a_later_owner_merge_opens_again_what_main_no_longer_meets(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    criteria = [f"example.export.{step}" for step in STEPS]
    first = queue(loop, "example", "export", criteria)
    worker.step()
    assert met(loop, "example") == set(criteria)

    patch = "".join(removed(p, body) for p, body in files("example", "export", criteria).items())
    second = send(loop, "example", patch, "start over").json()["id"]
    worker.step()

    found = state(loop, second)
    assert (found["status"], found["criteria"]) == ("merged", [])
    assert found["reopened_criteria"] == sorted(criteria)
    assert met(loop, "example") == set()
    actions = [(r.body["owner_merge"], r.body["reopened_criteria"]) for r in ledger(loop)]
    assert actions == [(first, []), (second, sorted(criteria))]


def test_a_merge_also_lists_what_an_earlier_push_of_the_owner_brought(
    loop: Loop, worker: OwnerMergeWorker, monkeypatch: pytest.MonkeyPatch
) -> None:
    exported = [f"example.export.{step}" for step in STEPS]
    converted = [f"example.convert.{step}" for step in STEPS]
    clone = loop.tmp / "owner"
    run_git(loop.tmp, "clone", "--quiet", str(loop.bare), clone.name)
    for path, lines in files("example", "export", exported).items():
        (clone / path).parent.mkdir(parents=True, exist_ok=True)
        (clone / path).write_text("\n".join(lines) + "\n")
    run_git(clone, "add", "--all")
    identity = ("-c", "user.name=Owner", "-c", "user.email=owner@localhost")
    run_git(clone, *identity, "commit", "--quiet", "-m", "Owner update")
    run_git(clone, "push", "--quiet", "origin", "HEAD:refs/heads/main")
    assert met(loop, "example") == set(), "a push alone is not counted"

    runs: list[str] = []

    def counted(config: Any, project: str) -> dict[str, str]:
        runs.append(project)
        return main_outcomes(config, project)

    monkeypatch.setattr(owner_merges, "main_outcomes", counted)
    merge_id = queue(loop, "example", "convert", converted)
    worker.step()
    assert state(loop, merge_id)["criteria"] == sorted([*exported, *converted])
    assert met(loop, "example") == {*exported, *converted}
    assert runs == ["example"], "with nothing to open again, the tests run once"


def test_two_projects_with_the_same_ids_are_counted_apart(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    criteria = [f"example.convert.{step}" for step in STEPS]
    with loop.coordinator.sessions.begin() as session:
        for criterion in criteria:
            session.add(MetCriterion(criterion=criterion, project="pdf-toolkit", round=0))
        session.add(FixedBug(bug=BUG, project="pdf-toolkit", round=0))
    assert met(loop, "example") == set(), "what another project meets says nothing of this one"

    merge_id = queue(loop, "example", "convert", [*criteria, BUG])
    worker.step()
    found = state(loop, merge_id)
    assert (found["recorded"], found["criteria"], found["bugs"]) == (True, sorted(criteria), [BUG])
    assert met(loop, "example") == {*criteria, BUG}
    with loop.coordinator.sessions() as session:
        assert session.query(MetCriterion).count() == 2 * len(criteria)


def test_what_the_owner_measured_of_a_native_project_is_listed_and_in_the_ledger(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    passing = [f"example.export.{step}" for step in STEPS]

    def send_count(project: str, ids: list[str], headers: dict[str, str] = ADMIN) -> Any:
        body = {"project": project, "passing": ids, "reason": "measured on the dev sim"}
        return loop.http.post("/v1/admin/count", json=body, headers=headers)

    assert send_count("example", passing, {}).status_code == 401
    refused = send_count("example", passing)
    assert refused.status_code == 409 and "is tested here" in refused.json()["detail"]
    assert send_count("no-such", passing).status_code == 409

    known = loop.coordinator.projects()
    native = known | {"example": replace(known["example"], kind="native")}
    monkeypatch.setattr(loop.coordinator, "projects", lambda *_: native)
    assert "example.none" in send_count("example", ["example.none"]).json()["detail"]
    assert send_count("example", [*passing, BUG]).json() == {
        "criteria": sorted(passing),
        "bugs": [BUG],
    }
    assert met(loop, "example") == {*passing, BUG}
    assert send_count("example", passing).json() == {"criteria": [], "bugs": []}
    first = ledger(loop)[0]
    assert (first.kind, first.body["action"], first.body["commit"]) == (
        "control",
        "count",
        loop.main(),
    )
    signer = loop.coordinator.keys.hotkey_ss58
    assert chain_problems(ledger(loop), signer, verify) == []
    assert replay_scores(ledger(loop)) == {}


def test_a_change_out_of_scope_or_that_does_not_apply_is_refused_and_main_stays(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    before = loop.main()
    unknown = send(loop, "no-such", added("tools/no-such/src/a.ts", ["export const a = 1;"]))
    assert (unknown.status_code, unknown.json()["detail"]) == (409, "no-such is not a project")
    malformed = {"project": "example", "base_commit": "main", "patch": "x", "reason": ""}
    assert loop.http.post("/v1/admin/merges", json=malformed, headers=ADMIN).status_code == 422

    outside = send(loop, "example", added("tools/pdf-toolkit/src/a.ts", ["export const a = 1;"]))
    stale = send(loop, "example", removed("tools/example/src/gone.ts", ["export const a = 1;"]))
    good = queue(loop, "example", "convert", [f"example.convert.{step}" for step in STEPS])
    while worker.step():
        pass

    refused = [state(loop, response.json()["id"]) for response in (outside, stale)]
    assert [r["status"] for r in refused] == ["refused", "refused"]
    assert refused[0]["message"].startswith("MINER_SCOPE:")
    assert refused[1]["message"].startswith("MINER_PATCH_INVALID:")
    assert all(r["commit"] is None and not r["recorded"] for r in refused)
    assert state(loop, good)["status"] == "merged", "a refused merge does not hold up the next"
    assert run_git(loop.bare, "rev-list", "--count", f"{before}..main").strip() == "1"
    assert [r.body["owner_merge"] for r in ledger(loop)] == [good]


def test_a_change_may_be_as_large_as_an_upload(loop: Loop) -> None:
    limit = loop.coordinator.rounds().uploads.max_blob_kb * 1024
    assert loop.http.post("/v1/admin/merges", content=b"x" * (BODY_LIMIT + 1)).status_code != 413
    assert loop.http.post("/v1/admin/merges", content=b"x" * (limit + 1)).status_code == 413


def test_a_paused_project_still_takes_an_owner_merge(loop: Loop, worker: OwnerMergeWorker) -> None:
    pause = {"target": "example", "reason": "rebuilding"}
    assert loop.http.post("/v1/admin/controls/pause", json=pause, headers=ADMIN).status_code == 200
    merge_id = queue(loop, "example", "convert", [f"example.convert.{step}" for step in STEPS])
    worker.step()
    assert state(loop, merge_id)["status"] == "merged"


def test_a_merge_that_was_running_when_the_coordinator_stopped_is_made_once(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    criteria = [f"example.convert.{step}" for step in STEPS]
    pushed_id = queue(loop, "example", "convert", criteria)
    waiting_id = queue(loop, "example", "export", [f"example.export.{step}" for step in STEPS])
    before = loop.main()
    with loop.coordinator.sessions.begin() as session:
        row = session.get(OwnerMerge, pushed_id)
        assert row is not None
        row.status, row.main_before = "running", before
        session.flush()
        session.expunge(row)
    # The coordinator stops after the push and before the database hears of it.
    commit = owner_merges._push(loop.coordinator, row)
    assert loop.main() == commit and state(loop, pushed_id)["status"] == "running"

    while worker.step():
        pass

    found = state(loop, pushed_id)
    assert (found["status"], found["commit"], found["main_before"]) == ("merged", commit, before)
    assert found["criteria"] == sorted(criteria)
    assert state(loop, waiting_id)["status"] == "merged"
    assert run_git(loop.bare, "rev-list", "--count", f"{before}..main").strip() == "2"
    assert sorted(r.body["owner_merge"] for r in ledger(loop)) == [pushed_id, waiting_id]


def test_a_record_that_fails_leaves_the_merge_on_main_and_is_written_later(
    loop: Loop, worker: OwnerMergeWorker, monkeypatch: pytest.MonkeyPatch
) -> None:
    criteria = [f"example.convert.{step}" for step in STEPS]
    merge_id = queue(loop, "example", "convert", criteria)
    before = loop.main()

    def broken(*_: Any) -> dict[str, str]:
        raise OSError("disk full")

    monkeypatch.setattr(owner_merges, "main_outcomes", broken)
    assert worker.step() is True
    found = state(loop, merge_id)
    assert (found["status"], found["recorded"]) == ("merged", False)
    assert "disk full" in found["message"] and loop.main() != before
    assert ledger(loop) == [] and met(loop, "example") == set()

    monkeypatch.undo()
    assert worker.step() is False, "the record waits before it is tried again"
    worker._retry_at.clear()
    assert worker.step() is True
    found = state(loop, merge_id)
    assert (found["recorded"], found["message"], found["criteria"]) == (True, "", sorted(criteria))
    assert met(loop, "example") == set(criteria) and len(ledger(loop)) == 1


def test_a_round_in_progress_finalizes_after_an_owner_merge_in_its_project(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    alice = loop.miner_keys["Alice"].hotkey_ss58
    exported = [f"example.export.{step}" for step in STEPS]
    converted = [f"example.convert.{step}" for step in STEPS]
    loop.submit("Alice", [loop.bundle("Alice", "example", "export", exported)])
    number = loop.reveal_round()
    loop.worker.tick()
    loop.validate()
    round_main = loop.main()

    merge_id = queue(loop, "example", "convert", converted)
    worker.step()
    owner_commit = loop.main()
    assert owner_commit != round_main and state(loop, merge_id)["criteria"] == sorted(converted)

    loop.worker.tick()
    loop.validate()

    records = ledger(loop)
    assert [r.kind for r in records] == ["control", "submission", "merge", "round"]
    round_record = records[-1]
    assert round_record.body["merged"] == {"example": f"{number}-example-{alice}"}
    assert round_record.body["main_commit"] == round_main
    assert round_record.body["main_commit_after"] == loop.main()
    assert run_git(loop.bare, "merge-base", "--is-ancestor", owner_commit, "main") == ""
    assert met(loop, "example") == {*exported, *converted}

    # Validators replay scores and set weights from the same ledger: the owner's record earns
    # nothing and changes nothing they compute.
    without = [r for r in records if r.kind != "control"]
    assert replay_scores(records) == replay_scores(without) != {}
    assert {hotkey for hotkey, _ in replay_scores(records)} == {alice}
    assert banned_coldkeys(records) == set()
    weights = [loop.chain.weights[k.hotkey_ss58] for k in loop.validator_keys]
    assert weights[0] == pytest.approx(weights[1]) and weights[0]
    assert all(v.state.ledger[-1].seq == records[-1].seq for v in loop.validators)


def commit_on_main(loop: Loop, path: str) -> str:
    """Another writer's commit on main, such as a round's merge."""
    clone = loop.tmp / "other-writer"
    if not clone.exists():
        run_git(loop.tmp, "clone", "--quiet", str(loop.bare), clone.name)
    run_git(clone, "pull", "--quiet", "origin", "main")
    (clone / path).parent.mkdir(parents=True, exist_ok=True)
    (clone / path).write_text("export const other = 1;\n")
    run_git(clone, "add", "--all")
    identity = ("-c", "user.name=other", "-c", "user.email=other@localhost")
    run_git(clone, *identity, "commit", "--quiet", "-m", f"other writer: {path}")
    run_git(clone, "push", "--quiet", "origin", "HEAD:refs/heads/main")
    return loop.main()


@pytest.mark.parametrize(
    ("moved", "checks"),
    [("tools/pdf-toolkit/src/other.ts", 1), ("tools/example/src/other.ts", 2)],
)
def test_main_moving_during_the_check_is_followed_and_checked_again_in_the_same_project(
    loop: Loop, worker: OwnerMergeWorker, monkeypatch: pytest.MonkeyPatch, moved: str, checks: int
) -> None:
    calls: list[str] = []

    def checked(config: Any, submission: Any) -> Any:
        found = build_only(config, submission)
        if not calls:
            commit_on_main(loop, moved)
        calls.append(found.main_commit)
        return found

    monkeypatch.setattr(owner_merges, "build_only", checked)
    merge_id = queue(loop, "example", "convert", [f"example.convert.{step}" for step in STEPS])
    worker.step()

    found = state(loop, merge_id)
    assert found["status"] == "merged" and len(calls) == checks
    assert found["main_before"] == run_git(loop.bare, "rev-parse", "main^").strip()
    assert run_git(loop.bare, "log", "-1", "--format=%s", "main^").strip() == (
        f"other writer: {moved}"
    )
    assert (
        run_git(loop.bare, "show", "--format=", "--name-only", "main")
        .strip()
        .startswith("tools/example/src/features/convert/")
    )


def test_the_worker_thread_makes_queued_merges_until_it_is_stopped(
    loop: Loop, worker: OwnerMergeWorker
) -> None:
    runner = threading.Thread(target=worker.run, kwargs={"poll_seconds": 0.01}, daemon=True)
    runner.start()
    merge_id = queue(loop, "example", "convert", [f"example.convert.{step}" for step in STEPS])
    deadline = time.monotonic() + 30
    while not state(loop, merge_id)["recorded"] and time.monotonic() < deadline:
        time.sleep(0.05)
    worker.stopping.set()
    runner.join(10)
    assert not runner.is_alive() and state(loop, merge_id)["status"] == "merged"
