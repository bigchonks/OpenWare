"""Owner dashboard data: merges ranked by risk and impact, round results and health."""

from collections import Counter
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from suite_coordinator.intake import bundle_of
from suite_coordinator.models import Audit, Evaluation, Report, Round, Submission
from suite_coordinator.service import Coordinator
from suite_harness.patch import parse_patch
from suite_shared.errors import HarnessError
from suite_shared.sealing import SealError

RISK_WEIGHTS = {
    "size": 0.2,
    "manifest": 0.15,
    "hot_files": 0.15,
    "agent_split": 0.1,
    "disagreement": 0.1,
    "security": 0.3,
}
SECURITY_SIGNAL = {"none": 0.0, "low": 0.25, "medium": 0.5, "high": 0.75, "critical": 1.0}


def _agent_split(reports: list[Report]) -> float:
    """Share of criteria where browser agent runs disagreed: unusual traces are worth a look."""
    split = total = 0
    for report in reports:
        for claim in report.report.get("claims", []):
            for criterion in claim.get("criteria", []):
                verdicts = {run.get("verdict") for run in criterion.get("runs", [])}
                total += 1
                split += len(verdicts) > 1
    return split / total if total else 0.0


def _disagreement(reports: list[Report]) -> float:
    values = [float(r.report.get("value", 0)) for r in reports]
    if len(values) < 2 or max(values) <= 0:
        return 0.0
    return (max(values) - min(values)) / max(values)


def _security(audit: Audit | None) -> float:
    return SECURITY_SIGNAL.get(audit.severity, 0.0) if audit and audit.status == "done" else 0.0


def audits(session: Session, limit: int = 50) -> list[dict[str, Any]]:
    """The newest audits, so the owner sees findings and audits that failed."""
    rows = session.scalars(select(Audit).order_by(Audit.created_at.desc()).limit(limit))
    return [
        {
            "submission_id": a.submission_id,
            "project": a.project,
            "commit": a.commit,
            "round": a.round,
            "status": a.status,
            "severity": a.severity,
            "findings": a.findings,
            "message": a.message,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


def merge_risks(
    coordinator: Coordinator, session: Session, limit: int = 50
) -> list[dict[str, Any]]:
    shares = {p.id: p.emission_share for p in coordinator.projects().values()}
    merged = session.scalars(
        select(Submission)
        .where(Submission.status.in_(["merged", "reverted"]))
        .order_by(Submission.round.desc())
        .limit(limit)
    ).all()
    touched: Counter[str] = Counter()
    files_of: dict[str, list[str]] = {}
    lines_of: dict[str, int] = {}
    for submission in merged:
        try:
            patch = parse_patch(bundle_of(coordinator.blobs, submission).patch)
        except (SealError, HarnessError):
            files_of[submission.id], lines_of[submission.id] = [], 0
            continue
        files_of[submission.id] = list(patch.touched_paths)
        lines_of[submission.id] = sum(len(added) for added in patch.added_by_file().values())
        touched.update(patch.touched_paths)
    rows = []
    for submission in merged:
        files = files_of[submission.id]
        evaluation = session.scalars(
            select(Evaluation)
            .where(Evaluation.submission_id == submission.id)
            .order_by(Evaluation.round.desc())
            .limit(1)
        ).first()
        reports = list(
            session.scalars(
                select(Report).where(
                    Report.submission_id == submission.id,
                    Report.round == (evaluation.round if evaluation else -1),
                )
            )
        )
        signals = {
            "size": min(1.0, lines_of[submission.id] / 1000),
            "manifest": 1.0 if any(f.endswith("/tool.yaml") for f in files) else 0.0,
            "hot_files": min(1.0, sum(touched[f] - 1 for f in files) / 10),
            "agent_split": _agent_split(reports),
            "disagreement": _disagreement(reports),
            "security": _security(session.get(Audit, submission.id)),
        }
        risk = sum(RISK_WEIGHTS[k] * v for k, v in signals.items())
        impact = submission.score * shares.get(submission.project, 0.0)
        rows.append(
            {
                "submission_id": submission.id,
                "round": submission.round,
                "project": submission.project,
                "hotkey": submission.hotkey,
                "commit": submission.merged_commit,
                "status": submission.status,
                "score": round(submission.score, 4),
                "risk": round(risk, 4),
                "impact": round(impact, 4),
                "signals": {k: round(v, 4) for k, v in signals.items()},
                "files": files,
            }
        )
    return sorted(rows, key=lambda r: (-r["risk"] * (0.5 + r["impact"]), -r["round"]))


def round_summaries(
    session: Session, limit: int = 20, status: str | None = None
) -> list[dict[str, Any]]:
    query = select(Round)
    if status:
        query = query.where(Round.status == status)
    rows = session.scalars(query.order_by(Round.number.desc()).limit(limit)).all()
    summaries = []
    for row in rows:
        statuses = Counter(
            s.status
            for s in session.scalars(select(Submission).where(Submission.round == row.number))
        )
        summaries.append(
            {
                "number": row.number,
                "status": row.status,
                "opens_at": row.opens_at.isoformat(),
                "closes_at": row.closes_at.isoformat(),
                "length_seconds": row.length_seconds,
                "late": row.late,
                "main_commit": row.main_commit,
                "main_commit_after": row.main_commit_after,
                "validators": len(row.validators),
                "submissions": dict(statuses),
            }
        )
    return summaries
