"""The round loop: open and close rounds, start evaluations, and finalize them in order."""

import logging
import shutil
import threading
from collections import defaultdict
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from openware_coordinator.context import controls, evaluation_context
from openware_coordinator.controls import blacklist_cheaters
from openware_coordinator.intake import (
    Rejected,
    all_revealed,
    bundle_of,
    carried_over,
    replace_earlier,
    take_in,
)
from openware_coordinator.ledger_store import append
from openware_coordinator.merging import MergeOutcome, merge_project, pushed_merges, refusals
from openware_coordinator.models import (
    Evaluation,
    FixedBug,
    MetCriterion,
    Report,
    Round,
    Submission,
)
from openware_coordinator.service import Coordinator
from openware_coordinator.uploads import drop_unused
from openware_harness.pipeline import Submission as HarnessSubmission
from openware_harness.pipeline import evaluate
from openware_indexer.follow import recorded_until
from openware_shared.claims import claimed
from openware_shared.consensus import SignedReport, combine
from openware_shared.context import EvaluationContext
from openware_shared.errors import ErrorCode
from openware_shared.incentives import Contender, ranked
from openware_shared.rounds import RoundSettings, next_length, schedule
from openware_shared.sealing import SealError, sha256
from openware_shared.text import clean

log = logging.getLogger("openware.coordinator")

SCREENS_AT_ONCE = 4
INDEXER_WARNING_INTERVAL = timedelta(minutes=1)
SCREEN_PATIENCE = timedelta(minutes=10)
"""How long a submission whose screen raises holds up its round. An outage of the blob store ends
within it as a rule; after it the round goes on and leaves the submission to the validators."""


def _now() -> datetime:
    return datetime.now(UTC)


def _submission_body(submission: Submission, round_number: int, carry_over: bool) -> dict[str, Any]:
    return {
        "submission_id": submission.id,
        "project": submission.project,
        "hotkey": submission.hotkey,
        "coldkey": submission.coldkey,
        "commit_block": submission.commit_block,
        "revealed_block": submission.revealed_block,
        "blob_sha256": submission.blob_sha256,
        "bundle_sha256": submission.bundle_sha256,
        "carry_over": carry_over,
        "round_submitted": submission.round,
        "claim": submission.claim,
    }


@dataclass(frozen=True, slots=True)
class Result:
    """One evaluation's consensus as the round stored it: what merging and the outcome read."""

    carry_over: bool
    status: str
    code: str | None
    criteria: list[str]
    bugs: list[str]

    @classmethod
    def stored(cls, evaluation: Evaluation) -> "Result":
        assert evaluation.result is not None
        result = evaluation.result
        return cls(
            evaluation.carry_over,
            result["status"],
            result["code"],
            result["criteria"],
            result["bugs"],
        )


def _settle_unmerged(
    submission: Submission, result: Result, dropped: str | None, carry_rounds: int
) -> None:
    """What becomes of a submission that did not merge. `dropped` is the error code of one that the
    merge check refused for good."""
    if result.status == "failed" or dropped is not None:
        submission.status = "failed"
        submission.code = result.code if result.status == "failed" else dropped
        return
    # A round without a usable report uses up a carry-over round like a scored one, so a
    # submission validators cannot evaluate is not carried without end.
    submission.carry_left = submission.carry_left - 1 if result.carry_over else carry_rounds
    if result.status == "scored" and submission.score <= 0:
        # Worth nothing: evaluating it again would only take time from the others.
        submission.carry_left = 0
    submission.status = "active" if submission.carry_left >= 1 else "expired"


class RoundWorker:
    def __init__(self, coordinator: Coordinator, clock: Callable[[], datetime] = _now) -> None:
        self.coordinator = coordinator
        self.clock = clock
        self.stopping = threading.Event()
        self._indexer_warning_due: datetime | None = None
        self._screen_failing: dict[str, datetime] = {}
        """When the screen of a submission first raised, until one of them ends."""

    def run(self, poll_seconds: float = 1.0) -> None:
        """The clock runs on its own thread, so rounds open and close on time while a screen, an
        evaluation wait or a merge check takes minutes."""
        clock = threading.Thread(
            target=self._repeat,
            args=(self.tick_clock, poll_seconds),
            name="round-clock",
            daemon=True,
        )
        clock.start()
        self._repeat(self.advance, poll_seconds)

    def _repeat(self, step: Callable[[], None], poll_seconds: float) -> None:
        while not self.stopping.is_set():
            try:
                step()
            except Exception:
                log.exception("round loop step failed; retrying")
            self.stopping.wait(poll_seconds)

    def tick(self) -> None:
        """One pass of the clock, then every evaluation step that is due."""
        self.tick_clock()
        self.advance()

    def tick_clock(self) -> None:
        settings = self.coordinator.rounds()
        with self.coordinator.sessions.begin() as session:
            self._clock(session, self.clock(), settings)

    def advance(self) -> None:
        while self._advance(self.clock()):
            pass

    def _clock(self, session: Session, now: datetime, settings: RoundSettings) -> None:
        current = session.scalars(select(Round).order_by(Round.number.desc()).limit(1)).first()
        if current is None:
            current = self._open(session, schedule(1, now, settings.length_seconds), late=False)
        while current.closes_at <= now:
            if current.status == "open":
                current.status = "closed"
            late = (
                session.scalars(
                    select(Round).where(Round.number < current.number, Round.status != "finalized")
                ).first()
                is not None
            )
            length = next_length(current.length_seconds, settings, late)
            current = self._open(
                session, schedule(current.number + 1, current.closes_at, length), late
            )

    def _open(self, session: Session, plan: Any, late: bool) -> Round:
        row = Round(
            number=plan.number,
            opens_at=plan.opens_at,
            closes_at=plan.closes_at,
            close_drand_round=plan.close_drand_round,
            length_seconds=plan.length_seconds,
            status="open",
            validators=[],
            late=late,
        )
        session.add(row)
        session.flush()
        log.info("round %s open until %s (%ss)", row.number, row.closes_at, row.length_seconds)
        return row

    def _advance(self, now: datetime) -> bool:
        """Moves the oldest unfinished closed round one step. Returns True if it did.

        Every step can run again after it stopped anywhere: each continues from what its earlier
        run committed.
        """
        settings = self.coordinator.rounds()
        with self.coordinator.sessions() as session:
            row = session.scalars(
                select(Round)
                .where(Round.status.in_(["closed", "evaluating"]))
                .order_by(Round.number)
                .limit(1)
            ).first()
            if row is None:
                return False
            number, status = row.number, row.status
            if status == "closed":
                taken_in = row.main_commit is not None
                if not taken_in and not self._intake_due(session, row, settings, now):
                    return False
            else:
                assert row.evaluation_started_at is not None
                deadline = row.evaluation_started_at + timedelta(seconds=settings.report_seconds)
                if not self._reports_complete(session, row) and now < deadline:
                    return False
        if status == "closed":
            self.start_evaluation(number)
        else:
            self.finalize(number)
        return True

    def _intake_due(
        self, session: Session, row: Round, settings: RoundSettings, now: datetime
    ) -> bool:
        """Whether the indexer has recorded all that the round's intake reads: every block up to
        the close, and after it every commitment's reveal or the whole grace period.

        Both are measured on the chain's clock, at the indexer's last block. A lagging indexer
        makes a round late; it never empties one or turns its commitments into missing reveals.
        """
        grace = row.closes_at + timedelta(seconds=settings.reveal_grace_seconds)
        recorded = recorded_until(session)
        if recorded is None or recorded < row.closes_at:
            if now >= (self._indexer_warning_due or grace):
                self._indexer_warning_due = now + INDEXER_WARNING_INTERVAL
                log.warning(
                    "round %s waits for the indexer, which has recorded the chain up to %s",
                    row.number,
                    recorded,
                )
            return False
        self._indexer_warning_due = None
        return recorded >= grace or all_revealed(session, row)

    def _record_rejections(self, session: Session, rejected: list[Rejected]) -> None:
        for item in rejected:
            append(
                session,
                self.coordinator.keys,
                "submission",
                item.round,
                {
                    "submission_id": None,
                    "project": item.project,
                    "hotkey": item.hotkey,
                    "status": "invalid",
                    "code": item.code.value,
                    "message": item.message,
                },
            )

    def start_evaluation(self, number: int) -> None:
        coordinator = self.coordinator
        validators = coordinator.validators()
        main, candidates = self._take_in(number)
        drop_unused(coordinator.sessions, coordinator.blobs, number)
        passed = self._screen_all(number, candidates, main)
        scoring = coordinator.scoring(main)
        with coordinator.sessions.begin() as session:
            row = session.get(Round, number)
            assert row is not None
            for sid, carry in passed:
                submission = session.get(Submission, sid)
                assert submission is not None
                session.add(
                    Evaluation(
                        round=number,
                        submission_id=sid,
                        carry_over=carry,
                        context=evaluation_context(session, submission, scoring, number),
                    )
                )
            row.status = "evaluating"
            row.validators = validators
            row.evaluation_started_at = self.clock()
        log.info("round %s: evaluating %s submissions on %s", number, len(passed), main[:9])

    def _take_in(self, number: int) -> tuple[str, list[tuple[str, bool]]]:
        """The round's main and the submissions to screen, each with whether it is a carry-over.

        Intake runs once per round, in one transaction that fixes the round's main and turns
        every commitment into a pending submission or a rejection in the ledger. A round whose
        main is fixed was taken in by a run that stopped before evaluation started; this run
        screens what is still pending from it. A submission the earlier run screened out has left
        that status and has its ledger record.
        """
        coordinator = self.coordinator
        with coordinator.sessions.begin() as session:
            row = session.get(Round, number)
            assert row is not None
            banned = controls(session, "coldkey_banned")
            paused = controls(session, "project_paused")
            first_time = row.main_commit is None
            if row.main_commit is None:
                row.main_commit = coordinator.main()
                projects = set(coordinator.projects(row.main_commit))
                accepted, rejected = take_in(
                    session, coordinator.blobs, row, banned, paused, projects,
                )  # fmt: skip
                self._record_rejections(session, rejected)
                replace_earlier(session, accepted)
            else:
                accepted = []
                for submission in session.scalars(
                    select(Submission)
                    .where(Submission.round == number, Submission.status == "pending")
                    .order_by(Submission.commit_block, Submission.hotkey, Submission.id)
                ):
                    # The owner may have banned or paused it to get the round going again.
                    if submission.coldkey in banned or submission.project in paused:
                        submission.status = "invalid"
                        submission.code = ErrorCode.MINER_NOT_ELIGIBLE.value
                    else:
                        accepted.append(submission)
            session.flush()
            places = coordinator.rounds(row.main_commit).uploads.miners_per_project
            carried, waiting = carried_over(session, number, banned, paused, places)
            if first_time:
                for submission in waiting:
                    submission.carry_left -= 1
                    if submission.carry_left == 0:
                        submission.status = "expired"
            candidates = [(s.id, False) for s in accepted] + [(s.id, True) for s in carried]
            return row.main_commit, candidates

    def _screen_all(
        self, number: int, candidates: list[tuple[str, bool]], main: str
    ) -> list[tuple[str, bool]]:
        """The candidates whose change applies on main and stays inside its project. They are
        looked at side by side and recorded in their order, each as soon as those before it are."""
        if not candidates:
            return []
        shutil.rmtree(self.coordinator.settings.work / "screen", ignore_errors=True)
        with ThreadPoolExecutor(SCREENS_AT_ONCE, thread_name_prefix="screen") as pool:
            reports = pool.map(lambda item: self._screened(item[0], main), candidates)
            try:
                return [
                    (sid, carry)
                    for (sid, carry), report in zip(candidates, reports, strict=True)
                    if self._record_screen(number, sid, carry, report)
                ]
            except BaseException:
                pool.shutdown(cancel_futures=True)
                raise

    def _screened(self, submission_id: str, main: str) -> dict[str, Any]:
        """The submission's screen. One that keeps raising ends as an error after SCREEN_PATIENCE,
        so no single submission can hold the round for good."""
        try:
            report = self._screen(submission_id, main)
        except Exception as error:
            now = self.clock()
            if now - self._screen_failing.setdefault(submission_id, now) < SCREEN_PATIENCE:
                raise
            log.exception("the screen of %s keeps failing; the round goes on", submission_id)
            failure = {"code": "VALIDATOR_INTERNAL", "message": f"{type(error).__name__}: {error}"}
            report = {"status": "error", "error": failure}
        self._screen_failing.pop(submission_id, None)
        return report

    def _screen(self, submission_id: str, main: str) -> dict[str, Any]:
        """Whether the submission's change applies on main and stays inside its project, with what
        copies of it are recognised by. It takes seconds: whether the change works is found out by
        the round's validators, for the submissions that can win."""
        coordinator = self.coordinator
        with coordinator.sessions() as session:
            submission = session.get(Submission, submission_id)
            assert submission is not None
            context = EvaluationContext(submission.id, submission.coldkey, submission.committed_at)
            try:
                bundle = bundle_of(coordinator.blobs, submission)
            except SealError as error:
                failure = {"code": "MINER_SEAL", "message": str(error)}
                return {"status": "failed", "error": failure}
        if claimed(bundle.manifest) <= 0:
            failure = {
                "code": ErrorCode.MINER_MANIFEST_INVALID.value,
                "message": "The manifest claims no score. miner check prints the score to claim",
            }
            return {"status": "failed", "error": failure}
        name = f"screen/{sha256(submission_id.encode()).hex()[:16]}"
        config = coordinator.harness(name, main, screen_only=True)
        try:
            report = evaluate(config, HarnessSubmission(bundle.patch, bundle.manifest, context))
        finally:
            shutil.rmtree(config.work, ignore_errors=True)
        return report | {"claimed": claimed(bundle.manifest)}

    def _record_screen(
        self, number: int, submission_id: str, carry: bool, report: dict[str, Any]
    ) -> bool:
        """Whether the submission passed. A failure is recorded in the ledger and ends it."""
        coordinator = self.coordinator
        if report["status"] == "scored":
            with coordinator.sessions.begin() as session:
                submission = session.get(Submission, submission_id)
                assert submission is not None
                submission.claim = report["claimed"]
                submission.fingerprints = report["fingerprints"]
            return True
        if report["status"] == "error":
            log.warning("screener error on %s: %s", submission_id, report.get("error"))
            return True
        with coordinator.sessions.begin() as session:
            submission = session.get(Submission, submission_id)
            assert submission is not None
            submission.status = "failed" if carry else "screened_out"
            submission.code = report["error"]["code"]
            submission.message = clean(report["error"]["message"])[:2000]
            append(
                session,
                coordinator.keys,
                "submission",
                number,
                _submission_body(submission, number, carry)
                | {
                    "status": "failed",
                    "screened": True,
                    "code": submission.code,
                    "value": 0.0,
                    "submission_score": 0.0,
                },
            )
        return False

    def _reports_complete(self, session: Session, row: Round) -> bool:
        """Every validator that reported in one of the last 10 rounds has reported on everything.

        Permit holders that never report, such as miners whose stake grew, are not waited for.
        Their reports still count if they arrive before the deadline.
        """
        expected = {v["hotkey"] for v in row.validators}
        recent = set(
            session.scalars(
                select(Report.validator)
                .where(Report.round >= row.number - 10, Report.round < row.number)
                .distinct()
            )
        )
        expected = expected & recent or expected
        evaluations = session.scalars(
            select(Evaluation.submission_id).where(Evaluation.round == row.number)
        ).all()
        if not evaluations or not expected:
            return True
        seen: dict[str, set[str]] = defaultdict(set)
        reported = select(Report.submission_id, Report.validator).where(Report.round == row.number)
        for submission_id, validator in session.execute(reported):
            seen[submission_id].add(validator)
        return all(expected <= seen[sid] for sid in evaluations)

    def finalize(self, number: int) -> None:
        """Three steps, each one transaction or safe to repeat: the consensus is written once,
        merges already on main are found there instead of being made again, and the outcome is
        recorded together with the round's `finalized` status."""
        coordinator = self.coordinator
        self._write_consensus(number)
        with coordinator.sessions() as session:
            row = session.get(Round, number)
            assert row is not None and row.main_commit is not None
            main_before = row.main_commit
            paused = controls(session, "project_paused")
            results: dict[str, Result] = {}
            submissions: dict[str, Submission] = {}
            contenders: dict[str, list[Contender]] = defaultdict(list)
            for evaluation in session.scalars(
                select(Evaluation).where(Evaluation.round == number).order_by(Evaluation.id)
            ):
                result = Result.stored(evaluation)
                results[evaluation.submission_id] = result
                submission = session.get(Submission, evaluation.submission_id)
                assert submission is not None
                submissions[submission.id] = submission
                if result.status == "scored":
                    contenders[submission.project].append(
                        Contender(submission.id, submission.score, submission.commit_block)
                    )
            # A project whose scored submissions are all worth nothing has no queue.
            queues = {
                project: [submissions[c.submission_id] for c in order]
                for project, entries in contenders.items()
                if (order := ranked(entries))
            }
            session.expunge_all()
        scoring = coordinator.scoring(main_before)
        settings = coordinator.rounds(main_before)
        winners = {
            project: entries[0].id for project, entries in queues.items() if project not in paused
        }
        outcomes = self._merge_all(number, queues, main_before, paused, settings.merge_seconds)
        scored_with = {
            "half_life_hours": scoring.score.half_life_hours,
            "winner_boost": scoring.score.winner_boost,
        }
        self._record_outcome(
            number, outcomes, results, settings.carry_over_rounds, main_before, winners, scored_with
        )

    def _write_consensus(self, number: int) -> None:
        """Combines the round's reports into one result per evaluation and records each in the
        ledger, all in one transaction.

        Results that are stored are never combined again: the ledger already holds them, and
        everything after this step reads the stored results. The round's row is locked while
        the reports are read, as it is while the API stores one, so every report is either
        counted here or refused there, and the published reports are the ones combined.
        """
        coordinator = self.coordinator
        with coordinator.sessions.begin() as session:
            row = session.get(Round, number, with_for_update=True)
            assert row is not None and row.main_commit is not None
            evaluations = session.scalars(
                select(Evaluation).where(Evaluation.round == number).order_by(Evaluation.id)
            ).all()
            if any(evaluation.result is not None for evaluation in evaluations):
                return
            expected = {v["hotkey"] for v in row.validators}
            for evaluation in evaluations:
                reports = [
                    SignedReport(r.validator, r.stake, r.report, r.report_sha256)
                    for r in session.scalars(
                        select(Report).where(
                            Report.round == number, Report.submission_id == evaluation.submission_id
                        )
                    )
                    if r.validator in expected
                ]
                result = combine(reports)
                evaluation.result = result.to_json()
                submission = session.get(Submission, evaluation.submission_id)
                assert submission is not None
                if result.status == "scored":
                    submission.score = result.submission_score
                    submission.fingerprints = result.fingerprints
                append(
                    session,
                    coordinator.keys,
                    "submission",
                    number,
                    _submission_body(submission, number, evaluation.carry_over)
                    | result.to_json()
                    | {"main_commit": row.main_commit},
                )
            for coldkey in blacklist_cheaters(session, coordinator, number):
                log.warning("round %s: the anti-cheat blacklisted %s", number, coldkey)

    def _merge_all(
        self,
        number: int,
        queues: dict[str, list[Submission]],
        main_before: str,
        paused: set[str],
        seconds: int,
    ) -> list[MergeOutcome]:
        """Runs the merge queue of every project that is not paused, side by side, each for
        `seconds` at most before its last candidate starts. A queue that raises merges nothing
        this round and holds up no other project.

        A merge is on main before the database records it. A project whose merge an earlier run
        of this round pushed gets that merge as its outcome, with the refusals that run noted,
        and its queue does not run again: the winner would be checked against a main that already
        holds it, be refused, and hand the merge to the next submission.
        """
        pushed = pushed_merges(self.coordinator.settings.repo, main_before)
        outcomes: list[MergeOutcome] = []
        waiting: dict[str, list[Submission]] = {}
        for project, entries in queues.items():
            merged = next((s.id for s in entries if s.id in pushed), None)
            if merged is not None:
                kept = refusals(self.coordinator.settings.work, number, project)
                outcomes.append(MergeOutcome(project, merged, pushed[merged], kept))
            elif project not in paused:
                waiting[project] = entries
        if waiting:
            lanes = self.coordinator.lanes(main_before)

            def merge(item: tuple[str, list[Submission]]) -> MergeOutcome:
                project, entries = item
                try:
                    with lanes.take() as lane:
                        return merge_project(
                            self.coordinator, number, project, entries, lane.cores, seconds
                        )
                except Exception:
                    log.exception("round %s: the merge queue of %s failed", number, project)
                return self._after_failure(number, project, entries, main_before)

            with ThreadPoolExecutor(max_workers=lanes.count) as pool:
                outcomes += pool.map(merge, waiting.items())
        return sorted(outcomes, key=lambda outcome: outcome.project)

    def _after_failure(
        self, number: int, project: str, entries: list[Submission], main_before: str
    ) -> MergeOutcome:
        """What a merge queue that raised had done by then: its merge may be on main already."""
        settings = self.coordinator.settings
        pushed = pushed_merges(settings.repo, main_before)
        merged = next((s.id for s in entries if s.id in pushed), None)
        commit = pushed[merged] if merged is not None else None
        return MergeOutcome(project, merged, commit, refusals(settings.work, number, project))

    def _record_outcome(
        self,
        number: int,
        outcomes: list[MergeOutcome],
        results: dict[str, Result],
        carry_rounds: int,
        main_before: str,
        winners: dict[str, str],
        scored_with: dict[str, float],
    ) -> None:
        coordinator = self.coordinator
        merged = {o.merged for o in outcomes if o.merged}
        dropped = {
            r["submission_id"]: r["code"] for o in outcomes for r in o.refused if "code" in r
        }
        with coordinator.sessions.begin() as session:
            for outcome in outcomes:
                if outcome.merged is None:
                    continue
                submission = session.get(Submission, outcome.merged)
                assert submission is not None
                result = results[outcome.merged]
                submission.status = "merged"
                submission.merged_commit = outcome.commit
                for criterion in result.criteria:
                    if session.get(MetCriterion, (criterion, outcome.project)) is None:
                        session.add(
                            MetCriterion(
                                criterion=criterion,
                                project=outcome.project,
                                submission_id=submission.id,
                                round=number,
                            )
                        )
                for bug in result.bugs:
                    if session.get(FixedBug, (bug, outcome.project)) is None:
                        session.add(
                            FixedBug(
                                bug=bug,
                                project=outcome.project,
                                submission_id=submission.id,
                                round=number,
                            )
                        )
                append(
                    session,
                    coordinator.keys,
                    "merge",
                    number,
                    {
                        "project": outcome.project,
                        "submission_id": submission.id,
                        "hotkey": submission.hotkey,
                        "coldkey": submission.coldkey,
                        "commit": outcome.commit,
                        "criteria": result.criteria,
                        "bugs": result.bugs,
                    },
                )
            for submission_id, result in results.items():
                if submission_id in merged:
                    continue
                submission = session.get(Submission, submission_id)
                assert submission is not None
                _settle_unmerged(submission, result, dropped.get(submission_id), carry_rounds)
            row = session.get(Round, number)
            assert row is not None
            row.status = "finalized"
            row.finalized_at = self.clock()
            row.main_commit_after = coordinator.main()
            next_row = session.get(Round, number + 1)
            append(
                session,
                coordinator.keys,
                "round",
                number,
                {
                    "opens_at": row.opens_at.isoformat(),
                    "closes_at": row.closes_at.isoformat(),
                    "length_seconds": row.length_seconds,
                    "close_drand_round": row.close_drand_round,
                    "late": row.late,
                    "validators": row.validators,
                    "main_commit": main_before,
                    "main_commit_after": row.main_commit_after,
                    "winners": winners,
                    "merged": {o.project: o.merged for o in outcomes if o.merged},
                    "refused_merges": [
                        r | {"project": o.project} for o in outcomes for r in o.refused
                    ],
                    "next_length_seconds": next_row.length_seconds if next_row else None,
                }
                | scored_with,
            )
        log.info("round %s finalized: merged %s", number, sorted(merged))
