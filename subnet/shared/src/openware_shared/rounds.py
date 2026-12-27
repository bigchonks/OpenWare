"""Round settings, drand round arithmetic and the upload price."""

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from openware_shared.schemas import load_validated

DRAND_GENESIS = 1_692_803_367
"""Drand quicknet, the beacon the chain uses for timelocks: round 1 at this Unix time."""
DRAND_PERIOD = 3


@dataclass(frozen=True, slots=True)
class UploadSettings:
    base_price_alpha: float
    increase: float
    half_life_minutes: float
    max_blob_kb: int


@dataclass(frozen=True, slots=True)
class RoundSettings:
    length_seconds: int
    max_length_seconds: int
    reveal_grace_seconds: int
    report_seconds: int
    merge_seconds: int
    carry_over_rounds: int
    uploads: UploadSettings


def parse_rounds(data: Any) -> RoundSettings:
    clock = data["round"]
    return RoundSettings(
        length_seconds=clock["length_seconds"],
        max_length_seconds=clock["max_length_seconds"],
        reveal_grace_seconds=clock["reveal_grace_seconds"],
        report_seconds=clock["report_seconds"],
        merge_seconds=clock.get("merge_seconds", 3600),
        carry_over_rounds=data["carry_over"]["rounds"],
        uploads=UploadSettings(**data["uploads"]),
    )


def load_rounds(root: Path, override: Path | None = None) -> RoundSettings:
    path = override or root / "product/rounds.yaml"
    return parse_rounds(load_validated(path, root / "schemas", "rounds.schema.json"))


def drand_time(drand_round: int) -> datetime:
    return datetime.fromtimestamp(DRAND_GENESIS + (drand_round - 1) * DRAND_PERIOD, UTC)


def drand_round_after(moment: datetime) -> int:
    """The first drand round published at or after `moment`."""
    elapsed = moment.timestamp() - DRAND_GENESIS
    return max(1, math.ceil(elapsed / DRAND_PERIOD) + 1)


@dataclass(frozen=True, slots=True)
class Schedule:
    number: int
    opens_at: datetime
    closes_at: datetime
    close_drand_round: int

    @property
    def length_seconds(self) -> int:
        return round((self.closes_at - self.opens_at).total_seconds())


def schedule(number: int, opens_at: datetime, length_seconds: int) -> Schedule:
    """A round closes exactly when a drand round is published, so commitments seal to it."""
    close_round = drand_round_after(opens_at + timedelta(seconds=length_seconds))
    return Schedule(number, opens_at, drand_time(close_round), close_round)


def next_length(current: int, settings: RoundSettings, evaluation_late: bool) -> int:
    """R doubles while the previous round's evaluation is still running, and resets once it is not."""
    if not evaluation_late:
        return settings.length_seconds
    return min(settings.max_length_seconds, current * 2)


def upload_price(
    last_price: float, last_upload: datetime | None, now: datetime, settings: UploadSettings
) -> float:
    """The current price: the last price, halved for every half-life since, never below the base."""
    if last_upload is None:
        return settings.base_price_alpha
    minutes = max(0.0, (now - last_upload).total_seconds() / 60)
    decayed = float(last_price * 0.5 ** (minutes / settings.half_life_minutes))
    return max(settings.base_price_alpha, decayed)


def price_after_upload(price_paid: float, settings: UploadSettings) -> float:
    return price_paid * (1 + settings.increase)
