"""Combines validator score reports into one stake-weighted result per submission."""

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from suite_shared.incentives import stake_weighted_median


@dataclass(frozen=True, slots=True)
class SignedReport:
    validator: str
    stake: float
    report: dict[str, Any]
    sha256: str


@dataclass(frozen=True, slots=True)
class Consensus:
    """`status` is scored, failed, or error when no validator produced a usable report."""

    status: str
    value: float = 0.0
    submission_score: float = 0.0
    similarity: float = 0.0
    code: str | None = None
    criteria: list[str] = field(default_factory=list)
    issues: list[int] = field(default_factory=list)
    fingerprints: list[int] = field(default_factory=list)
    report_hashes: list[dict[str, Any]] = field(default_factory=list)

    def to_json(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "value": round(self.value, 4),
            "submission_score": round(self.submission_score, 4),
            "similarity": round(self.similarity, 4),
            "code": self.code,
            "criteria": self.criteria,
            "issues": self.issues,
            "report_hashes": self.report_hashes,
        }


def _majority(stakes: dict[Any, float], total: float) -> list[Any]:
    return sorted(k for k, s in stakes.items() if s * 2 > total)


def _verified(report: dict[str, Any]) -> tuple[set[str], set[int]]:
    criteria, issues = set(), set()
    for claim in report.get("claims", []):
        if claim.get("type") == "feature":
            criteria |= {c["id"] for c in claim.get("criteria", []) if c.get("verified")}
        elif claim.get("type") == "bug" and claim.get("status") == "verified":
            issues.add(int(claim["details"]["issue"]))
    return criteria, issues


def combine(reports: list[SignedReport]) -> Consensus:
    hashes = [{"validator": r.validator, "sha256": r.sha256, "stake": r.stake} for r in reports]
    usable = [r for r in reports if r.report.get("status") in ("scored", "failed")]
    if not usable:
        return Consensus("error", report_hashes=hashes)
    staked = any(r.stake > 0 for r in usable)
    pairs = [(r.stake if staked else 1.0, r) for r in usable]
    total = sum(w for w, _ in pairs)
    scored_stake = sum(w for w, r in pairs if r.report["status"] == "scored")
    status = "scored" if scored_stake * 2 >= total else "failed"
    value = stake_weighted_median((float(r.report.get("value", 0)), w) for w, r in pairs)
    score = stake_weighted_median((float(r.report.get("submission_score", 0)), w) for w, r in pairs)
    similarity = stake_weighted_median(
        (float((r.report.get("similarity") or {}).get("score", 0)), w) for w, r in pairs
    )
    codes: dict[str, float] = defaultdict(float)
    criteria: dict[str, float] = defaultdict(float)
    issues: dict[int, float] = defaultdict(float)
    prints: dict[tuple[int, ...], float] = defaultdict(float)
    for w, r in pairs:
        if r.report["status"] == "failed" and r.report.get("error"):
            codes[r.report["error"]["code"]] += w
        found_criteria, found_issues = _verified(r.report)
        for c in found_criteria:
            criteria[c] += w
        for i in found_issues:
            issues[i] += w
        prints[tuple(r.report.get("fingerprints", []))] += w
    if status == "failed":
        return Consensus(
            "failed",
            similarity=similarity,
            code=max(codes, key=lambda c: (codes[c], c)) if codes else None,
            report_hashes=hashes,
        )
    best_prints = max(prints, key=lambda p: (prints[p], len(p)))
    return Consensus(
        "scored",
        value=value,
        submission_score=score,
        similarity=similarity,
        criteria=_majority(criteria, total),
        issues=_majority(issues, total),
        fingerprints=list(best_prints),
        report_hashes=hashes,
    )
