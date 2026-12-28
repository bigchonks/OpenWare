from datetime import UTC, datetime, timedelta
from pathlib import Path

from openware_shared.repo import find_root
from openware_shared.rounds import (
    DRAND_PERIOD,
    UploadSettings,
    drand_round_after,
    drand_time,
    load_rounds,
    next_length,
    parse_rounds,
    schedule,
)

ROOT = find_root(Path(__file__))
SETTINGS = load_rounds(ROOT)
UPLOADS = UploadSettings(max_blob_kb=1, projects_per_miner=1, miners_per_project=30)


def test_drand_round_after_is_the_next_published_round() -> None:
    r = 30_000_000
    assert drand_round_after(drand_time(r)) == r
    assert drand_round_after(drand_time(r) + timedelta(seconds=1)) == r + 1
    assert (drand_time(r + 1) - drand_time(r)).total_seconds() == DRAND_PERIOD


def test_rounds_close_on_a_drand_round() -> None:
    opens = datetime(2026, 11, 4, 12, 0, 1, tzinfo=UTC)
    plan = schedule(5, opens, 3600)
    assert plan.closes_at == drand_time(plan.close_drand_round)
    assert 3600 <= (plan.closes_at - opens).total_seconds() < 3600 + DRAND_PERIOD


def test_length_doubles_while_late_and_resets() -> None:
    assert next_length(3600, SETTINGS, evaluation_late=True) == 7200
    assert next_length(SETTINGS.max_length_seconds, SETTINGS, True) == SETTINGS.max_length_seconds
    assert next_length(14_400, SETTINGS, evaluation_late=False) == SETTINGS.length_seconds


def test_settings_from_before_the_limits_still_load() -> None:
    clock = {
        "length_seconds": 60, "max_length_seconds": 60, "reveal_grace_seconds": 1, "report_seconds": 1,
    }  # fmt: skip
    old = {"base_price_alpha": 0.1, "increase": 0.15, "half_life_minutes": 30, "max_blob_kb": 1}
    parsed = parse_rounds({"round": clock, "carry_over": {"rounds": 6}, "uploads": old})
    assert parsed.uploads == UPLOADS
