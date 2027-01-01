"""Which tests the speed comparison runs again, with a container that answers from memory."""

import json
from pathlib import Path
from typing import Any

import pytest

from openware_harness.gates import validation
from openware_harness.sandbox.docker import StepResult
from openware_harness.sandbox.trees import Tree
from openware_harness.speed import left_to_confirm, still_suspected, telling_tests
from openware_shared.projects import load_projects
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import Spec

ROOT = find_root()
SCORING = load_scoring(ROOT)
SETTINGS = SCORING.perf.commands
KEYS = {name: ("t.test.ts", name, "code") for name in ("noise", "faster")}


def test_noise_ends_after_a_first_look_and_only_the_rest_is_measured(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[list[str]] = []

    class Box:
        """Runs of two commands: one always takes the same, one is twice as fast in `cand`."""

        started = True
        report = ""

        def __init__(self, *_: Any, **__: Any) -> None: ...
        def __enter__(self) -> "Box":
            return self

        def __exit__(self, *_: object) -> None: ...

        def run(self, script: str, timeout: float) -> StepResult:
            names = [name for name in KEYS if f"{name})$" in script or f"{name}|" in script]
            if names:
                ran.append(names)
                took = {"noise": 300, "faster": 200 if "/w/cand" in script else 400}
                rows = [
                    {
                        "title": name,
                        "status": "passed",
                        "meta": {"speed": {name: [1, took[name], took[name]]}},
                    }
                    for name in names
                ]
                results = [{"name": "/w/x/t.test.ts", "assertionResults": rows}]
                self.report = json.dumps({"testResults": results})
            return StepResult(0, "")

        def read_file(self, _: str) -> bytes:
            return self.report.encode()

    monkeypatch.setattr(validation, "Container", Box)
    monkeypatch.setattr(validation, "test_key", lambda _root, _file, title: KEYS[title])
    trees = tuple(Tree(name, tmp_path / name, tmp_path, 64) for name in ("base", "cand"))
    speeds = {key: {name: (1, 300.0, 300.0)} for name, key in KEYS.items()}
    commands = list(KEYS)

    def narrow(base: validation.Runs, candidate: validation.Runs) -> list[Any]:
        nonlocal commands
        commands = left_to_confirm(base, candidate, commands, SETTINGS)
        return telling_tests(speeds, speeds, commands)

    runs = validation.measure_again(
        trees,  # type: ignore[arg-type]
        "image",
        SCORING,
        load_projects(ROOT)["press"],
        Spec("press", (), ()),
        sorted(KEYS.values()),
        lambda base, candidate: still_suspected(base, candidate, commands, SETTINGS),
        "",
        narrow,
    )
    assert ran[:4] == [["noise", "faster"]] * 4 and set(map(tuple, ran[4:])) == {("faster",)}
    assert commands == ["faster"] and len(runs[0]) == len(runs[1]) == SETTINGS.runs
    assert runs[1] == [{"faster": 200.0}] * SETTINGS.runs


def test_a_command_that_was_not_faster_after_all_is_not_measured_for_the_next_submission(
    tmp_path: Path,
) -> None:
    key = KEYS["noise"]
    slow, usual = {"bold": (1, 400.0, 400.0)}, {"bold": (1, 25.0, 25.0), "save": (1, 5.0, 5.0)}
    main = validation.CodeResult({key: "passed"}, {}, speeds={key: slow | {"save": (1, 9.0, 9.0)}})

    def kept() -> Any:
        return validation.base_outcomes(tmp_path, "press", "image", ["t.test.ts"], 5, lambda: main)

    kept()
    validation.note_unchanged(tmp_path, "press", "another image", ["bold"], {key: usual})
    assert kept().speeds == main.speeds
    validation.note_unchanged(tmp_path, "press", "image", ["bold"], {key: usual})
    assert kept().speeds == {key: {"bold": (1, 25.0, 25.0), "save": (1, 9.0, 9.0)}}
    assert kept().outcomes == main.outcomes
