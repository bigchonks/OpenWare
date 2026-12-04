import json
from collections.abc import Sequence
from pathlib import Path

import pytest
import yaml

from openware_harness.local import validation
from openware_harness.local.run import StepResult
from openware_shared.projects import Project
from openware_shared.repo import find_root

ROOT = find_root(Path(__file__))
PROJECT = Project("demo", ("tools/demo/**",), 0, (), ())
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
        Path(env["OPENWARE_REPORT"]).write_text(json.dumps({"testResults": []}))
        return StepResult(0, "", False)

    monkeypatch.setattr(validation, "run_command", ran)
    out = tmp_path / "out"
    result = validation.run_validation(
        tree, PROJECT, ["tests/validation/demo/a.test.ts"], out, timeout=5
    )
    assert result.ran
    assert json.loads(Path(seen["OPENWARE_SETTINGS"]).read_text()) == {
        "demo.echo": [
            {
                "command": "effect.echo",
                "settings": {"delay": {"default": 1, "min": 0, "max": 5}},
                "presets": ["Cave"],
            }
        ]
    }


def key(title: str) -> tuple[str, str, str]:
    return ("tests/validation/demo/a.test.ts", title, validation.CODE)


def test_a_test_that_passes_on_the_base_must_still_pass() -> None:
    base = {key("stays"): "passed", key("flaky"): "passed", key("lost"): "passed",
            key("slow"): "passed", key("open"): "failed"}  # fmt: skip
    first = validation.CodeResult(
        {key("stays"): "passed", key("flaky"): "failed", key("lost"): "failed",
         key("slow"): "skipped", key("open"): "failed", key("new"): "passed"},
        {key("lost"): "expected 3 pages"},
    )  # fmt: skip
    asked: list[list[str]] = []

    def rerun(files: list[str]) -> validation.CodeResult:
        asked.append(files)
        return validation.CodeResult({key("flaky"): "passed", key("lost"): "failed"}, {})

    result, flaky, failing = validation.confirm_kept(base, first, rerun)
    assert asked == [["tests/validation/demo/a.test.ts"]], "only the files of failed tests"
    assert (flaky, failing) == (frozenset({key("flaky")}), [key("lost")])
    assert result.outcomes[key("flaky")] == "passed" and result.outcomes[key("lost")] == "failed"
    error = validation.kept_failure(failing, result)
    assert "a.test.ts > lost" in error.message and "expected 3 pages" in error.message
    rows = {row["title"]: row for row in validation.test_rows(base, result, flaky, {"lost"})}
    assert rows["flaky"]["flaky"] and rows["lost"]["spec_id"] == "lost"
    assert (rows["new"]["base"], rows["new"]["spec_id"]) == ("missing", None)

    def unasked(files: list[str]) -> validation.CodeResult:
        raise AssertionError("nothing failed, so nothing runs again")

    kept = {key("stays"): "passed", key("slow"): "passed"}
    assert validation.confirm_kept(kept, first, unasked) == (first, frozenset(), [])
