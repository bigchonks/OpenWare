from pathlib import Path

import pytest

from openware_shared.context import parse_context
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.manifest import Manifest, parse_manifest
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

ROOT = find_root(Path(__file__))


def test_a_manifest_names_a_project_and_a_base_and_claims_nothing() -> None:
    data: dict[str, object] = {"project": "pdf-toolkit", "base_commit": "9f2c1e7"}
    assert parse_manifest(data, ROOT / "schemas") == Manifest("pdf-toolkit", "9f2c1e7")
    without_base: dict[str, object] = {"project": "pdf-toolkit"}
    for broken in (without_base, data | {"claims": []}):
        with pytest.raises(HarnessError) as error:
            parse_manifest(broken, ROOT / "schemas")
        assert error.value.code is ErrorCode.MINER_MANIFEST_INVALID


def test_scoring_reads_quality_from_complexity_alone() -> None:
    scoring = load_scoring(ROOT)
    assert scoring.quality.weights == {"complexity": 1}
    assert scoring.quality.complexity_limit > 0
    assert {"validation", "interface"} <= set(scoring.limits.step_seconds)
    assert 0 < scoring.claims.honest_within < scoring.claims.tolerance < 0.5


def test_a_context_holds_the_submission_and_its_comparisons() -> None:
    context = parse_context(
        {
            "submission": {
                "id": "s1",
                "coldkey": "c1",
                "committed_at": "2026-11-26T10:00:00+00:00",
            },
            "comparisons": [
                {
                    "id": "s0",
                    "coldkey": "c0",
                    "score": 0.6,
                    "revealed_at": "2026-11-26T09:00:00+00:00",
                    "fingerprints": [3, 1],
                }
            ],
        }
    )
    assert (context.submission_id, context.coldkey) == ("s1", "c1")
    assert [(c.id, c.fingerprints, c.carry_over) for c in context.comparisons] == [
        ("s0", frozenset({1, 3}), False)
    ]
    assert not hasattr(context, "met_criteria")
