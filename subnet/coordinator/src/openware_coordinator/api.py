"""The coordinator's HTTP API. Reads are public; uploads and reports are hotkey-signed (btauth/1)."""

import hmac
import math
import threading
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from openware_chain.auth import AuthError, RequestVerifier, is_signed
from openware_chain.keys import verify
from openware_coordinator import spec_view
from openware_coordinator.audit_model import load as load_model
from openware_coordinator.audit_model import model_file
from openware_coordinator.context import controls, listed_items
from openware_coordinator.controls import revert_merge, set_control
from openware_coordinator.dashboard import audits, merge_risks, round_summaries
from openware_coordinator.ledger_store import latest, records
from openware_coordinator.limits import BodyLimit, SenderLimit
from openware_coordinator.models import (
    Evaluation,
    ImageRelease,
    OwnerMerge,
    Report,
    Round,
    Submission,
)
from openware_coordinator.owner_merges import count
from openware_coordinator.owner_merges import newest as newest_owner_merges
from openware_coordinator.owner_merges import queue as queue_owner_merge
from openware_coordinator.owner_merges import to_json as owner_merge_json
from openware_coordinator.pace import next_opens_in
from openware_coordinator.published import KeptAnswers, LedgerText, json_list
from openware_coordinator.service import Coordinator
from openware_coordinator.uploads import (
    UploadRefusedError,
    accept_upload,
    delete_blobs,
    miners_by_project,
)
from openware_harness.model import store as model_store
from openware_shared.anticheat import evidence, tallies
from openware_shared.claims import UNTESTED, untested_report
from openware_shared.consensus import usable
from openware_shared.errors import HarnessError
from openware_shared.images import ImageRelease as SignedImage
from openware_shared.images import check_release
from openware_shared.incentives import miner_weights
from openware_shared.ledger import Record, banned_coldkeys, coldkeys_of, digest, replay_scores
from openware_shared.schemas import problems
from openware_shared.scoring import ClaimSettings

VERSION = "0.1.0"
REPORT_BODY_LIMIT = 8 * 1024 * 1024
"""Bytes. A full report with every gate, claim and fingerprint stays under one megabyte."""
BODY_LIMIT = 64 * 1024
"""Bytes, for every request that is not an upload, an owner merge or a report."""
FOREVER = "public, max-age=31536000, immutable"
"""Cache-Control of an answer that never changes."""
ROUNDS_OF_REPORTS = 20
"""A report may still come in for one of this many last rounds, if only to be told it is late."""
PATCH_PATHS = ("/v1/uploads", "/v1/admin/merges")
"""The paths that carry a change, which may be as large as an upload."""


class ControlRequest(BaseModel):
    target: str
    on: bool = True
    reason: str


class RevertRequest(BaseModel):
    submission_id: str
    reason: str


class MergeRequest(BaseModel):
    project: str = Field(min_length=1, max_length=64)
    base_commit: str = Field(pattern=r"^[0-9a-f]{7,40}$")
    patch: str = Field(min_length=1)
    reason: str = ""


class CountRequest(BaseModel):
    project: str = Field(min_length=1, max_length=64)
    passing: list[str] = Field(min_length=1, max_length=5000)
    reason: str = ""


class AuditModelRequest(BaseModel):
    api: Literal["openai", "anthropic"]
    url: str = Field(default="", max_length=500)
    model: str = Field(min_length=1, max_length=200)
    api_key: str = Field(default="", max_length=2000)
    """Empty keeps the saved key."""
    settings: dict[str, Any] = Field(default_factory=dict)


class ImageRequest(BaseModel):
    image: str
    weights_version: int
    created_at: str
    signer: str
    signature: str


class ReportRequest(BaseModel):
    round: int
    submission_id: str
    report: dict[str, Any]
    signature: str


def _finite(value: Any) -> bool:
    """Whether parsed JSON holds no NaN or infinity, which JSON parsers accept and neither the
    database nor a JSON response can carry."""
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, dict):
        return all(_finite(item) for item in value.values())
    if isinstance(value, list):
        return all(_finite(item) for item in value)
    return True


def report_problems(
    report: dict[str, Any], submission_id: str, main_commit: str, schema_dir: Path
) -> list[str]:
    """Why a validator's report is not stored, as readable lines; none when it is.

    A report with a result must follow the report schema of the round's main commit, be one
    consensus can combine, and name the submission and the commit it is filed under, which its
    validator signed. A report without a result (status `error`) is checked against no schema:
    consensus leaves it out, and it is how the harness reports output that breaks its own schema.
    No report is stored with a number that is not finite, whatever its status.
    """
    if not _finite(report):
        return ["The report holds a number that is not finite"]
    status = report.get("status")
    if status == "error":
        return []
    if status == UNTESTED:
        as_agreed = report == untested_report(submission_id, main_commit)
        return [] if as_agreed else ["The report says more or less than that nobody tested this"]
    if status not in ("scored", "failed"):
        return ["status must be scored, failed, untested or error"]
    found = problems(schema_dir, "score-report.schema.json", report)
    if found:
        return found
    evaluated = report["submission"]
    if evaluated["id"] != submission_id:
        found.append(f"The report is for submission {evaluated['id']}, not {submission_id}")
    if evaluated["main_commit"] != main_commit:
        found.append(
            f"The report is for main {evaluated['main_commit']}; the round is on {main_commit}"
        )
    if not usable(report):
        found.append("The report cannot be combined with other reports")
    return found


def _flags(
    history: list[Record], settings: ClaimSettings, banned: set[str]
) -> list[dict[str, Any]]:
    """The miners the anti-cheat watches: those with more than one claim that was too high, and
    those it blacklisted. `share` is how far their points are towards the limit."""
    blacklisted = {
        r.body["target"]: r.body
        for r in history
        if r.kind == "control" and r.body.get("by") == "anti-cheat" and r.body["target"] in banned
    }
    found = {
        coldkey: {"points": tally.points, "claims": evidence(tally)}
        for coldkey, tally in tallies(history, settings).items()
        if coldkey not in banned
    } | {
        coldkey: {"points": b["points"], "claims": b["claims"]}
        for coldkey, b in blacklisted.items()
    }
    flags = [
        {
            "coldkey": coldkey,
            "blacklisted": coldkey in blacklisted,
            "share": round(min(1.0, seen["points"] / settings.blacklist_points), 4),
            "claims": seen["claims"],
        }
        for coldkey, seen in found.items()
        if coldkey in blacklisted or len(seen["claims"]) > 1
    ]
    return sorted(flags, key=lambda flag: (-flag["share"], flag["coldkey"]))


def _scores_json(history: list[Record], coordinator: Coordinator, main: str) -> dict[str, Any]:
    scoring = coordinator.scoring(main)
    replayed = replay_scores(history)
    banned = banned_coldkeys(history)
    coldkeys = coldkeys_of(history)
    eligible = {h for h, _ in replayed if coldkeys.get(h) not in banned}
    shares = {p.id: p.emission_share for p in coordinator.projects(main).values()}
    weights = miner_weights(
        replayed,
        shares,
        eligible,
        scoring.score.concentration_cap,
        scoring.score.cap_min_miners,
    )
    return {
        "scores": [
            {"hotkey": h, "project": p, "score": round(s, 6)}
            for (h, p), s in sorted(replayed.items())
        ],
        "weights": {h: round(w, 6) for h, w in weights.items()},
        "flags": _flags(history, scoring.claims, banned),
    }


def _round_json(row: Round) -> dict[str, Any]:
    return {
        "number": row.number,
        "status": row.status,
        "opens_at": row.opens_at.isoformat(),
        "closes_at": row.closes_at.isoformat(),
        "close_drand_round": row.close_drand_round,
        "length_seconds": row.length_seconds,
        "main_commit": row.main_commit,
        "main_commit_after": row.main_commit_after,
        "validators": row.validators,
        "evaluation_started_at": _iso(row.evaluation_started_at),
        "finalized_at": _iso(row.finalized_at),
    }


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment else None


def _submission_json(row: Submission) -> dict[str, Any]:
    return {
        "id": row.id,
        "round": row.round,
        "project": row.project,
        "hotkey": row.hotkey,
        "coldkey": row.coldkey,
        "status": row.status,
        "code": row.code,
        "message": row.message,
        "score": row.score,
        "carry_left": row.carry_left,
        "merged_commit": row.merged_commit,
        "commit_block": row.commit_block,
    }


def create_app(coordinator: Coordinator) -> FastAPI:
    app = FastAPI(title="Openware coordinator", version=VERSION)

    def body_limit(path: str) -> int:
        if path in PATCH_PATHS:
            return coordinator.rounds().uploads.max_blob_kb * 1024
        return REPORT_BODY_LIMIT if path == "/v1/reports" else BODY_LIMIT

    # Added first, so CORS wraps them and a refusal reaches a browser like any other answer.
    app.add_middleware(BodyLimit, limit_of=body_limit)
    app.add_middleware(SenderLimit)
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"]
    )
    verifier = RequestVerifier(coordinator.keys.hotkey_ss58)
    ledger_text = LedgerText(coordinator.sessions)
    kept_reports = KeptAnswers()
    scores_lock = threading.Lock()
    scores_cache: dict[tuple[int, str | None, str], dict[str, Any]] = {}

    async def signed_caller(request: Request) -> tuple[str, bytes]:
        if not is_signed(request.headers):
            raise HTTPException(401, "Signature check failed: the request is not signed")
        body = await request.body()
        path = request.url.path + (f"?{request.url.query}" if request.url.query else "")
        headers = dict(request.headers)
        try:
            caller = await run_in_threadpool(verifier.caller, headers, body, request.method, path)
            return caller, body
        except AuthError as error:
            raise HTTPException(401, f"Signature check failed: {error}") from error

    def admin(request: Request) -> None:
        token = coordinator.settings.admin_token
        given = request.headers.get("authorization", "").removeprefix("Bearer ")
        if not token or not hmac.compare_digest(token, given):
            raise HTTPException(401, "Admin token required")

    @app.get("/v1/info")
    def info() -> dict[str, Any]:
        return {
            "version": VERSION,
            "netuid": coordinator.settings.netuid,
            "coordinator_hotkey": coordinator.keys.hotkey_ss58,
            "main_commit": coordinator.main(),
        }

    @app.get("/v1/rounds/current")
    def current_round() -> dict[str, Any]:
        now = datetime.now(UTC)
        with coordinator.sessions() as session:
            row = session.scalars(select(Round).order_by(Round.number.desc()).limit(1)).first()
            if row is None:
                raise HTTPException(503, "No round is open yet")
            opens = None
            if row.status != "open":
                at_once = coordinator.lanes(coordinator.main()).count
                wait = next_opens_in(
                    session, now, at_once, coordinator.rounds().open_before_seconds
                )
                opens = None if wait is None else (now + timedelta(seconds=wait)).isoformat()
            limits = coordinator.rounds().uploads
            return _round_json(row) | {
                "next_opens_at": opens,
                "projects_per_miner": limits.projects_per_miner,
                "miners_per_project": limits.miners_per_project,
                "miners": miners_by_project(session, row.number),
                "now": now.isoformat(),
            }

    @app.get("/v1/rounds")
    def rounds(limit: int = Query(20, le=200), status: str | None = None) -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            return round_summaries(session, limit, status)

    @app.get("/v1/rounds/{number}")
    def round_detail(number: int) -> dict[str, Any]:
        with coordinator.sessions() as session:
            row = session.get(Round, number)
            if row is None:
                raise HTTPException(404, "No such round")
            evaluations = session.scalars(
                select(Evaluation).where(Evaluation.round == number)
            ).all()
            return _round_json(row) | {
                "evaluations": [
                    {
                        "submission_id": e.submission_id,
                        "carry_over": e.carry_over,
                        "result": e.result,
                    }
                    for e in evaluations
                ],
                "ledger": [
                    r.to_json() for r in records(session, round_number=number, limit=10_000)
                ],
            }

    @app.get("/v1/rounds/{number}/evaluations")
    def evaluations(number: int) -> dict[str, Any]:
        """What validators evaluate this round: each submission's keys, seal digests and context."""
        with coordinator.sessions() as session:
            row = session.get(Round, number)
            if row is None or row.status not in ("evaluating", "finalized"):
                raise HTTPException(404, "The round is not being evaluated")
            tasks = []
            competing = (
                select(Evaluation, Submission)
                .join(Submission, Submission.id == Evaluation.submission_id)
                .where(Evaluation.round == number)
                .order_by(Evaluation.id)
            )
            for evaluation, submission in session.execute(competing):
                tasks.append(
                    {
                        "submission_id": submission.id,
                        "project": submission.project,
                        "hotkey": submission.hotkey,
                        "coldkey": submission.coldkey,
                        "round_submitted": submission.round,
                        "commit_block": submission.commit_block,
                        "revealed_block": submission.revealed_block,
                        "blob_sha256": submission.blob_sha256,
                        "bundle_sha256": submission.bundle_sha256,
                        "key": submission.key_hex,
                        "carry_over": evaluation.carry_over,
                        "context": evaluation.context,
                    }
                )
            return {"round": _round_json(row), "tasks": tasks}

    @app.get("/v1/rounds/{number}/reports")
    def round_reports(number: int) -> Response:
        with coordinator.sessions() as session:
            row = session.get(Round, number)
            if row is None or row.status != "finalized":
                raise HTTPException(404, "Reports are published once the round is finalized")
        body = kept_reports.get(number, lambda: published_reports(number))
        return Response(body, media_type="application/json", headers={"Cache-Control": FOREVER})

    def published_reports(number: int) -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            return [
                {
                    "submission_id": r.submission_id,
                    "validator": r.validator,
                    "stake": r.stake,
                    "report": r.report,
                    "report_sha256": r.report_sha256,
                    "signature": r.signature,
                }
                for r in session.scalars(select(Report).where(Report.round == number))
            ]

    def accepting(
        session: Session, posted: ReportRequest, caller: str, lock: bool = False
    ) -> tuple[str, float]:
        """The round's main commit and the caller's stake, while the round takes the caller's
        report on the submission. Raises the refusal otherwise.

        With `lock` the round's row stays locked until the transaction ends. Writing the
        consensus locks it too, so a report is stored either before the consensus reads the
        round's reports or not at all.
        """
        row = session.get(Round, posted.round, with_for_update=lock)
        if row is None or row.status != "evaluating" or row.main_commit is None:
            raise HTTPException(409, "The round is not being evaluated")
        stakes = {v["hotkey"]: float(v["stake"]) for v in row.validators}
        if caller not in stakes:
            raise HTTPException(403, "Not one of this round's validators")
        evaluation = session.scalars(
            select(Evaluation).where(
                Evaluation.round == posted.round,
                Evaluation.submission_id == posted.submission_id,
            )
        ).first()
        if evaluation is None:
            raise HTTPException(404, "No such submission in this round")
        if evaluation.result is not None:
            raise HTTPException(409, "The round's result for this submission is already recorded")
        return row.main_commit, stakes[caller]

    def store_report(caller: str, posted: ReportRequest, report_sha: str) -> None:
        with coordinator.sessions() as session:
            main, _ = accepting(session, posted, caller)
        found = report_problems(
            posted.report, posted.submission_id, main, coordinator.checkout(main) / "schemas"
        )
        if found:
            raise HTTPException(400, "The report is refused: " + "; ".join(found[:5]))
        with coordinator.sessions.begin() as session:
            _, stake = accepting(session, posted, caller, lock=True)
            previous = session.scalars(
                select(Report).where(
                    Report.round == posted.round,
                    Report.submission_id == posted.submission_id,
                    Report.validator == caller,
                )
            ).first()
            if previous is not None:
                session.delete(previous)
                session.flush()
            session.add(
                Report(
                    round=posted.round,
                    submission_id=posted.submission_id,
                    validator=caller,
                    stake=stake,
                    report=posted.report,
                    report_sha256=report_sha,
                    signature=posted.signature,
                    created_at=datetime.now(UTC),
                )
            )

    def take_report(caller: str, body: bytes) -> dict[str, Any]:
        """Stores a signed report. The caller is known to be a validator before its body is read,
        as reading a large one takes the processor for seconds."""
        with coordinator.sessions() as session:
            recent = session.scalars(
                select(Round.validators).order_by(Round.number.desc()).limit(ROUNDS_OF_REPORTS)
            )
            if not any(caller == v["hotkey"] for validators in recent for v in validators):
                raise HTTPException(403, "Not one of the last rounds' validators")
        try:
            posted = ReportRequest.model_validate_json(body)
            signature = bytes.fromhex(posted.signature)
        except ValueError as error:
            raise HTTPException(
                400, "The body must hold round, submission_id, report and a hex signature"
            ) from error
        report_sha = digest(posted.report)
        if not verify(caller, bytes.fromhex(report_sha), signature):
            raise HTTPException(400, "The report signature does not match the report")
        store_report(caller, posted, report_sha)
        return {"report_sha256": report_sha}

    @app.post("/v1/reports")
    async def post_report(request: Request) -> dict[str, Any]:
        caller, body = await signed_caller(request)
        return await run_in_threadpool(take_report, caller, body)

    def take_upload(
        caller: str, project: str, bundle_sha256: str, round_number: int, blob: bytes
    ) -> dict[str, Any]:
        main = coordinator.main()
        settings = coordinator.rounds(main).uploads
        projects = set(coordinator.projects(main))
        try:
            with coordinator.upload_lock, coordinator.sessions.begin() as session:
                receipt = accept_upload(
                    session, coordinator.blobs, caller, project, bundle_sha256, round_number, blob,
                    datetime.now(UTC), settings, projects,
                )  # fmt: skip
        except UploadRefusedError as refused:
            raise HTTPException(refused.status, refused.message) from refused
        delete_blobs(coordinator.blobs, receipt.replaced)
        return {"blob_sha256": receipt.blob_sha256}

    @app.post("/v1/uploads")
    async def upload(
        request: Request,
        project: str,
        bundle_sha256: str,
        round_number: int = Query(alias="round"),
    ) -> dict[str, Any]:
        caller, body = await signed_caller(request)
        return await run_in_threadpool(
            take_upload, caller, project, bundle_sha256, round_number, body
        )

    @app.get("/v1/blobs/{sha256}")
    def blob(sha256: str) -> Response:
        data = coordinator.blobs.get(sha256)
        if data is None:
            raise HTTPException(404, "No such blob")
        return Response(data, media_type="application/octet-stream")

    @app.get("/v1/spec")
    def spec() -> dict[str, Any]:
        main = coordinator.main()
        with coordinator.sessions() as session:
            done = listed_items(session)
            paused = controls(session, "project_paused")
        names = coordinator.app_names(main)
        feature_base = coordinator.scoring(main).value.feature_base
        projects = {}
        for project in coordinator.projects(main).values():
            loaded = coordinator.spec(project.id, main)
            if loaded is None:
                continue
            projects[project.id] = spec_view.summary(
                project, names[project.id], loaded, done[project.id], feature_base
            ) | {"paused": project.id in paused}
        return {"main_commit": main, "projects": projects}

    @app.get("/v1/spec/{project}")
    def spec_text(project: str) -> dict[str, Any]:
        main = coordinator.main()
        known = project in coordinator.projects(main)
        loaded = coordinator.spec(project, main) if known else None
        if loaded is None:
            raise HTTPException(404, "No such project")
        return {"main_commit": main} | spec_view.text(loaded)

    @app.get("/v1/ledger/head")
    def ledger_head() -> dict[str, Any]:
        """The newest record's sequence number and hash; seq is -1 while the ledger is empty."""
        with coordinator.sessions() as session:
            newest = latest(session)
            return {"seq": newest.seq, "hash": newest.hash} if newest else {"seq": -1, "hash": None}

    @app.get("/v1/ledger")
    def ledger(after: int = -1, limit: int = Query(1000, ge=1, le=10_000)) -> Response:
        page = ledger_text.page(after, limit)
        # A full page never changes; a shorter one grows with the next record.
        age = FOREVER if len(page) == limit else "no-cache"
        return StreamingResponse(
            json_list(page), media_type="application/json", headers={"Cache-Control": age}
        )

    @app.get("/v1/submissions")
    def submissions(
        hotkey: str | None = None,
        round_number: int | None = Query(None, alias="round"),
        limit: int = Query(100, le=1000),
    ) -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            query = select(Submission)
            if hotkey:
                query = query.where(Submission.hotkey == hotkey)
            if round_number is not None:
                query = query.where(Submission.round == round_number)
            rows = session.scalars(query.order_by(Submission.round.desc()).limit(limit))
            return [_submission_json(r) for r in rows]

    @app.get("/v1/scores")
    def scores() -> dict[str, Any]:
        """Miner scores and weights replayed from the ledger, as validators compute them.

        The answer changes only when the ledger grows or main moves, so it is computed once for
        each such state: replaying reads every record.
        """
        main = coordinator.main()
        with coordinator.sessions() as session:
            newest = latest(session)
        head = (newest.seq, newest.hash) if newest else (-1, None)
        with scores_lock:
            known = scores_cache.get((*head, main))
            if known is not None:
                return known
            with coordinator.sessions() as session:
                history = records(session, limit=10**9)
            # A record appended since the head was read is part of what was replayed.
            replayed = (history[-1].seq, history[-1].hash) if history else (-1, None)
            scores_cache.clear()
            scores_cache[(*replayed, main)] = _scores_json(history, coordinator, main)
            return scores_cache[(*replayed, main)]

    @app.get("/v1/controls")
    def control_state() -> dict[str, list[str]]:
        with coordinator.sessions() as session:
            return {
                "paused_projects": sorted(controls(session, "project_paused")),
                "banned_coldkeys": sorted(controls(session, "coldkey_banned")),
            }

    @app.get("/v1/admin/session")
    def owner_session(request: Request, response: Response) -> dict[str, Any]:
        """Lets the owner page sign in with the admin token alone: the release service's token
        comes from here, so the owner never enters it."""
        admin(request)
        response.headers["Cache-Control"] = "no-store"
        return {"release_token": coordinator.settings.release_token or None}

    @app.get("/v1/dashboard")
    def dashboard(request: Request) -> dict[str, Any]:
        admin(request)
        with coordinator.sessions() as session:
            merges = merge_risks(coordinator, session)
            summaries = round_summaries(session, 20)
            audit_rows = audits(session)
            owner_merges = newest_owner_merges(session)
        return {
            "merges": merges,
            "rounds": summaries,
            "audits": audit_rows,
            "owner_merges": owner_merges,
            "audit_model": model_store.public(load_model(coordinator.settings)),
        }

    @app.post("/v1/admin/audit-model")
    def save_audit_model(posted: AuditModelRequest, request: Request) -> dict[str, Any]:
        """Sets the model of the AI security reviews, once it has answered one short request."""
        admin(request)
        saved = load_model(coordinator.settings)
        try:
            config = model_store.updated(
                saved, posted.api, posted.url, posted.model, posted.api_key, posted.settings
            )
            model_store.check(config)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except HarnessError as error:
            raise HTTPException(
                409, f"The model did not answer, so nothing was saved. {error.message}"
            ) from error
        model_store.save(model_file(coordinator.settings), config)
        return model_store.public(config)

    @app.post("/v1/admin/audit-model/remove")
    def remove_audit_model(request: Request) -> dict[str, str]:
        admin(request)
        model_store.remove(model_file(coordinator.settings))
        return {"status": "ok"}

    @app.post("/v1/admin/controls/{action}")
    def control(action: str, posted: ControlRequest, request: Request) -> dict[str, str]:
        admin(request)
        if action not in ("pause", "ban"):
            raise HTTPException(404, "Unknown control")
        try:
            set_control(coordinator, action, posted.target, posted.on, posted.reason)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {"status": "ok"}

    @app.post("/v1/admin/revert")
    def revert(posted: RevertRequest, request: Request) -> dict[str, str]:
        admin(request)
        try:
            commit = revert_merge(coordinator, posted.submission_id, posted.reason)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {"commit": commit}

    @app.post("/v1/admin/merges")
    def owner_merge(posted: MergeRequest, request: Request) -> dict[str, int]:
        """Queues a change the owner sends straight to main, without a round."""
        admin(request)
        try:
            merge_id = queue_owner_merge(
                coordinator, posted.project, posted.base_commit, posted.patch, posted.reason
            )
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {"id": merge_id}

    @app.post("/v1/admin/count")
    def owner_count(posted: CountRequest, request: Request) -> dict[str, Any]:
        """Lists what a native project meets, as the owner measured it."""
        admin(request)
        try:
            return count(coordinator, posted.project, set(posted.passing), posted.reason)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @app.get("/v1/admin/merges/{merge_id}")
    def owner_merge_state(merge_id: int, request: Request) -> dict[str, Any]:
        admin(request)
        with coordinator.sessions() as session:
            row = session.get(OwnerMerge, merge_id)
            if row is None:
                raise HTTPException(404, "No such owner merge")
            return owner_merge_json(row)

    def newest_image(session: Session) -> ImageRelease | None:
        query = select(ImageRelease).order_by(ImageRelease.id.desc()).limit(1)
        return session.scalars(query).first()

    def image_json(row: ImageRelease) -> dict[str, Any]:
        return {
            "image": row.image,
            "weights_version": row.weights_version,
            "created_at": row.created_at,
            "signer": row.signer,
            "signature": row.signature,
        }

    @app.get("/v1/image")
    def image() -> dict[str, Any]:
        """The newest owner-signed image release, which validators' updaters run."""
        with coordinator.sessions() as session:
            row = newest_image(session)
            if row is None:
                raise HTTPException(404, "No image release is published")
            return image_json(row)

    @app.get("/v1/images")
    def images() -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            rows = session.scalars(select(ImageRelease).order_by(ImageRelease.id.desc()))
            return [
                image_json(row) | {"published_at": row.published_at.isoformat()} for row in rows
            ]

    @app.post("/v1/admin/image")
    def publish_image(posted: ImageRequest, request: Request) -> dict[str, str]:
        admin(request)
        release = SignedImage(**posted.model_dump())
        try:
            check_release(release, coordinator.chain.owner_hotkey(), verify)
            created = datetime.fromisoformat(release.created_at)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        with coordinator.sessions.begin() as session:
            newest = newest_image(session)
            if newest is not None and created <= datetime.fromisoformat(newest.created_at):
                raise HTTPException(409, "A newer or equal release is already published")
            session.add(ImageRelease(**posted.model_dump(), published_at=datetime.now(UTC)))
        return {"image": release.image}

    return app
