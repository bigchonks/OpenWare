"""Combines validator score reports into one stake-weighted result per submission."""

import math
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from openware_shared.claims import UNTESTED
from openware_shared.incentives import stake_weighted_median


@dataclass(frozen=True, slots=True)
class SignedReport:
    validator: str
    stake: float
    report: dict[str, Any]
    sha256: str


@dataclass(frozen=True, slots=True)
class Consensus:
    """`status` is scored, failed, untested when it could no longer win its round, or error when no
    validator produced a usable report."""

    status: str
    value: float = 0.0
    submission_score: float = 0.0
    similarity: float = 0.0
    code: str | None = None
    criteria: list[str] = field(default_factory=list)
    bugs: list[str] = field(default_factory=list)
    fingerprints: list[int] = field(default_factory=list)
    report_hashes: list[dict[str, Any]] = field(default_factory=list)
    measured: float | None = None
    """The score to hold the claim to, or None when the claim was not held to one: the submission
    failed before it had a score, or main has changed since it was written."""

    def to_json(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "value": round(self.value, 4),
            "submission_score": round(self.submission_score, 4),
            "similarity": round(self.similarity, 4),
            "code": self.code,
            "criteria": self.criteria,
            "bugs": self.bugs,
            "report_hashes": self.report_hashes,
            "measured": None if self.measured is None else round(self.measured, 4),
        }


def _majority(stakes: dict[Any, float], total: float) -> list[Any]:
    return sorted(k for k, s in stakes.items() if s * 2 > total)


@dataclass(frozen=True, slots=True)
class _Reading:
    """What consensus takes from one report."""

    scored: bool
    value: float
    submission_score: float
    similarity: float
    code: str | None
    criteria: frozenset[str]
    bugs: frozenset[str]
    fingerprints: tuple[int, ...]
    measured: float | None


def finite_number(value: Any) -> float | None:
    """A finite number as a float. JSON carries booleans, NaN, infinities and integers too large
    for a float, and none of them is a score."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    try:
        number = float(value)
    except OverflowError:
        return None
    return number if math.isfinite(number) else None


def _verified(report: dict[str, Any]) -> tuple[frozenset[str], frozenset[str]] | None:
    """The criteria the report's validation tests newly met and the bugs they newly fixed, or
    None when either list is malformed."""
    criteria, bugs = report.get("criteria", []), report.get("bugs", [])
    if not isinstance(criteria, list) or not all(isinstance(c, str) for c in criteria):
        return None
    if not isinstance(bugs, list) or not all(
        isinstance(bug, dict) and isinstance(bug.get("id"), str) for bug in bugs
    ):
        return None
    return frozenset(criteria), frozenset(bug["id"] for bug in bugs)


def _measured(report: dict[str, Any]) -> float | None:
    """The score the report holds the claim to, None when it holds it to none."""
    claim = report.get("claim")
    if not isinstance(claim, dict) or claim.get("judged") is not True:
        return None
    return finite_number(claim.get("measured"))


def _reading(report: Any) -> _Reading | None:
    """The report as consensus reads it, or None when it has no result or is malformed.

    Reports are signed by validators, not written by the coordinator, so every field is checked
    here: one malformed report must not stop a round for everyone.
    """
    if not isinstance(report, dict) or report.get("status") not in ("scored", "failed"):
        return None
    scored = report["status"] == "scored"
    compared = report.get("similarity") or {}
    if not isinstance(compared, dict):
        return None
    value = finite_number(report.get("value", 0))
    submission_score = finite_number(report.get("submission_score", 0))
    similarity = finite_number(compared.get("score", 0))
    if value is None or submission_score is None or similarity is None:
        return None
    code = None
    error = report.get("error")
    if not scored and error:
        code = error.get("code") if isinstance(error, dict) else None
        if not isinstance(code, str):
            return None
    verified = _verified(report)
    prints = report.get("fingerprints", [])
    if (
        verified is None
        or not isinstance(prints, list)
        or not all(isinstance(p, int) and not isinstance(p, bool) for p in prints)
    ):
        return None
    return _Reading(
        scored, value, submission_score, similarity, code, *verified, tuple(prints),
        _measured(report),
    )  # fmt: skip


def _is_untested(report: Any) -> bool:
    return isinstance(report, dict) and report.get("status") == UNTESTED


def _weight(stakes: list[float], reports: list[SignedReport]) -> float:
    """The stake behind some of the reports, each counting the same when none has any."""
    return sum(stakes) if any(r.stake > 0 for r in reports) else float(len(stakes))


def usable(report: Any) -> bool:
    """Whether `combine` counts the report: it is scored or failed and every field consensus
    reads has the right type."""
    return _reading(report) is not None


def combine(reports: list[SignedReport]) -> Consensus:
    """The stake-weighted result of the usable reports. Every report is listed in
    `report_hashes`, counted or not, so the coordinator and each validator, who all run this on
    the same published reports, leave out the same ones."""
    hashes = [{"validator": r.validator, "sha256": r.sha256, "stake": r.stake} for r in reports]
    read = [(r.stake, reading) for r in reports if (reading := _reading(r.report)) is not None]
    skipped = [r.stake for r in reports if _is_untested(r.report)]
    if skipped and _weight(skipped, reports) > _weight([stake for stake, _ in read], reports):
        return Consensus(UNTESTED, report_hashes=hashes)
    if not read:
        return Consensus("error", report_hashes=hashes)
    staked = any(stake > 0 for stake, _ in read)
    pairs = [(stake if staked else 1.0, reading) for stake, reading in read]
    total = sum(w for w, _ in pairs)
    scored_stake = sum(w for w, r in pairs if r.scored)
    status = "scored" if scored_stake * 2 >= total else "failed"
    value = stake_weighted_median((r.value, w) for w, r in pairs)
    score = stake_weighted_median((r.submission_score, w) for w, r in pairs)
    similarity = stake_weighted_median((r.similarity, w) for w, r in pairs)
    held = [(r.measured, w) for w, r in pairs if r.measured is not None]
    measured = stake_weighted_median(held) if sum(w for _, w in held) * 2 > total else None
    codes: dict[str, float] = defaultdict(float)
    criteria: dict[str, float] = defaultdict(float)
    bugs: dict[str, float] = defaultdict(float)
    prints: dict[tuple[int, ...], float] = defaultdict(float)
    for w, r in pairs:
        if r.code is not None:
            codes[r.code] += w
        for c in r.criteria:
            criteria[c] += w
        for b in r.bugs:
            bugs[b] += w
        prints[r.fingerprints] += w
    if status == "failed":
        return Consensus(
            "failed",
            similarity=similarity,
            code=max(codes, key=lambda c: (codes[c], c)) if codes else None,
            report_hashes=hashes,
            measured=measured,
        )
    best_prints = max(prints, key=lambda p: (prints[p], len(p)))
    return Consensus(
        "scored",
        value=value,
        submission_score=score,
        similarity=similarity,
        criteria=_majority(criteria, total),
        bugs=_majority(bugs, total),
        fingerprints=list(best_prints),
        report_hashes=hashes,
        measured=measured,
    )
