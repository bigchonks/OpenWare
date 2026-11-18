import json
from collections.abc import Sequence
from pathlib import Path

import pytest
import yaml

from suite_harness.local import validation
from suite_harness.local.run import StepResult
from suite_shared.projects import Project
from suite_shared.repo import find_root

ROOT = find_root(Path(__file__))
PROJECT = Project("demo", ("tools/demo/**",), 0, (), (), 100)
SPEC = {
    "project": "demo",
    "features": [
        {
            "id": "demo.echo",
            "priority": 1,
            "directory": "echo",
            "summary": "Echo",
            "commands": [
                {
                    "id": "effect.echo",
                    "summary": "Echo",
                    "presets": ["Cave"],
                    "args": {"delay": {"about": "Delay", "default": 1, "min": 0, "max": 5}},
                }
            ],
            "criteria": [{"id": "demo.echo.settings", "given": "g", "when": "w", "then": "t"}],
        }
    ],
}


def test_a_validation_run_is_given_the_specs_settings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    tree = tmp_path / "tree"
    (tree / "product/spec").mkdir(parents=True)
    (tree / "schemas").symlink_to(ROOT / "schemas")
    (tree / "product/spec/demo.yaml").write_text(yaml.safe_dump(SPEC))
    seen: dict[str, str] = {}

    def ran(argv: Sequence[str], cwd: Path, env: dict[str, str], *rest: object) -> StepResult:
        seen.update(env)
        Path(env["SUITE_REPORT"]).write_text(json.dumps({"testResults": []}))
        return StepResult(0, "", False)

    monkeypatch.setattr(validation, "run_command", ran)
    out = tmp_path / "out"
    result = validation.run_validation(
        tree, PROJECT, ["tests/validation/demo/a.test.ts"], out, timeout=5
    )
    assert result.ran
    assert json.loads(Path(seen["SUITE_SETTINGS"]).read_text()) == {
        "demo.echo": [
            {
                "command": "effect.echo",
                "settings": {"delay": {"default": 1, "min": 0, "max": 5}},
                "presets": ["Cave"],
            }
        ]
    }
