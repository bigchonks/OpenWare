"""The coordinator's HTTP API. Reads are public; uploads and reports are hotkey-signed (btauth/1)."""

import hmac
from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from suite_chain.auth import AuthError, RequestVerifier
from suite_chain.keys import verify
from suite_coordinator.context import controls, fixed_bugs, met_criteria
from suite_coordinator.controls import revert_merge, set_control
from suite_coordinator.dashboard import audits, merge_risks, round_summaries
from suite_coordinator.ledger_store import latest, records
from suite_coordinator.models import Evaluation, ImageRelease, Report, Round, Submission
from suite_coordinator.service import Coordinator
from suite_coordinator.uploads import (
    UploadRefusedError,
    accept_upload,
    credit_rao,
    current_price_rao,
)
from suite_shared.images import ImageRelease as SignedImage
from suite_shared.images import check_release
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
            fixed = set(fixed_bugs(session))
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
                        "priority": f.priority,
                        "depends_on": list(f.depends_on),
                        "summary": f.summary,
                        "criteria": [{"id": c.id, "met": c.id in met} for c in f.criteria],
                    }
                    for f in loaded.by_priority()
                ],
                "bugs": [
                    {
                        "id": b.id,
                        "feature": b.feature,
                        "severity": b.severity,
                        "summary": b.summary,
                        "given": b.given,
                        "when": b.when,
                        "then": b.then,
                        "fixed": b.id in fixed,
                    }
                    for b in loaded.bugs
                ],
            }
        return {"main_commit": coordinator.main(), "projects": projects}

    @app.get("/v1/ledger/head")
    def ledger_head() -> dict[str, Any]:
        """The newest record's sequence number and hash; seq is -1 while the ledger is empty."""
        with coordinator.sessions() as session:
            newest = latest(session)
            return {"seq": newest.seq, "hash": newest.hash} if newest else {"seq": -1, "hash": None}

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
                "banned_coldkeys": sorted(controls(session, "coldkey_banned")),
            }

    @app.get("/v1/dashboard")
    def dashboard(request: Request) -> dict[str, Any]:
        admin(request)
        with coordinator.sessions() as session:
            merges = merge_risks(coordinator, session)
            summaries = round_summaries(session, 20)
            audit_rows = audits(session)
        return {"merges": merges, "rounds": summaries, "audits": audit_rows}

    @app.post("/v1/admin/controls/{action}")
    def control(action: str, posted: ControlRequest, request: Request) -> dict[str, str]:
        admin(request)
        if action not in ("pause", "ban"):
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
