"""The validator loop: evaluate every revealed submission, post signed reports, set weights."""

import hashlib
import json
import logging
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from openware_chain.chain import Neuron
from openware_chain.coordinator_client import CoordinatorClient, CoordinatorError
from openware_chain.keys import Keys, verify
from openware_harness.config import HarnessConfig
from openware_harness.git import GitError, fetch_mirror, run_git
from openware_harness.pipeline import Submission, evaluate
from openware_harness.sandbox.base import ensure_clone
from openware_harness.sandbox.lanes import Lane, Lanes, clear_lanes, stop_lanes
from openware_shared.claims import claimed, testing_order, untested_report
from openware_shared.context import parse_context
from openware_shared.files import write_atomic
from openware_shared.incentives import WEIGHTS_VERSION, Contender
from openware_shared.ledger import Record, chain_problems, digest
from openware_shared.projects import load_projects
from openware_shared.scoring import load_scoring
from openware_shared.sealing import Bundle, SealError, open_sealed, sha256
from openware_validator.queues import Opened, Queue
from openware_validator.tasks import Task, task_bundle, verify_task
from openware_validator.weights import (
    Corrections,
    apply_corrections,
    compute_weights,
    round_corrections,
)

log = logging.getLogger("openware.validator")

LEDGER_PAGE = 10_000
"""Ledger records per request; the coordinator serves no more in one."""
SETTLED_REFUSALS = (400, 403, 404, 409, 413)
"""Coordinator answers to a report that stay the same however often it is posted."""
MAX_RETRY_SECONDS = 60.0
ROUND_CHECK_SECONDS = 30.0
"""How often a validator that is evaluating asks whether the round is still open."""


class MainNotPublishedError(Exception):
    """The repository does not hold a round's main yet. The coordinator pushes main there a few
    seconds after the ledger names it, so the next pass usually finds it."""


def report_key(body: dict[str, Any]) -> str:
    return f"{body['round']}:{body['submission_id']}"


class ValidatorChain(Protocol):
    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]: ...
    def neurons(self) -> list[Neuron]: ...
    def owner_hotkey(self) -> str: ...
    def set_weights(self, keys: Keys, weights: dict[int, float], version_key: int) -> str: ...


@dataclass
class ValidatorSettings:
    state: Path
    cache: Path
    repo_url: str
    work: Path | None = None
    """Scratch space for evaluations. Default: under the cache. Validators sharing a cache need their own."""
    evidence_script: Path | None = None
    run_benchmarks: bool = True
    bench_inputs: Path | None = None
    parallel: int | None = None
    """Submissions evaluated at once. Default: as many as the machine's cores and memory allow."""


class State:
    """What this validator has done, kept on disk so a restart neither repeats nor skips work.

    `state.json` holds the tasks answered, the seals verified, the last round weights were set
    for and the result of checking each finalized round against its reports. `ledger.json` is
    this validator's verified copy of the ledger. `reports/` holds each signed report until the
    coordinator has answered it.
    """

    def __init__(self, directory: Path) -> None:
        self.directory = directory
        self._writing = threading.RLock()
        """Held for every change: tasks evaluated side by side share this state."""
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "state.json"
        self.ledger_path = directory / "ledger.json"
        self.reports = directory / "reports"
        data = json.loads(self.path.read_text()) if self.path.is_file() else {}
        self.reported: set[str] = set(data.get("reported", []))
        self.verified: dict[str, list[str]] = data.get("verified", {})
        self.weighted_round: int = data.get("weighted_round", 0)
        self.ledger = self._stored_ledger()
        self._ledger_stored = len(self.ledger)
        self.checked: dict[int, int] = {}
        """Each checked round's newest record at the time, by round number."""
        self.corrections: Corrections = {}
        self.scores: dict[str, float] = data.get("scores", {})
        """The best score found in the last rounds, by round and project."""
        if self.ledger:
            self.checked = {int(n): seq for n, seq in data.get("checked", {}).items()}
            self.corrections = {int(s): body for s, body in data.get("corrections", {}).items()}

    def _stored_ledger(self) -> list[Record]:
        """The stored copy, or nothing when it cannot be read: the ledger is public, so it is
        fetched and verified again, and every round is checked again with it."""
        if not self.ledger_path.is_file():
            return []
        try:
            return [Record.from_json(r) for r in json.loads(self.ledger_path.read_text())]
        except (ValueError, KeyError, TypeError):
            log.warning("%s is unreadable; fetching the ledger again", self.ledger_path)
            return []

    def save(self) -> None:
        with self._writing:
            write_atomic(
                self.path,
                json.dumps(
                    {
                        "reported": sorted(self.reported),
                        "weighted_round": self.weighted_round,
                        "verified": self.verified,
                        "checked": self.checked,
                        "corrections": self.corrections,
                        "scores": self.scores,
                    }
                ),
            )

    def answer(self, key: str) -> None:
        """Records that a task needs nothing more."""
        with self._writing:
            self.reported.add(key)
            self.save()

    def best(self, number: int, project: str) -> float:
        return self.scores.get(f"{number}:{project}", 0.0)

    def keep_best(self, number: int, project: str, score: float) -> float:
        """Remembers `score` when it is the best of the project in the round, and gives the best.
        A restart in the middle of a round then stops where the round would have."""
        with self._writing:
            key = f"{number}:{project}"
            self.scores = {
                k: v for k, v in self.scores.items() if int(k.split(":")[0]) > number - 10
            }
            self.scores[key] = max(score, self.scores.get(key, 0.0))
            self.save()
            return self.scores[key]

    def keep_seal(self, submission_id: str, seal: list[str]) -> None:
        with self._writing:
            self.verified[submission_id] = seal
            self.save()

    def save_ledger(self) -> None:
        """Writes the ledger copy if it grew since it was last written; it only ever grows."""
        if len(self.ledger) != self._ledger_stored:
            write_atomic(self.ledger_path, json.dumps([r.to_json() for r in self.ledger]))
            self._ledger_stored = len(self.ledger)

    def _report_file(self, key: str) -> Path:
        return self.reports / f"{hashlib.sha256(key.encode()).hexdigest()}.json"

    def holds_report(self, key: str) -> bool:
        return self._report_file(key).is_file()

    def hold_report(self, body: dict[str, Any]) -> None:
        """Keeps a signed report until the coordinator has answered it."""
        self.reports.mkdir(exist_ok=True)
        write_atomic(self._report_file(report_key(body)), json.dumps(body))

    def held_reports(self) -> list[dict[str, Any]]:
        held = []
        for path in sorted(self.reports.glob("*.json")):
            try:
                held.append(json.loads(path.read_text()))
            except ValueError:
                log.warning("%s is unreadable; its task is evaluated again", path)
                path.unlink()
        return held

    def settle_report(self, body: dict[str, Any]) -> None:
        """Records that the coordinator answered the report, then lets go of it."""
        self.answer(report_key(body))
        self._report_file(report_key(body)).unlink(missing_ok=True)


class Validator:
    def __init__(
        self,
        keys: Keys,
        chain: ValidatorChain,
        client: CoordinatorClient,
        settings: ValidatorSettings,
    ) -> None:
        self.keys = keys
        self.chain = chain
        self.client = client
        self.settings = settings
        self.state = State(settings.state)
        self.mirror = settings.state / "mirror.git"
        self.stopping = threading.Event()
        self._looked = time.monotonic()
        """When the coordinator was last asked whether the round is still open."""
        self.last_weights: dict[int, float] = {}

    def run(self, poll_seconds: float = 2.0) -> None:
        """Steps until stopped. After a failed step the wait doubles, up to a minute, so a
        coordinator or chain that is down is not asked every two seconds."""
        delay = poll_seconds
        while not self.stopping.is_set():
            try:
                self.step()
                delay = poll_seconds
            except MainNotPublishedError as waiting:
                delay = min(delay * 2, max(poll_seconds, MAX_RETRY_SECONDS))
                log.warning("%s; looking again in %.0f s", waiting, delay)
            except Exception:
                delay = min(delay * 2, max(poll_seconds, MAX_RETRY_SECONDS))
                log.exception("validator step failed; retrying in %.0f s", delay)
            self.stopping.wait(delay)

    def step(self) -> None:
        """One pass: weights for the rounds that are final, then this validator's reports.

        Reports are handled even when weights could not be set, so neither holds the other
        back; the failure is raised once both have had their turn.
        """
        try:
            if self.sync_ledger():
                self.set_weights()
        except MainNotPublishedError:
            self.report()
            raise
        except Exception as error:
            log.error("weights not set, handling reports first: %s", error)
            self.report()
            raise
        self.report()

    def report(self) -> None:
        """Posts the reports held from earlier steps, then evaluates what is still open."""
        self._post_held()
        for summary in self.client.get("/v1/rounds", status="evaluating", limit=5):
            self.evaluate_round(summary["number"])

    def _fetch_main(self, commit: str) -> None:
        fetch_mirror(self.mirror, self.settings.repo_url)
        try:
            run_git(self.mirror, "cat-file", "-e", f"{commit}^{{commit}}")
        except GitError:
            raise MainNotPublishedError(f"main {commit[:9]} is not in the repository yet") from None

    def evaluate_round(self, number: int) -> None:
        data = self.client.get(f"/v1/rounds/{number}/evaluations")
        round_info = data["round"]
        if self.keys.hotkey_ss58 not in {v["hotkey"] for v in round_info["validators"]}:
            return
        main = round_info["main_commit"]
        tasks = [Task.from_json(task) for task in data["tasks"]]
        if all(self._is_answered(number, task) for task in tasks):
            return
        self._fetch_main(main)
        self._evaluate_all(number, main, self._queues(number, tasks))

    def _is_answered(self, number: int, task: Task) -> bool:
        key = f"{number}:{task.submission_id}"
        return key in self.state.reported or self.state.holds_report(key)

    def _queues(self, number: int, tasks: list[Task]) -> list[Queue]:
        """Each project's submissions, highest claim first. A submission's claim is in its bundle,
        which the chain vouches for, so every validator finds the same order by itself."""
        opened: dict[str, dict[str, Opened]] = {}
        for task in tasks:
            bundle = self._opened(number, task)
            if bundle is not None:
                opened.setdefault(task.project, {})[task.submission_id] = Opened(task, bundle)
        queues = []
        for project, found in sorted(opened.items()):
            order = testing_order(
                Contender(sid, claimed(item.bundle.manifest), item.task.commit_block)
                for sid, item in found.items()
            )
            first = {c.submission_id for c in order}
            queues.append(
                Queue(
                    [found[c.submission_id] for c in order],
                    [item for sid, item in found.items() if sid not in first],
                    self.state.best(number, project),
                )
            )
        return queues

    def _opened(self, number: int, task: Task) -> Bundle | None:
        """The task's bundle, or None when it is not what the miner committed to the chain."""
        try:
            return self._verified_bundle(
                task, self.client.get_bytes(f"/v1/blobs/{task.blob_sha256}")
            )
        except SealError as error:
            log.error("refusing %s: %s", task.submission_id, error)
            self.state.answer(f"{number}:{task.submission_id}")
            return None

    @property
    def _work(self) -> Path:
        return self.settings.work or self.settings.cache / "validator-work"

    def _lanes(self, main: str) -> Lanes:
        root = ensure_clone(self.mirror, main, self.settings.cache).repo
        return Lanes(load_scoring(root).limits, self.settings.parallel)

    def _evaluate_all(self, number: int, main: str, queues: list[Queue]) -> None:
        """Tests each project's submissions one after the other, the projects side by side, and posts
        each report as soon as it is made. A project is done once nothing left in it can win; what
        is left is reported as untested.

        Nothing new starts while a report cannot be posted. A task whose evaluation raises does
        not stop the other projects. Either failure is raised once the running evaluations have
        ended, so the next pass tries again. When the round closes, what still runs is stopped: its
        report would be refused, and the next round is waiting.
        """
        lanes = self._lanes(main)
        clear_lanes(self._work)
        waiting = deque(queues)
        running: dict[Future[dict[str, Any]], tuple[Queue, Opened]] = {}
        failure: Exception | None = None
        blocked: Exception | None = None

        def evaluate_in_lane(item: Opened) -> dict[str, Any]:
            with lanes.take() as lane:
                return self.evaluate_task(item.task, item.bundle, main, lane)

        with ThreadPoolExecutor(max_workers=lanes.count, thread_name_prefix="evaluate") as pool:
            while True:
                is_open, blocked = self._post_and_look(number)
                if not is_open:
                    log.warning("round %s is closed; %s evaluations stop", number, len(running))
                    while wait(running, 2.0).not_done:
                        stop_lanes(self._work)
                    return
                while blocked is None and waiting and len(running) < lanes.count:
                    queue = waiting.popleft()
                    item = self._next(number, main, queue)
                    if item is not None:
                        running[pool.submit(evaluate_in_lane, item)] = (queue, item)
                if not running:
                    if blocked is None and self.state.held_reports():
                        continue
                    break
                done, _ = wait(running, ROUND_CHECK_SECONDS, return_when=FIRST_COMPLETED)
                for future in done:
                    queue, item = running.pop(future)
                    try:
                        self._take_report(number, queue, item, future.result())
                    except Exception as error:
                        # Whether it would have won is not known, so its project waits with it.
                        log.exception("round %s: %s failed", number, item.task.submission_id)
                        failure = failure or error
                    else:
                        waiting.append(queue)
        if blocked or failure:
            raise blocked or failure  # type: ignore[misc]

    def _next(self, number: int, main: str, queue: Queue) -> Opened | None:
        """What the project tests next. Without anything, the rest is reported as untested."""
        item = queue.next(lambda each: self._is_answered(number, each.task))
        if item is None:
            for left in queue.left():
                if not self._is_answered(number, left.task):
                    self._hold(number, left.task, untested_report(left.task.submission_id, main))
        return item

    def _take_report(self, number: int, queue: Queue, item: Opened, report: dict[str, Any]) -> None:
        self._hold(number, item.task, report)
        if report["status"] == "scored":
            score = float(report["submission_score"])
            queue.best = self.state.keep_best(number, item.task.project, score)

    def _post_and_look(self, number: int) -> tuple[bool, Exception | None]:
        """Posts what is held. Whether the round is still open, and why posting failed if it did."""
        try:
            is_open = self._post_held(number) and not self.stopping.is_set()
            if is_open and time.monotonic() - self._looked >= ROUND_CHECK_SECONDS:
                self._looked = time.monotonic()
                is_open = self._evaluating(number)
        except Exception as error:
            return not self.stopping.is_set(), error
        return is_open, None

    def _evaluating(self, number: int) -> bool:
        open_rounds = self.client.get("/v1/rounds", status="evaluating", limit=5)
        return number in {summary["number"] for summary in open_rounds}

    def _hold(self, number: int, task: Task, report: dict[str, Any]) -> None:
        """Signs a finished report and keeps it until it is posted."""
        log.info(
            "round %s: %s %s %.3f",
            number,
            task.submission_id,
            report["status"],
            report["submission_score"],
        )
        if report.get("error"):
            log.warning(
                "round %s: %s %s: %s",
                number,
                task.submission_id,
                report["error"]["code"],
                report["error"]["message"],
            )
        self.state.hold_report(
            {
                "round": number,
                "submission_id": task.submission_id,
                "report": report,
                "signature": self.keys.sign(bytes.fromhex(digest(report))).hex(),
            }
        )

    def _post_held(self, number: int | None = None) -> bool:
        """Posts every report that is held. Returns False when round `number` has closed."""
        is_open = True
        for body in self.state.held_reports():
            if not self._post_report(body) and body["round"] == number:
                is_open = False
        return is_open

    def _post_report(self, body: dict[str, Any]) -> bool:
        """Posts a held report and settles it once the coordinator has answered for good.

        An answer that can change, such as a server error or a request signature the coordinator
        finds too old, is raised with the report still held: the next step posts it again
        instead of evaluating the submission again. Returns False when the round has closed.
        """
        is_open = True
        number, submission_id = body["round"], body["submission_id"]
        try:
            self.client.post_json_signed("/v1/reports", body)
        except CoordinatorError as error:
            if error.status not in SETTLED_REFUSALS:
                raise
            if error.status == 409:
                is_open = False
                log.warning("round %s closed before the report for %s", number, submission_id)
            else:
                log.error(
                    "round %s: the coordinator refused the report for %s: %s",
                    number,
                    submission_id,
                    error.message,
                )
        self.state.settle_report(body)
        return is_open

    def _verified_bundle(self, task: Task, blob: bytes) -> Bundle:
        """Checks a submission against the chain once. A carry-over must match what was verified."""
        seal = [task.blob_sha256, task.bundle_sha256, task.key]
        known = self.state.verified.get(task.submission_id)
        if known is None:
            bundle = verify_task(self.chain, task, blob)
            # Kept at once: the chain forgets old reveals, so this cannot always be done again.
            self.state.keep_seal(task.submission_id, seal)
            return bundle
        if known != seal or sha256(blob).hex() != task.blob_sha256:
            raise SealError(
                "The task differs from the seal verified when the submission was revealed"
            )
        return task_bundle(task, open_sealed(blob, bytes.fromhex(task.key)))

    def evaluate_task(self, task: Task, bundle: Bundle, main: str, lane: Lane) -> dict[str, Any]:
        context = parse_context(task.context)
        config = HarnessConfig(
            repo=self.mirror,
            work=lane.work(self._work),
            cache=self.settings.cache,
            main_ref=main,
            bench_inputs=self.settings.bench_inputs,
            run_benchmarks=self.settings.run_benchmarks,
            evidence_script=self.settings.evidence_script,
            cores=lane.cores,
        )
        return evaluate(config, Submission(bundle.patch, bundle.manifest, context))

    def sync_ledger(self) -> bool:
        """Fetches and verifies the records this validator does not hold yet, page after page.

        Returns whether its copy now reaches the end of the ledger. Weights are set from nothing
        less: a validator catching up would otherwise set them from the ledger's first pages.
        """
        try:
            while not self.stopping.is_set():
                after = self.state.ledger[-1].seq if self.state.ledger else -1
                page = self.client.get("/v1/ledger", after=after, limit=LEDGER_PAGE)
                fresh = [Record.from_json(r) for r in page]
                tail = self.state.ledger[-1:] + fresh
                problems = chain_problems(tail, self.client.coordinator_hotkey, verify)
                if problems:
                    raise RuntimeError(
                        "The coordinator ledger does not verify: " + "; ".join(problems[:3])
                    )
                self.state.ledger += fresh
                if len(fresh) < LEDGER_PAGE:
                    return True
            return False
        finally:
            self.state.save_ledger()

    def verified_records(self) -> list[Record]:
        """The ledger with every finalized round's scored records corrected to the consensus of
        the round's verified reports.

        A round is checked when its round record arrives and again whenever a later record
        carries its number, so nothing added to a round afterwards escapes the check. What the
        check found is kept; the reports are not.
        """
        by_round: dict[int, list[Record]] = defaultdict(list)
        for record in self.state.ledger:
            by_round[record.round].append(record)
        checked = False
        try:
            for number, records in sorted(by_round.items()):
                newest = records[-1].seq
                if self.state.checked.get(number, -1) >= newest:
                    continue
                if not any(r.kind == "round" for r in records):
                    continue
                published = self.client.get(f"/v1/rounds/{number}/reports")
                corrections, found = round_corrections(records, number, published, verify)
                for item in found:
                    log.warning("ledger differs from verified reports: %s", item)
                for record in records:
                    self.state.corrections.pop(record.seq, None)
                self.state.corrections |= corrections
                self.state.checked[number] = newest
                checked = True
        finally:
            if checked:
                self.state.save()
        return apply_corrections(self.state.ledger, self.state.corrections)

    def set_weights(self) -> None:
        finalized = max((r.round for r in self.state.ledger if r.kind == "round"), default=0)
        if finalized <= self.state.weighted_round:
            return
        records = self.verified_records()
        main = next(r.body["main_commit_after"] for r in reversed(records) if r.kind == "round")
        self._fetch_main(main)
        root = ensure_clone(self.mirror, main, self.settings.cache).repo
        scoring = load_scoring(root)
        shares = {p.id: p.emission_share for p in load_projects(root).values()}
        weights = compute_weights(
            records,
            shares,
            self.chain.neurons(),
            self.chain.owner_hotkey(),
            scoring.score.concentration_cap,
            scoring.score.cap_min_miners,
        )
        if weights:
            self.chain.set_weights(self.keys, weights, WEIGHTS_VERSION)
            log.info(
                "round %s: set weights %s", finalized, {u: round(w, 4) for u, w in weights.items()}
            )
        self.last_weights = weights
        self.state.weighted_round = finalized
        self.state.save()
