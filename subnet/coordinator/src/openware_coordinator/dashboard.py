"""Owner dashboard data: merges ranked by risk and impact, round results and health."""

from collections import Counter, defaultdict
from typing import Any

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from openware_coordinator.intake import bundle_of
from openware_coordinator.models import Audit, Evaluation, Report, Round, Submission
from openware_coordinator.service import Coordinator
from openware_harness.patch import parse_patch
from openware_shared.consensus import finite_number
from openware_shared.errors import HarnessError
from openware_shared.sealing import SealError

RISK_WEIGHTS = {
    "size": 0.2,
    "manifest": 0.15,
    "hot_files": 0.15,
    "flaky": 0.1,
    "disagreement": 0.1,
    "security": 0.3,
}
SECURITY_SIGNAL = {"none": 0.0, "low": 0.25, "medium": 0.5, "high": 0.75, "critical": 1.0}


def _objects(value: Any) -> list[dict[str, Any]]:
    """The objects of a list read from a report. A report without a result is stored as its
    validator sent it, so anything else in its place is passed over."""
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def _flaky(reports: list[Report]) -> float:
    """Share of validation tests that passed only when run a second time: a change that makes the
    owner's tests unsteady is worth a look."""
    flaky = total = 0
    for report in reports:
        for row in _objects(report.report.get("tests")):
            total += 1
            flaky += bool(row.get("flaky"))
    return flaky / total if total else 0.0


def _disagreement(reports: list[Report]) -> float:
    values = [finite_number(r.report.get("value", 0)) or 0.0 for r in reports]
    if len(values) < 2 or max(values) <= 0:
        return 0.0
    return (max(values) - min(values)) / max(values)


def _security(audit: Audit | None) -> float:
    return SECURITY_SIGNAL.get(audit.severity, 0.0) if audit and audit.status == "done" else 0.0


def audits(session: Session, limit: int = 50) -> list[dict[str, Any]]:
    """The newest security reviews of round winners, with whether each winner merged: one with a
    high or critical finding did not."""
    rows = list(session.scalars(select(Audit).order_by(Audit.created_at.desc()).limit(limit)))
    merged = set(
        session.scalars(
            select(Submission.id).where(
                Submission.id.in_([a.submission_id for a in rows]),
                Submission.merged_commit.is_not(None),
            )
        )
    )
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
            "merged": a.submission_id in merged,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


def _touched(coordinator: Coordinator, submission: Submission) -> tuple[list[str], int] | None:
    """The files a merged submission touches and the lines it adds, or None while its bundle
    cannot be read. A bundle that was read is not fetched from the blob store again."""
    known = coordinator.merged_files.get(submission.id)
    if known is None:
        try:
            patch = parse_patch(bundle_of(coordinator.blobs, submission).patch)
        except (SealError, HarnessError):
            return None
        added = sum(len(lines) for lines in patch.added_by_file().values())
        known = coordinator.merged_files[submission.id] = (list(patch.touched_paths), added)
    return known


def _newest_reports(session: Session, submission_ids: list[str]) -> dict[str, list[Report]]:
    """Each submission's reports from the newest round it was evaluated in."""
    newest = session.execute(
        select(Evaluation.submission_id, func.max(Evaluation.round))
        .where(Evaluation.submission_id.in_(submission_ids))
        .group_by(Evaluation.submission_id)
    ).all()
    reports: dict[str, list[Report]] = defaultdict(list)
    if newest:
        evaluated = [
            and_(Report.submission_id == submission_id, Report.round == number)
            for submission_id, number in newest
        ]
        for report in session.scalars(select(Report).where(or_(*evaluated))):
            reports[report.submission_id].append(report)
    return reports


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
    ids = [submission.id for submission in merged]
    for stale in set(coordinator.merged_files) - set(ids):
        coordinator.merged_files.pop(stale, None)
    touched: Counter[str] = Counter()
    files_of: dict[str, list[str]] = {}
    lines_of: dict[str, int] = {}
    for submission in merged:
        files, lines = _touched(coordinator, submission) or ([], 0)
        files_of[submission.id], lines_of[submission.id] = files, lines
        touched.update(files)
    reports_of = _newest_reports(session, ids)
    audit_of = {
        audit.submission_id: audit
        for audit in session.scalars(select(Audit).where(Audit.submission_id.in_(ids)))
    }
    rows = []
    for submission in merged:
        files = files_of[submission.id]
        reports = reports_of[submission.id]
        signals = {
            "size": min(1.0, lines_of[submission.id] / 1000),
            "manifest": 1.0 if any(f.endswith("/tool.yaml") for f in files) else 0.0,
            "hot_files": min(1.0, sum(touched[f] - 1 for f in files) / 10),
            "flaky": _flaky(reports),
            "disagreement": _disagreement(reports),
            "security": _security(audit_of.get(submission.id)),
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
    submissions: dict[int, dict[str, int]] = defaultdict(dict)
    counted = (
        select(Submission.round, Submission.status, func.count())
        .where(Submission.round.in_([row.number for row in rows]))
        .group_by(Submission.round, Submission.status)
    )
    for number, submission_status, count in session.execute(counted):
        submissions[number][submission_status] = count
    return [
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
            "submissions": submissions.get(row.number, {}),
        }
        for row in rows
    ]
