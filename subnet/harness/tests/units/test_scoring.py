from pathlib import Path

import pytest

from openware_harness.quality import quality_factor
from openware_harness.scoring import (
    maintenance_value,
    perf_value,
    submission_score,
    submission_value,
)
from openware_shared.repo import find_root
from openware_shared.scoring import QualitySettings, load_scoring

SCORING = load_scoring(find_root(Path(__file__)))


def test_a_speedup_is_worth_its_doublings_times_the_usage_weight() -> None:
    assert perf_value(2.0, 0.5, SCORING) == pytest.approx(SCORING.value.perf_rate * 0.5)
    assert perf_value(1.0, 1, SCORING) == 0
    assert perf_value(0.5, 1, SCORING) == 0


def test_maintenance_counts_lines_and_baseline_entries_up_to_the_cap() -> None:
    rates = SCORING.value
    expected = 60 * rates.maintenance_per_line + 2 * rates.maintenance_per_baseline_fix
    assert maintenance_value(60, 2, SCORING) == pytest.approx(expected)
    assert maintenance_value(-5, -1, SCORING) == 0
    assert maintenance_value(0, 30, SCORING) == rates.maintenance_cap


def test_value_and_score_mapping() -> None:
    half = SCORING.score.half_value
    assert submission_value(40, 0.75, 0.5) == pytest.approx(15)
    assert submission_score(half, SCORING) == pytest.approx(0.5)
    assert submission_score(9 * half, SCORING) == pytest.approx(0.9)
    assert submission_score(0, SCORING) == 0


def test_quality_runs_from_the_minimum_to_one() -> None:
    settings = QualitySettings(min=0.5, weights={"complexity": 3, "other": 1})
    assert quality_factor({"complexity": 0.0, "other": 0.0}, settings) == 0.5
    assert quality_factor({"complexity": 1.0, "other": 0.0}, settings) == pytest.approx(0.875)
    assert quality_factor({"complexity": 1.0, "other": 1.0}, settings) == 1.0
    assert quality_factor({}, QualitySettings(min=0.5, weights={})) == 1.0
