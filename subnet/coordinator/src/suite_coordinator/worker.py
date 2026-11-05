"""The round loop: open and close rounds, start evaluations, and finalize them in order."""

import logging
import threading
from collections import defaultdict
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from suite_coordinator.context import controls, evaluation_context, met_criteria
from suite_coordinator.intake import Rejected, all_revealed, bundle_of, take_in
from suite_coordinator.ledger_store import append
from suite_coordinator.merging import MergeOutcome, merge_project
from suite_coordinator.models import (
    Evaluation,
    FixedBug,
    MetCriterion,
    Report,
    Round,
    Submission,
)
from suite_coordinator.service import Coordinator
from suite_harness.pipeline import Submission as HarnessSubmission
from suite_harness.pipeline import evaluate
from suite_shared.consensus import SignedReport, combine
from suite_shared.context import EvaluationContext
from suite_shared.incentives import Contender, ranked
from suite_shared.rounds import next_length, schedule
from suite_shared.sealing import SealError

log = logging.getLogger("suite.coordinator")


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
    }


class RoundWorker:
    def __init__(self, coordinator: Coordinator, clock: Callable[[], datetime] = _now) -> None:
        self.coordinator = coordinator
        self.clock = clock
        self.stopping = threading.Event()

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
            self._clock(session, self.clock(), settings.length_seconds)

    def advance(self) -> None:
        while self._advance(self.clock()):
            pass

    def _clock(self, session: Session, now: datetime, base_length: int) -> None:
        current = session.scalars(select(Round).order_by(Round.number.desc()).limit(1)).first()
        if current is None:
            current = self._open(session, schedule(1, now, base_length), late=False)
        settings = self.coordinator.rounds()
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
        """Moves the oldest unfinished closed round one step. Returns True if it did."""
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
                grace = row.closes_at + timedelta(seconds=settings.reveal_grace_seconds)
                if not all_revealed(session, row) and now < grace:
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
        main = coordinator.main()
        projects = set(coordinator.projects(main))
        with coordinator.sessions.begin() as session:
            row = session.get(Round, number)
            assert row is not None
            banned = controls(session, "coldkey_banned")
            paused = controls(session, "project_paused")
            accepted, rejected = take_in(session, coordinator.blobs, row, banned, paused, projects)
            self._record_rejections(session, rejected)
            carried = session.scalars(
                select(Submission).where(
                    Submission.status == "active",
                    Submission.carry_left >= 1,
                    Submission.round < number,
                    Submission.coldkey.not_in(banned) if banned else Submission.id.is_not(None),
                )
            ).all()
            candidates = [(s.id, False) for s in accepted] + [
                (s.id, True) for s in carried if s.project not in paused
            ]
        passed = [
            (sid, carry) for sid, carry in candidates if self._screen(number, sid, carry, main)
        ]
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
            row.main_commit = main
            row.validators = coordinator.validators()
            row.evaluation_started_at = self.clock()
        log.info("round %s: evaluating %s submissions on %s", number, len(passed), main[:9])

    def _screen(self, number: int, submission_id: str, carry: bool, main: str) -> bool:
        """The owner's cheap gates. A failure is recorded in the ledger and ends the submission."""
        coordinator = self.coordinator
        with coordinator.sessions() as session:
            submission = session.get(Submission, submission_id)
            assert submission is not None
            context = EvaluationContext(submission.id, submission.coldkey, submission.committed_at)
            try:
                bundle = bundle_of(coordinator.blobs, submission)
            except SealError as error:
                report: dict[str, Any] = {
                    "status": "failed",
                    "error": {"code": "MINER_SEAL", "message": str(error)},
                }
            else:
                config = coordinator.harness("screen", main, screen_only=True)
                report = evaluate(config, HarnessSubmission(bundle.patch, bundle.manifest, context))
        if report["status"] == "scored":
            return True
        if report["status"] == "error":
            log.warning("screener error on %s: %s", submission_id, report.get("error"))
            return True
        with coordinator.sessions.begin() as session:
            submission = session.get(Submission, submission_id)
            assert submission is not None
            submission.status = "failed" if carry else "screened_out"
            submission.code = report["error"]["code"]
            submission.message = report["error"]["message"][:2000]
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
                select(Report.validator).where(
                    Report.round >= row.number - 10, Report.round < row.number
                )
            )
        )
        expected = expected & recent or expected
        evaluations = session.scalars(
            select(Evaluation.submission_id).where(Evaluation.round == row.number)
        ).all()
        if not evaluations or not expected:
            return True
        seen: dict[str, set[str]] = defaultdict(set)
        for report in session.scalars(select(Report).where(Report.round == row.number)):
            seen[report.submission_id].add(report.validator)
        return all(expected <= seen[sid] for sid in evaluations)

    def finalize(self, number: int) -> None:
        coordinator = self.coordinator
        with coordinator.sessions.begin() as session:
            row = session.get(Round, number)
            assert row is not None and row.main_commit is not None
            main_before = row.main_commit
            scoring = coordinator.scoring(main_before)
            settings = coordinator.rounds(main_before)
            expected = {v["hotkey"] for v in row.validators}
            paused = controls(session, "project_paused")
            results: dict[str, Any] = {}
            submissions: dict[str, Submission] = {}
            contenders: dict[str, list[Contender]] = defaultdict(list)
            evaluations = session.scalars(
                select(Evaluation).where(Evaluation.round == number)
            ).all()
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
                results[evaluation.submission_id] = (evaluation, result)
                submission = session.get(Submission, evaluation.submission_id)
                assert submission is not None
                submissions[submission.id] = submission
                if result.status == "scored":
                    submission.score = result.submission_score
                    submission.fingerprints = result.fingerprints
                    contenders[submission.project].append(
                        Contender(submission.id, result.submission_score, submission.commit_block)
                    )
                append(
                    session,
                    coordinator.keys,
                    "submission",
                    number,
                    _submission_body(submission, number, evaluation.carry_over)
                    | result.to_json()
                    | {"main_commit": main_before},
                )
            queues: dict[str, list[Submission]] = {
                project: [submissions[c.submission_id] for c in ranked(entries)]
                for project, entries in contenders.items()
                if project not in paused
            }
            met = frozenset(met_criteria(session))
            winners = {project: entries[0].id for project, entries in queues.items() if entries}
            session.flush()
            session.expunge_all()
        outcomes = self._merge_all(number, queues, met)
        scored_with = {
            "half_life_hours": scoring.score.half_life_hours,
            "winner_boost": scoring.score.winner_boost,
        }
        self._record_outcome(
            number, outcomes, results, settings.carry_over_rounds, main_before, winners, scored_with
        )

    def _merge_all(
        self, number: int, queues: dict[str, list[Submission]], met: frozenset[str]
    ) -> list[MergeOutcome]:
        if not queues:
            return []
        with ThreadPoolExecutor(max_workers=len(queues)) as pool:
            futures = [
                pool.submit(merge_project, self.coordinator, number, project, list(entries), met)
                for project, entries in sorted(queues.items())
            ]
            return [f.result() for f in futures]

    def _record_outcome(
        self,
        number: int,
        outcomes: list[MergeOutcome],
        results: dict[str, Any],
        carry_rounds: int,
        main_before: str,
        winners: dict[str, str],
        scored_with: dict[str, float],
    ) -> None:
        coordinator = self.coordinator
        merged = {o.merged for o in outcomes if o.merged}
        with coordinator.sessions.begin() as session:
            for outcome in outcomes:
                if outcome.merged is None:
                    continue
                submission = session.get(Submission, outcome.merged)
                assert submission is not None
                _, result = results[outcome.merged]
                submission.status = "merged"
                submission.merged_commit = outcome.commit
                for criterion in result.criteria:
                    if session.get(MetCriterion, criterion) is None:
                        session.add(
                            MetCriterion(
                                criterion=criterion,
                                project=outcome.project,
                                submission_id=submission.id,
                                round=number,
                            )
                        )
                for bug in result.bugs:
                    if session.get(FixedBug, bug) is None:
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
            for submission_id, (evaluation, result) in results.items():
                if submission_id in merged:
                    continue
                submission = session.get(Submission, submission_id)
                assert submission is not None
                if result.status == "failed":
                    submission.status, submission.code = "failed", result.code
                    continue
                if not evaluation.carry_over:
                    submission.carry_left = carry_rounds
                elif result.status == "scored":
                    submission.carry_left -= 1
                submission.status = "active" if submission.carry_left >= 1 else "expired"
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
