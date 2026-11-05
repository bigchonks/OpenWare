"""The validator loop: evaluate every revealed submission, post signed reports, set weights."""

import json
import logging
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from suite_chain.chain import Neuron
from suite_chain.coordinator_client import CoordinatorClient, CoordinatorError
from suite_chain.keys import Keys, verify
from suite_harness.config import HarnessConfig
from suite_harness.git import run_git
from suite_harness.model.config import ModelConfig
from suite_harness.pipeline import Submission, evaluate
from suite_harness.sandbox.base import ensure_clone
from suite_shared.context import parse_context
from suite_shared.incentives import WEIGHTS_VERSION
from suite_shared.ledger import Record, chain_problems, digest
from suite_shared.projects import load_projects
from suite_shared.scoring import load_scoring
from suite_shared.sealing import Bundle, SealError, open_sealed, sha256
from suite_validator.tasks import Task, verify_task
from suite_validator.weights import check_round, compute_weights

log = logging.getLogger("suite.validator")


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
    model: ModelConfig = field(default_factory=ModelConfig)
    evidence_script: Path | None = None
    run_benchmarks: bool = True
    bench_inputs: Path | None = None


class State:
    """What this validator has done, kept on disk so a restart neither repeats nor skips work."""

    def __init__(self, directory: Path) -> None:
        self.directory = directory
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "state.json"
        data = json.loads(self.path.read_text()) if self.path.is_file() else {}
        self.reported: set[str] = set(data.get("reported", []))
        self.verified: dict[str, list[str]] = data.get("verified", {})
        self.weighted_round: int = data.get("weighted_round", 0)
        self.ledger: list[Record] = (
            [Record.from_json(r) for r in json.loads((directory / "ledger.json").read_text())]
            if (directory / "ledger.json").is_file()
            else []
        )

    def save(self) -> None:
        self.path.write_text(
            json.dumps(
                {
                    "reported": sorted(self.reported),
                    "weighted_round": self.weighted_round,
                    "verified": self.verified,
                }
            )
        )
        (self.directory / "ledger.json").write_text(json.dumps([r.to_json() for r in self.ledger]))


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
        self.last_weights: dict[int, float] = {}
        self.published: dict[int, list[dict[str, Any]]] = {}

    def run(self, poll_seconds: float = 2.0) -> None:
        while not self.stopping.is_set():
            try:
                self.step()
            except Exception:
                log.exception("validator step failed; retrying")
            self.stopping.wait(poll_seconds)

    def step(self) -> None:
        for summary in self.client.get("/v1/rounds", status="evaluating", limit=5):
            self.evaluate_round(summary["number"])
        self.sync_ledger()
        self.set_weights()

    def _fetch_main(self, commit: str) -> None:
        if not self.mirror.exists():
            self.mirror.parent.mkdir(parents=True, exist_ok=True)
            run_git(
                self.mirror.parent,
                "clone",
                "--quiet",
                "--mirror",
                self.settings.repo_url,
                self.mirror.name,
            )
        run_git(self.mirror, "fetch", "--quiet", "--prune", "origin", "+refs/heads/*:refs/heads/*")
        run_git(self.mirror, "cat-file", "-e", f"{commit}^{{commit}}")

    def evaluate_round(self, number: int) -> None:
        data = self.client.get(f"/v1/rounds/{number}/evaluations")
        round_info = data["round"]
        if self.keys.hotkey_ss58 not in {v["hotkey"] for v in round_info["validators"]}:
            return
        main = round_info["main_commit"]
        pending = [
            Task.from_json(t)
            for t in data["tasks"]
            if f"{number}:{t['submission_id']}" not in self.state.reported
        ]
        if not pending:
            return
        self._fetch_main(main)
        for task in pending:
            report = self.evaluate_task(task, main)
            if report is None:
                self.state.reported.add(f"{number}:{task.submission_id}")
                self.state.save()
                continue
            sha = digest(report)
            body = {
                "round": number,
                "submission_id": task.submission_id,
                "report": report,
                "signature": self.keys.sign(bytes.fromhex(sha)).hex(),
            }
            try:
                self.client.post_json_signed("/v1/reports", body)
            except CoordinatorError as error:
                if error.status != 409:
                    raise
                log.warning("round %s closed before the report for %s", number, task.submission_id)
            self.state.reported.add(f"{number}:{task.submission_id}")
            self.state.save()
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

    def _verified_bundle(self, task: Task, blob: bytes) -> Bundle:
        """Checks a submission against the chain once. A carry-over must match what was verified."""
        seal = [task.blob_sha256, task.bundle_sha256, task.key]
        known = self.state.verified.get(task.submission_id)
        if known is None:
            bundle = verify_task(self.chain, task, blob)
            self.state.verified[task.submission_id] = seal
            return bundle
        if known != seal or sha256(blob).hex() != task.blob_sha256:
            raise SealError(
                "The task differs from the seal verified when the submission was revealed"
            )
        return Bundle.decode(open_sealed(blob, bytes.fromhex(task.key)))

    def evaluate_task(self, task: Task, main: str) -> dict[str, Any] | None:
        blob = self.client.get_bytes(f"/v1/blobs/{task.blob_sha256}")
        try:
            bundle = self._verified_bundle(task, blob)
        except SealError as error:
            log.error("refusing %s: %s", task.submission_id, error)
            return None
        context = parse_context(task.context)
        config = HarnessConfig(
            repo=self.mirror,
            work=self.settings.work or self.settings.cache / "validator-work",
            cache=self.settings.cache,
            main_ref=main,
            model=self.settings.model,
            bench_inputs=self.settings.bench_inputs,
            run_benchmarks=self.settings.run_benchmarks,
            evidence_script=self.settings.evidence_script,
        )
        return evaluate(config, Submission(bundle.patch, bundle.manifest, context))

    def sync_ledger(self) -> None:
        after = self.state.ledger[-1].seq if self.state.ledger else -1
        fresh = [
            Record.from_json(r) for r in self.client.get("/v1/ledger", after=after, limit=10_000)
        ]
        if not fresh:
            return
        tail = self.state.ledger[-1:] + fresh
        problems = chain_problems(tail, self.client.coordinator_hotkey, verify)
        if problems:
            raise RuntimeError("The coordinator ledger does not verify: " + "; ".join(problems[:3]))
        self.state.ledger += fresh
        self.state.save()

    def verified_records(self) -> list[Record]:
        records = list(self.state.ledger)
        for number in sorted({r.round for r in records if r.kind == "round"}):
            if number not in self.published:
                self.published[number] = self.client.get(f"/v1/rounds/{number}/reports")
            records, found = check_round(records, number, self.published[number], verify)
            for item in found:
                log.warning("ledger differs from verified reports: %s", item)
        return records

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
