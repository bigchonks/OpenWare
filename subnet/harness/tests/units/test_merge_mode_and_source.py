from pathlib import Path

import pytest

from openware_harness.config import HarnessConfig
from openware_harness.sandbox.source import harness_source


@pytest.mark.parametrize(
    ("options", "mode"),
    [
        ({}, "full"),
        ({"screen_only": True}, "screen"),
        ({"merge_check": True}, "merge"),
        ({"evidence_script": Path("e.json")}, "scripted"),
        ({"evidence_script": Path("e.json"), "merge_check": True}, "scripted"),
        ({"evidence_script": Path("e.json"), "screen_only": True}, "screen"),
    ],
)
def test_reports_name_the_mode_that_produced_them(options: dict[str, object], mode: str) -> None:
    config = HarnessConfig(repo=Path("r"), work=Path("w"), cache=Path("c"), **options)  # type: ignore[arg-type]
    assert config.mode == mode


def test_harness_source_is_staged_once_under_the_cache(tmp_path: Path) -> None:
    first = harness_source(tmp_path)
    assert first.parent == tmp_path / "harness-source"
    assert (first / "harness/src/openware_harness/bench/fuel.py").is_file()
    assert (first / "shared/src/openware_shared/errors.py").is_file()
    assert not list(first.rglob("__pycache__"))
    assert harness_source(tmp_path) == first
    assert [p.name for p in first.parent.iterdir()] == [first.name]
