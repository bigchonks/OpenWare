"""Finds miners who keep claiming more than their submissions score (docs/scoring.md#anti-cheat).

One wrong claim proves nothing: a machine can have a slow moment. So every tested submission is
counted. A claim above the measured score adds points to its coldkey, more for a larger lie, and a
true claim takes some off. A large lie told a few times and a small one told every round both reach
the limit, and the coldkey is then blacklisted. All of it follows from the public ledger, so anyone
can work it out again.
"""

from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from openware_shared.ledger import Record
from openware_shared.scoring import ClaimSettings

SHOWN = 20
"""The most tested submissions of a coldkey that are listed with its points."""


@dataclass(frozen=True, slots=True)
class Tested:
    """One submission that was tested, and what it claimed."""

    round: int
    submission_id: str
    project: str
    hotkey: str
    claim: float
    measured: float
    points: float
    """What it added, or took off when below 0."""


@dataclass(slots=True)
class Tally:
    points: float = 0.0
    tested: list[Tested] = field(default_factory=list)
    """Oldest first, since the points were last at 0."""


def points_for(claim: float, measured: float, settings: ClaimSettings) -> float:
    """What a tested claim adds to its miner's points, or takes off when it was true. A claim below
    the measured score is a true one."""
    excess = (claim - measured) / claim if claim > 0 else 0.0
    if excess <= settings.honest_within:
        return -settings.forgiven
    return min(excess, settings.most_points)


def tallies(records: Iterable[Record], settings: ClaimSettings) -> dict[str, Tally]:
    """Each coldkey's points after every record. Lifting a ban starts its coldkey at 0 again."""
    found: dict[str, Tally] = {}
    for record in records:
        body = record.body
        if record.kind == "control" and body["action"] == "unban":
            found.pop(body["target"], None)
        if record.kind != "submission" or body.get("measured") is None or not body.get("coldkey"):
            continue
        claim, measured = float(body.get("claim") or 0.0), float(body["measured"])
        points = points_for(claim, measured, settings)
        tally = found.setdefault(body["coldkey"], Tally())
        tally.points = round(max(0.0, tally.points + points), 6)
        if tally.points == 0:
            tally.tested.clear()
            continue
        tally.tested.append(
            Tested(
                record.round, body["submission_id"], body["project"], body["hotkey"],
                claim, measured, round(points, 6),
            )
        )  # fmt: skip
        del tally.tested[:-SHOWN]
    return found


def is_cheating(tally: Tally, settings: ClaimSettings) -> bool:
    return tally.points >= settings.blacklist_points


def evidence(tally: Tally) -> list[dict[str, Any]]:
    """The claims behind a tally, for the ledger and the subnet site."""
    return [
        {
            "round": each.round,
            "submission_id": each.submission_id,
            "project": each.project,
            "hotkey": each.hotkey,
            "claim": round(each.claim, 4),
            "measured": round(each.measured, 4),
        }
        for each in tally.tested
        if each.points > 0
    ]
