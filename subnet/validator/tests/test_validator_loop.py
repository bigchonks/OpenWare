"""The validator loop against a scripted coordinator: no chain, no harness, no git."""

import subprocess
import threading
from pathlib import Path
from typing import Any

import httpx
import pytest

from openware_chain.coordinator_client import CoordinatorError
from openware_chain.keys import dev_keys
from openware_harness.sandbox.lanes import Lane, Lanes
from openware_shared.ledger import GENESIS, Record, digest, make_record
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.sealing import (
    Bundle,
    CommitmentEntry,
    SealError,
    encode_commitment,
    new_key,
    seal,
    sha256,
)
from openware_validator import loop as validator_loop
from openware_validator.loop import (
    MainNotPublishedError,
    Validator,
    ValidatorSettings,
)
from openware_validator.tasks import Task

COORDINATOR, V1 = dev_keys("//Coordinator"), dev_keys("//V1")
MAIN = "a" * 40
LIMITS = load_scoring(find_root(Path(__file__))).limits


def extend(ledger: list[Record], kind: str, number: int, body: dict[str, Any]) -> None:
    previous = ledger[-1].hash if ledger else GENESIS
    ledger.append(
        make_record(
            len(ledger), kind, number, body, previous, COORDINATOR.sign, COORDINATOR.hotkey_ss58
        )
    )


def scored(submission_id: str, value: float, submission_score: float) -> dict[str, Any]:
    return {
        "submission_id": submission_id,
        "hotkey": "m",
        "coldkey": "c",
        "project": "p",
        "status": "scored",
        "value": value,
        "submission_score": submission_score,
        "report_hashes": [],
    }


ROUND = {
    "validators": [{"hotkey": V1.hotkey_ss58, "stake": 10}],
    "main_commit": MAIN,
    "length_seconds": 3600,
    "half_life_hours": 24,
    "winner_boost": 0.5,
}


def published(submission_id: str, value: float) -> dict[str, Any]:
    """V1's report on a submission, as the coordinator publishes it."""
    report = {
        "submission": {"id": submission_id, "main_commit": MAIN},
        "status": "scored",
        "value": value,
        "submission_score": round(value / (value + 20), 4),
        "criteria": [],
        "similarity": {"score": 0},
    }
    sha = digest(report)
    return {
        "submission_id": submission_id,
        "validator": V1.hotkey_ss58,
        "report": report,
        "report_sha256": sha,
        "signature": V1.sign(bytes.fromhex(sha)).hex(),
    }


CLAIMS: dict[str, float] = {}
"""What each submission's bundle claims, by its id."""


def task(submission_id: str, project: str = "pdf-toolkit", claim: float = 0.9) -> dict[str, Any]:
    CLAIMS[submission_id] = claim
    return {
        "submission_id": submission_id,
        "project": project,
        "hotkey": "m",
        "coldkey": "c",
        "round_submitted": 4,
        "commit_block": 40,
        "revealed_block": 50,
        "blob_sha256": "",
        "bundle_sha256": "",
        "key": "",
        "carry_over": False,
        "context": {},
    }


class FakeCoordinator:
    """The coordinator's API as the validator calls it. `refusals` are raised by the next report
    posts, in order; a path in `down` fails with 503."""

    coordinator_hotkey = COORDINATOR.hotkey_ss58

    def __init__(self) -> None:
        self.ledger: list[Record] = []
        self.reports: dict[int, list[dict[str, Any]]] = {}
        self.evaluating: dict[int, list[dict[str, Any]]] = {}
        self.fetched: list[str] = []
        self.posted: list[dict[str, Any]] = []
        self.refusals: list[Exception] = []
        self.down: set[str] = set()

    def get(self, path: str, **params: Any) -> Any:
        self.fetched.append(path)
        if path in self.down:
            raise CoordinatorError(503, "down")
        if path == "/v1/ledger":
            rows = [r.to_json() for r in self.ledger if r.seq > params["after"]]
            return rows[: params["limit"]]
        if path == "/v1/rounds":
            return [{"number": number} for number in self.evaluating]
        number = int(path.split("/")[3])
        if path.endswith("/evaluations"):
            info = {"validators": [{"hotkey": V1.hotkey_ss58}], "main_commit": MAIN}
            return {"round": info, "tasks": self.evaluating[number]}
        if number not in self.reports:
            raise CoordinatorError(404, "Reports are published once the round is finalized")
        return self.reports[number]

    def post_json_signed(self, path: str, body: dict[str, Any]) -> Any:
        if self.refusals:
            raise self.refusals.pop(0)
        self.posted.append(body)
        return {}

    def report_fetches(self) -> int:
        return sum(path.endswith("/reports") for path in self.fetched)


def opened(_number: int, given: Task) -> Bundle:
    return Bundle(given.project, {"score": CLAIMS[given.submission_id]}, "")


class Scripted:
    """A validator whose harness is replaced: it records what it evaluated and reports a score."""

    def __init__(
        self,
        tmp_path: Path,
        coordinator: FakeCoordinator,
        monkeypatch: pytest.MonkeyPatch,
        parallel: int = 1,
        scores: dict[str, float | None] | None = None,
    ) -> None:
        self.scores = scores or {}
        settings = ValidatorSettings(
            state=tmp_path / "state", cache=tmp_path / "cache", repo_url=""
        )
        self.validator = Validator(V1, None, coordinator, settings)  # type: ignore[arg-type]
        self.evaluated: list[str] = []
        self.weighted = 0
        monkeypatch.setattr(self.validator, "_fetch_main", lambda commit: None)
        monkeypatch.setattr(self.validator, "_lanes", lambda main: Lanes(LIMITS, parallel))
        monkeypatch.setattr(self.validator, "_opened", opened)
        monkeypatch.setattr(self.validator, "evaluate_task", self.evaluate)
        monkeypatch.setattr(self.validator, "set_weights", self.set_weights)

    def evaluate(self, evaluated: Task, _bundle: Bundle, main: str, lane: Lane) -> dict[str, Any]:
        self.evaluated.append(evaluated.submission_id)
        score = self.scores.get(evaluated.submission_id, 0.5)
        if score is None:
            return {"status": "failed", "value": 0.0, "submission_score": 0.0}
        return {"status": "scored", "value": 20.0, "submission_score": score}

    def set_weights(self) -> None:
        self.weighted += 1


@pytest.fixture
def coordinator() -> FakeCoordinator:
    return FakeCoordinator()


def test_a_report_that_could_not_be_posted_is_posted_again_without_a_second_evaluation(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("s1"), task("s2")]
    coordinator.refusals = [CoordinatorError(401, "stale"), httpx.ConnectError("reset")]
    first = Scripted(tmp_path, coordinator, monkeypatch)
    with pytest.raises(CoordinatorError, match="401"):
        first.validator.step()
    assert first.evaluated == ["s1"], "nothing more is evaluated while a report cannot be sent"

    restarted = Scripted(tmp_path, coordinator, monkeypatch)
    with pytest.raises(httpx.ConnectError):
        restarted.validator.step()
    assert restarted.evaluated == []

    restarted.validator.step()
    assert restarted.evaluated == ["s2"]
    assert [body["submission_id"] for body in coordinator.posted] == ["s1", "s2"]
    signed = bytes.fromhex(digest(coordinator.posted[0]["report"]))
    assert V1.hotkey.verify(signed, bytes.fromhex(coordinator.posted[0]["signature"]))
    state = restarted.validator.state
    assert state.reported == {"4:s1", "4:s2"} and state.held_reports() == []

    Scripted(tmp_path, coordinator, monkeypatch).validator.step()
    assert len(coordinator.posted) == 2


REPORT = {"status": "scored", "value": 20.0, "submission_score": 0.5}


def test_projects_are_tested_side_by_side_each_in_a_lane_of_its_own(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task(f"s{n}", f"p{n}") for n in range(6)]
    validator = Scripted(tmp_path, coordinator, monkeypatch, parallel=3).validator
    together = threading.Barrier(3, timeout=20)
    lanes: list[int] = []

    def evaluate(_task: Task, _bundle: Bundle, _main: str, lane: Lane) -> dict[str, Any]:
        lanes.append(lane.number)
        together.wait()
        return dict(REPORT)

    monkeypatch.setattr(validator, "evaluate_task", evaluate)
    validator.step()
    assert sorted(lanes[:3]) == [0, 1, 2]
    assert sorted(b["submission_id"] for b in coordinator.posted) == [f"s{n}" for n in range(6)]


def test_only_the_highest_claim_is_tested_when_it_is_true(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    names = {"low": 0.4, "clone": 0.8, "high": 0.8, "none": 0.0}
    coordinator.evaluating[4] = [task(name, claim=claim) for name, claim in names.items()]
    coordinator.evaluating[4][1]["commit_block"] = 60
    scripted = Scripted(tmp_path, coordinator, monkeypatch, scores={"high": 0.8})
    scripted.validator.step()
    assert scripted.evaluated == ["high"], "the clone came later, so it cannot win"
    posted = {body["submission_id"]: body["report"] for body in coordinator.posted}
    assert {name: report["status"] for name, report in posted.items()} == {
        "high": "scored", "clone": "untested", "low": "untested", "none": "untested",
    }  # fmt: skip
    assert posted["low"]["submission"] == {"id": "low", "main_commit": MAIN}


def test_a_claim_that_is_not_true_has_the_next_one_tested(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    claims = {"liar": 0.95, "second": 0.7, "third": 0.6, "fourth": 0.5}
    coordinator.evaluating[4] = [task(name, claim=claim) for name, claim in claims.items()]
    scores = {"liar": None, "second": 0.55, "third": 0.6}
    scripted = Scripted(tmp_path, coordinator, monkeypatch, scores=scores)
    scripted.validator.step()
    assert scripted.evaluated == ["liar", "second", "third"], (
        "0.6 is out of reach of a claim of 0.5"
    )
    [left] = [b for b in coordinator.posted if b["report"]["status"] == "untested"]
    assert left["submission_id"] == "fourth"


def test_a_restart_stops_where_the_round_would_have(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("s1", claim=0.8), task("s2", claim=0.7)]
    coordinator.refusals = [httpx.ConnectError("reset")]
    with pytest.raises(httpx.ConnectError):
        Scripted(tmp_path, coordinator, monkeypatch, scores={"s1": 0.8}).validator.step()
    restarted = Scripted(tmp_path, coordinator, monkeypatch)
    restarted.validator.step()
    assert restarted.evaluated == [], "the first one had proven its claim"
    assert [b["report"]["status"] for b in coordinator.posted] == ["scored", "untested"]


def test_an_evaluation_that_raises_does_not_keep_other_projects_from_their_reports(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("bad"), task("s1", "p1"), task("s2", "p2")]
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator

    def evaluate(evaluated: Task, _bundle: Bundle, _main: str, _lane: Lane) -> dict[str, Any]:
        if evaluated.submission_id == "bad":
            raise UnicodeError("broken")
        return dict(REPORT)

    monkeypatch.setattr(validator, "evaluate_task", evaluate)
    with pytest.raises(UnicodeError):
        validator.step()
    assert [body["submission_id"] for body in coordinator.posted] == ["s1", "s2"]


def test_nothing_more_is_evaluated_once_the_coordinator_says_the_round_is_closed(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("s1"), task("s2"), task("s3")]
    coordinator.refusals = [CoordinatorError(409, "closed")]
    scripted = Scripted(tmp_path, coordinator, monkeypatch)
    scripted.validator.step()
    assert scripted.evaluated == ["s1"] and coordinator.posted == []


def test_a_running_evaluation_is_stopped_when_its_round_closes(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("slow", claim=0.95), task("s2")]
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    monkeypatch.setattr(validator_loop, "ROUND_CHECK_SECONDS", 0.05)
    stopped = threading.Event()

    def evaluate(evaluated: Task, _bundle: Bundle, _main: str, _lane: Lane) -> dict[str, Any]:
        assert evaluated.submission_id == "slow", "nothing starts after the round closed"
        del coordinator.evaluating[4]
        assert stopped.wait(20), "its containers are removed"
        return {"status": "error", "submission_score": 0.0}

    monkeypatch.setattr(validator, "evaluate_task", evaluate)
    monkeypatch.setattr(validator_loop, "stop_lanes", lambda _work: stopped.set())
    validator.step()
    assert coordinator.posted == [] and validator.state.held_reports() == []


@pytest.mark.parametrize("status", [400, 403, 404, 409, 413])
def test_a_report_the_coordinator_refuses_for_good_is_not_sent_or_evaluated_again(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch, status: int
) -> None:
    coordinator.evaluating[4] = [task("s1")]
    coordinator.refusals = [CoordinatorError(status, "refused")]
    scripted = Scripted(tmp_path, coordinator, monkeypatch)
    scripted.validator.step()
    scripted.validator.step()
    assert scripted.evaluated == ["s1"] and coordinator.posted == []
    assert scripted.validator.state.held_reports() == []


def test_weights_and_reports_do_not_hold_each_other_back(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.evaluating[4] = [task("s1")]
    coordinator.down = {"/v1/ledger"}
    scripted = Scripted(tmp_path, coordinator, monkeypatch)
    with pytest.raises(CoordinatorError, match="503"):
        scripted.validator.step()
    assert scripted.weighted == 0 and len(coordinator.posted) == 1

    coordinator.down = set()
    coordinator.evaluating[4].append(task("s2"))
    coordinator.refusals = [CoordinatorError(500, "broken")]
    with pytest.raises(CoordinatorError, match="500"):
        scripted.validator.step()
    assert scripted.weighted == 1, "weights are set before the report that fails"


class StopsAfter(threading.Event):
    """Records each wait instead of sleeping, and stops the loop after a number of them."""

    def __init__(self, waits: int) -> None:
        super().__init__()
        self.left = waits
        self.waited: list[float | None] = []

    def wait(self, timeout: float | None = None) -> bool:
        self.waited.append(timeout)
        self.left -= 1
        if not self.left:
            self.set()
        return self.is_set()


def test_failed_steps_are_retried_ever_more_slowly_until_one_succeeds(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    outcomes = [True] * 6 + [False] * 2

    def step() -> None:
        if outcomes.pop(0):
            raise CoordinatorError(503, "down")

    monkeypatch.setattr(validator, "step", step)
    validator.stopping = StopsAfter(8)
    validator.run()
    assert validator.stopping.waited == [4, 8, 16, 32, 60, 60, 2, 2]


def test_a_main_the_repository_does_not_hold_yet_is_waited_for_without_an_error(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    origin = tmp_path / "origin.git"
    subprocess.run(["git", "init", "--quiet", "--bare", str(origin)], check=True)
    settings = ValidatorSettings(
        state=tmp_path / "state", cache=tmp_path / "cache", repo_url=str(origin)
    )
    validator = Validator(V1, None, FakeCoordinator(), settings)  # type: ignore[arg-type]
    with pytest.raises(MainNotPublishedError):
        validator._fetch_main("1" * 40)

    def step() -> None:
        validator._fetch_main("1" * 40)

    validator.step = step  # type: ignore[method-assign]
    validator.stopping = StopsAfter(1)
    validator.run()
    assert [(r.levelname, r.exc_info) for r in caplog.records] == [("WARNING", None)]


def five_records() -> list[Record]:
    ledger: list[Record] = []
    for number in (1, 2):
        extend(ledger, "submission", number, scored(f"s{number}", 20.0, 0.5))
        extend(ledger, "round", number, ROUND)
    extend(ledger, "submission", 3, scored("s3", 20.0, 0.5))
    return ledger


def test_the_whole_ledger_is_fetched_before_weights_are_set(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("openware_validator.loop.LEDGER_PAGE", 2)
    coordinator.ledger = five_records()
    scripted = Scripted(tmp_path, coordinator, monkeypatch)
    scripted.validator.step()
    assert scripted.validator.state.ledger == coordinator.ledger
    assert coordinator.fetched.count("/v1/ledger") == 3 and scripted.weighted == 1
    assert Scripted(tmp_path, coordinator, monkeypatch).validator.state.ledger == coordinator.ledger


def test_a_validator_that_is_stopping_sets_no_weights_from_part_of_the_ledger(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("openware_validator.loop.LEDGER_PAGE", 2)
    coordinator.ledger = five_records()
    scripted = Scripted(tmp_path, coordinator, monkeypatch)
    get = coordinator.get

    def stopping_after_a_page(path: str, **params: Any) -> Any:
        scripted.validator.stopping.set()
        return get(path, **params)

    monkeypatch.setattr(coordinator, "get", stopping_after_a_page)
    scripted.validator.step()
    assert len(scripted.validator.state.ledger) == 2 and scripted.weighted == 0


def test_a_ledger_page_that_does_not_follow_the_last_one_is_refused(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("openware_validator.loop.LEDGER_PAGE", 2)
    first_page = [record.to_json() for record in five_records()[:2]]
    monkeypatch.setattr(coordinator, "get", lambda path, **params: first_page)
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    with pytest.raises(RuntimeError, match="does not verify"):
        validator.sync_ledger()
    assert len(validator.state.ledger) == 2


def test_a_torn_ledger_file_is_fetched_again_and_a_report_does_not_rewrite_it(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator.ledger = five_records()
    coordinator.reports = {1: [published("s1", 20.0)], 2: [published("s2", 20.0)]}
    coordinator.evaluating[4] = [task("s1")]
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    stored = validator.state.ledger_path
    assert validator.sync_ledger() and validator.verified_records() == coordinator.ledger
    written = stored.stat()
    validator.report()
    assert coordinator.posted, "a report was settled"
    assert (stored.stat().st_ino, stored.stat().st_mtime_ns) == (
        written.st_ino,
        written.st_mtime_ns,
    )
    assert [path.name for path in stored.parent.iterdir() if path.suffix == ".tmp"] == []

    stored.write_text(stored.read_text()[:100])
    restarted = Scripted(tmp_path, coordinator, monkeypatch).validator
    assert restarted.state.ledger == [] and restarted.state.checked == {}
    assert restarted.state.reported == {"4:s1"}
    assert restarted.sync_ledger() and restarted.state.ledger == coordinator.ledger

    restarted.state.path.write_text(restarted.state.path.read_text()[:20])
    with pytest.raises(ValueError, match=r"Unterminated|Expecting"):
        Scripted(tmp_path, coordinator, monkeypatch)


def test_a_finalized_round_is_checked_against_its_reports_once(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    extend(coordinator.ledger, "submission", 1, scored("s", 99.0, 0.9))
    extend(coordinator.ledger, "round", 1, ROUND)
    extend(coordinator.ledger, "submission", 2, scored("open", 5.0, 0.2))
    coordinator.reports[1] = [published("s", 20.0)]
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    validator.sync_ledger()
    first = validator.verified_records()
    assert (first[0].body["value"], first[0].body["submission_score"]) == (20.0, 0.5)
    assert first[1:] == coordinator.ledger[1:], "a round that is still open is left alone"
    assert validator.verified_records() == first

    restarted = Scripted(tmp_path, coordinator, monkeypatch).validator
    assert restarted.verified_records() == first
    assert coordinator.report_fetches() == 1, "neither a second weight set nor a restart refetches"

    # A record added to the round after it was checked is checked too: no report backs it.
    extend(coordinator.ledger, "submission", 1, scored("late", 50.0, 0.7))
    restarted.sync_ledger()
    late = restarted.verified_records()[-1]
    assert (late.body["status"], late.body["submission_score"]) == ("error", 0.0)
    assert restarted.verified_records()[0] == first[0] and coordinator.report_fetches() == 2


def test_a_round_whose_reports_cannot_be_fetched_is_checked_on_the_next_try(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    for number in (1, 2):
        extend(coordinator.ledger, "submission", number, scored(f"s{number}", 99.0, 0.9))
        extend(coordinator.ledger, "round", number, ROUND)
    coordinator.reports[1] = [published("s1", 20.0)]
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    validator.sync_ledger()
    with pytest.raises(CoordinatorError, match="404"):
        validator.verified_records()

    coordinator.reports[2] = [published("s2", 20.0)]
    restarted = Scripted(tmp_path, coordinator, monkeypatch).validator
    assert [r.body["value"] for r in restarted.verified_records() if r.kind == "submission"] == [
        20.0,
        20.0,
    ]
    assert coordinator.report_fetches() == 3, "round 1 was kept from the failed pass"


class Reveals:
    def __init__(self, fields: list[bytes]) -> None:
        self.fields = fields

    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]:
        return [(data, 50) for data in self.fields]


def sealed(bundle_project: str) -> tuple[Task, bytes, Reveals]:
    """Task `s`, filed under pdf-toolkit and committed for it, with a bundle for `bundle_project`."""
    bundle = Bundle(bundle_project, {"project": bundle_project}, "diff").encode()
    key = new_key()
    blob = seal(bundle, key)
    entry = CommitmentEntry("pdf-toolkit", sha256(blob), sha256(bundle), key)
    digests = {"blob_sha256": sha256(blob).hex(), "bundle_sha256": sha256(bundle).hex()}
    made = Task.from_json(task("s") | digests | {"key": key.hex()})
    return made, blob, Reveals(encode_commitment(4, [entry]))


def test_a_verified_seal_is_kept_at_once_for_when_the_chain_has_forgotten_the_reveal(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    made, blob, reveals = sealed("pdf-toolkit")
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    validator.chain = reveals
    assert validator._verified_bundle(made, blob).patch == "diff"

    restarted = Scripted(tmp_path, coordinator, monkeypatch).validator
    assert restarted.state.verified == {"s": [made.blob_sha256, made.bundle_sha256, made.key]}
    assert restarted._verified_bundle(made, blob).patch == "diff", "no chain is asked again"


def test_a_carried_over_bundle_for_another_project_than_its_task_is_refused(
    tmp_path: Path, coordinator: FakeCoordinator, monkeypatch: pytest.MonkeyPatch
) -> None:
    carried, blob, _ = sealed("example")
    validator = Scripted(tmp_path, coordinator, monkeypatch).validator
    validator.state.verified["s"] = [carried.blob_sha256, carried.bundle_sha256, carried.key]
    with pytest.raises(SealError, match="The bundle is for example, the task for pdf-toolkit"):
        validator._verified_bundle(carried, blob)
