"""The coordinator's HTTP API. Reads are public; uploads and reports are hotkey-signed (btauth/1)."""

import hmac
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select

from suite_chain.auth import AuthError, RequestVerifier
from suite_chain.keys import verify
from suite_coordinator.context import controls, met_criteria
from suite_coordinator.controls import revert_merge, set_control
from suite_coordinator.dashboard import merge_risks, round_summaries
from suite_coordinator.ledger_store import records
from suite_coordinator.models import Evaluation, Issue, Report, Round, Submission
from suite_coordinator.releases import record_release_action, release_api, release_state
from suite_coordinator.service import Coordinator
from suite_coordinator.uploads import (
    UploadRefusedError,
    accept_upload,
    credit_rao,
    current_price_rao,
)
from suite_releaser.client import ReleaseApi, ReleaseApiError
from suite_shared.incentives import miner_weights
from suite_shared.ledger import banned_coldkeys, digest, replay_scores
from suite_shared.spec import load_spec

VERSION = "0.1.0"


class ControlRequest(BaseModel):
    target: str
    on: bool = True
    reason: str


class RevertRequest(BaseModel):
    submission_id: str
    reason: str


class PromoteRequest(BaseModel):
    reason: str


class RollbackRequest(BaseModel):
    environment: str
    release: str | None = None
    reason: str


class ScheduleRequest(BaseModel):
    enabled: bool
    hours_utc: list[int]
    reason: str


class IssueRequest(BaseModel):
    id: int
    project: str
    feature: str
    severity: str


class ReportRequest(BaseModel):
    round: int
    submission_id: str
    report: dict[str, Any]
    signature: str


def _round_json(row: Round) -> dict[str, Any]:
    return {
        "number": row.number,
        "status": row.status,
        "opens_at": row.opens_at.isoformat(),
        "closes_at": row.closes_at.isoformat(),
        "close_drand_round": row.close_drand_round,
        "length_seconds": row.length_seconds,
        "late": row.late,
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
    app = FastAPI(title="Suite coordinator", version=VERSION)
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"]
    )
    verifier = RequestVerifier(coordinator.keys.hotkey_ss58)

    async def signed_caller(request: Request) -> tuple[str, bytes]:
        body = await request.body()
        path = request.url.path + (f"?{request.url.query}" if request.url.query else "")
        try:
            return verifier.caller(dict(request.headers), body, request.method, path), body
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
            row = session.scalars(
                select(Round).where(Round.status == "open").order_by(Round.number.desc())
            ).first()
            if row is None:
                raise HTTPException(503, "No round is open yet")
            price = current_price_rao(session, now, coordinator.rounds().uploads)
            return _round_json(row) | {"upload_price_rao": price, "now": now.isoformat()}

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
            for evaluation in session.scalars(select(Evaluation).where(Evaluation.round == number)):
                submission = session.get(Submission, evaluation.submission_id)
                assert submission is not None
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
    def round_reports(number: int) -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            row = session.get(Round, number)
            if row is None or row.status != "finalized":
                raise HTTPException(404, "Reports are published once the round is finalized")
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

    @app.post("/v1/reports")
    async def post_report(request: Request) -> dict[str, Any]:
        caller, body = await signed_caller(request)
        posted = ReportRequest.model_validate_json(body)
        report_sha = digest(posted.report)
        if not verify(caller, bytes.fromhex(report_sha), bytes.fromhex(posted.signature)):
            raise HTTPException(400, "The report signature does not match the report")
        with coordinator.sessions.begin() as session:
            row = session.get(Round, posted.round)
            if row is None or row.status != "evaluating":
                raise HTTPException(409, "The round is not being evaluated")
            stakes = {v["hotkey"]: float(v["stake"]) for v in row.validators}
            if caller not in stakes:
                raise HTTPException(403, "Not one of this round's validators")
            exists = session.scalars(
                select(Evaluation).where(
                    Evaluation.round == posted.round,
                    Evaluation.submission_id == posted.submission_id,
                )
            ).first()
            if exists is None:
                raise HTTPException(404, "No such submission in this round")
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
                    stake=stakes[caller],
                    report=posted.report,
                    report_sha256=report_sha,
                    signature=posted.signature,
                    created_at=datetime.now(UTC),
                )
            )
        return {"report_sha256": report_sha}

    @app.post("/v1/uploads")
    async def upload(
        request: Request,
        project: str,
        bundle_sha256: str,
        round_number: int = Query(alias="round"),
    ) -> dict[str, Any]:
        caller, body = await signed_caller(request)
        settings = coordinator.rounds().uploads
        projects = set(coordinator.projects())
        try:
            with coordinator.sessions.begin() as session:
                receipt = accept_upload(
                    session, coordinator.blobs, caller, project, bundle_sha256, round_number, body,
                    datetime.now(UTC), settings, projects,
                )  # fmt: skip
        except UploadRefusedError as refused:
            raise HTTPException(refused.status, refused.message) from refused
        return {
            "blob_sha256": receipt.blob_sha256,
            "price_rao": receipt.price_rao,
            "credit_rao": receipt.credit_rao,
        }

    @app.get("/v1/credit/{coldkey}")
    def credit(coldkey: str) -> dict[str, Any]:
        with coordinator.sessions() as session:
            return {
                "coldkey": coldkey,
                "credit_rao": credit_rao(session, coldkey),
                "upload_price_rao": current_price_rao(
                    session, datetime.now(UTC), coordinator.rounds().uploads
                ),
            }

    @app.get("/v1/blobs/{sha256}")
    def blob(sha256: str) -> Response:
        data = coordinator.blobs.get(sha256)
        if data is None:
            raise HTTPException(404, "No such blob")
        return Response(data, media_type="application/octet-stream")

    @app.get("/v1/spec")
    def spec() -> dict[str, Any]:
        root = coordinator.checkout()
        with coordinator.sessions() as session:
            met = set(met_criteria(session))
            paused = controls(session, "project_paused")
        projects = {}
        for project in coordinator.projects().values():
            if not (root / "product/spec" / f"{project.id}.yaml").is_file():
                continue
            loaded = load_spec(root, project.id)
            projects[project.id] = {
                "emission_share": project.emission_share,
                "paused": project.id in paused,
                "features": [
                    {
                        "id": f.id,
                        "rank": f.rank,
                        "summary": f.summary,
                        "criteria": [{"id": c.id, "met": c.id in met} for c in f.criteria],
                    }
                    for f in loaded.features
                ],
            }
        return {"main_commit": coordinator.main(), "projects": projects}

    @app.get("/v1/ledger")
    def ledger(after: int = -1, limit: int = Query(1000, le=10_000)) -> list[dict[str, Any]]:
        with coordinator.sessions() as session:
            return [r.to_json() for r in records(session, after, limit)]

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
        """Miner scores and weights replayed from the ledger, as validators compute them."""
        with coordinator.sessions() as session:
            history = records(session, limit=10**9)
        scoring = coordinator.scoring()
        replayed = replay_scores(history)
        banned = banned_coldkeys(history)
        coldkeys = {
            r.body["hotkey"]: r.body.get("coldkey") for r in history if r.kind == "submission"
        }
        eligible = {h for h, _ in replayed if coldkeys.get(h) not in banned}
        shares = {p.id: p.emission_share for p in coordinator.projects().values()}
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
        }

    @app.get("/v1/controls")
    def control_state() -> dict[str, list[str]]:
        with coordinator.sessions() as session:
            return {
                "paused_projects": sorted(controls(session, "project_paused")),
                "disabled_tools": sorted(controls(session, "tool_disabled")),
                "banned_coldkeys": sorted(controls(session, "coldkey_banned")),
            }

    @app.get("/v1/dashboard")
    def dashboard(request: Request) -> dict[str, Any]:
        admin(request)
        with coordinator.sessions() as session:
            merges = merge_risks(coordinator, session)
            summaries = round_summaries(session, 20)
        return {
            "merges": merges,
            "rounds": summaries,
            "releases": release_state(coordinator),
        }

    @app.post("/v1/admin/controls/{action}")
    def control(action: str, posted: ControlRequest, request: Request) -> dict[str, str]:
        admin(request)
        if action not in ("pause", "disable_tool", "ban"):
            raise HTTPException(404, "Unknown control")
        set_control(coordinator, action, posted.target, posted.on, posted.reason)
        return {"status": "ok"}

    @app.post("/v1/admin/revert")
    def revert(posted: RevertRequest, request: Request) -> dict[str, str]:
        admin(request)
        try:
            commit = revert_merge(coordinator, posted.submission_id, posted.reason)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {"commit": commit}

    def releases_or_fail() -> ReleaseApi:
        api = release_api(coordinator)
        if api is None:
            raise HTTPException(503, "SUITE_RELEASE_API is not set")
        return api

    def release_call(run: Callable[[ReleaseApi], dict[str, Any]]) -> dict[str, Any]:
        try:
            return run(releases_or_fail())
        except ReleaseApiError as error:
            raise HTTPException(
                error.status if 400 <= error.status < 500 else 502, str(error)
            ) from error

    @app.post("/v1/admin/releases/promote")
    def promote(posted: PromoteRequest, request: Request) -> dict[str, Any]:
        admin(request)
        outcome = release_call(lambda api: api.promote())
        release = outcome["release"]
        record_release_action(
            coordinator,
            {"action": "promote", "target": "production", "reason": posted.reason,
             "release": release["id"] if release else None, "promoted": outcome["promoted"]},
        )  # fmt: skip
        return outcome

    @app.post("/v1/admin/releases/rollback")
    def rollback(posted: RollbackRequest, request: Request) -> dict[str, Any]:
        admin(request)
        outcome = release_call(lambda api: api.rollback(posted.environment, posted.release))
        record_release_action(
            coordinator,
            {"action": "rollback", "target": posted.environment, "reason": posted.reason,
             "release": outcome["release"]["id"]},
        )  # fmt: skip
        return outcome

    @app.post("/v1/admin/releases/schedule")
    def schedule(posted: ScheduleRequest, request: Request) -> dict[str, Any]:
        admin(request)
        outcome = release_call(lambda api: api.set_schedule(posted.enabled, posted.hours_utc))
        record_release_action(
            coordinator,
            {"action": "schedule", "target": "production", "reason": posted.reason,
             "schedule": outcome["schedule"]},
        )  # fmt: skip
        return outcome

    @app.post("/v1/admin/issues")
    def add_issue(posted: IssueRequest, request: Request) -> dict[str, str]:
        admin(request)
        if posted.severity not in ("critical", "high", "medium", "low"):
            raise HTTPException(400, "Unknown severity")
        with coordinator.sessions.begin() as session:
            session.merge(
                Issue(
                    id=posted.id,
                    project=posted.project,
                    feature=posted.feature,
                    severity=posted.severity,
                    status="triaged",
                )
            )
        return {"status": "ok"}

    return app
