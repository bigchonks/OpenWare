import json
from pathlib import Path

import pytest

from openware_harness.bench.inputs import choose_inputs
from openware_harness.gates.playwright_report import annotations
from openware_harness.gates.ratchet import check_ratchet
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import find_root
from openware_shared.scoring import RatchetSettings

FIXTURES = find_root(Path(__file__)) / "product/fixtures/pdf-toolkit"


def report(*specs: tuple[str, list[str]]) -> str:
    return json.dumps(
        {
            "suites": [
                {
                    "suites": [
                        {
                            "specs": [
                                {
                                    "file": f,
                                    "tests": [
                                        {
                                            "status": s,
                                            "projectName": "chromium",
                                            "results": [
                                                {
                                                    "annotations": [
                                                        {
                                                            "type": "openware-measure",
                                                            "description": '{"name": "m", "ms": 5}',
                                                        }
                                                    ]
                                                }
                                            ],
                                        }
                                        for s in statuses
                                    ],
                                }
                                for f, statuses in specs
                            ]
                        }
                    ]
                }
            ]
        }
    )


def test_annotations_are_read_per_project() -> None:
    text = report(("tools/t/tests/e2e/a/a.spec.ts", ["expected", "skipped"]))
    assert annotations(text, "openware-measure")[0] == ("chromium", {"name": "m", "ms": 5})


def test_ratchet() -> None:
    settings = RatchetSettings(gated=("import_cycles", "duplicated_lines"))
    check_ratchet(
        {"import_cycles": 1, "largest_file_lines": 10},
        {"import_cycles": 1, "largest_file_lines": 99},
        settings,
    )
    with pytest.raises(HarnessError) as error:
        check_ratchet({"import_cycles": 0}, {"import_cycles": 1}, settings)
    assert error.value.code is ErrorCode.MINER_RATCHET


def test_inputs_are_deterministic_and_rotate_with_the_seed() -> None:
    first = choose_inputs(FIXTURES, "commit-a", 3)
    assert first == choose_inputs(FIXTURES, "commit-a", 3) and len(first) == 3
    seeds = {tuple(choose_inputs(FIXTURES, f"commit-{i}", 2)) for i in range(10)}
    assert len(seeds) > 1
