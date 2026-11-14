from pathlib import Path

from suite_harness.local.winner import (
    INTERFACE_SPEC,
    InterfaceRun,
    absolute_failures,
    cached_run,
    interface_plan,
    verdict,
    winner_issues,
)
from suite_shared.projects import Project
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import parse_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
PROJECT = Project("demo", ("tools/demo/**",), 0, (), (), 100)
SPEC = parse_spec(
    {
        "project": "demo",
        "ui_check": {"open": ["a.pdf"], "setup": [{"command": "pages.select-all"}],
                     "focus": {"role": "listbox", "name": "Pages"}},
        "features": [
            {
                "id": "demo.pages", "priority": 1, "directory": "pages", "summary": "Pages",
                "commands": [
                    {"id": "pages.select-all", "summary": "Selects every page", "shortcut": ["Ctrl+A"]},
                    {"id": "pages.add", "summary": "Adds pages", "args": {"files": "PDFs to add"}},
                    {"id": "pages.watermark", "summary": "Stamps text", "args": {"text": "the text"}},
                ],
                "controls": [
                    {"role": "menuitem", "name": "Add PDFs", "menu": ["File"], "command": "pages.add"},
                    {"role": "menuitem", "name": "Watermark", "menu": ["Document"], "opens": "Watermark"},
                    {"role": "button", "name": "Apply", "dialog": "Watermark", "command": "pages.watermark"},
                    {"role": "option", "name": "<file> page <n>", "command": "pages.select-all"},
                    {"role": "button", "name": "Save PDF", "command": "save"},
                    {"role": "status", "name": "Document"},
                ],
                "criteria": [{"id": "demo.pages.add", "given": "g", "when": "w", "then": "t"}],
            }
        ],
    }
)  # fmt: skip


def test_the_plan_checks_each_control_that_runs_a_command_and_each_shortcut() -> None:
    plan = interface_plan(SPEC, PROJECT)
    assert plan["tool"] == "demo" and plan["open"] == ["a.pdf"]
    assert plan["setup"] == [{"command": "pages.select-all", "args": {}}]
    by_title = {check["title"]: check for check in plan["checks"]}
    assert set(by_title) == {
        'pages.add: menuitem "File > Add PDFs"',
        'pages.watermark: button "Apply"',
        'save: button "Save PDF"',
        "pages.select-all: Ctrl+A",
    }, "controls with a placeholder name or no command are left out"
    assert by_title['pages.add: menuitem "File > Add PDFs"']["chooser"] is True
    assert by_title['pages.watermark: button "Apply"']["opener"] == {
        "role": "menuitem",
        "name": "Watermark",
        "menu": ["Document"],
        "dialog": None,
    }
    assert by_title['pages.watermark: button "Apply"']["target"]["dialog"] == "Watermark"
    assert by_title["pages.select-all: Ctrl+A"] == {
        "title": "pages.select-all: Ctrl+A",
        "command": "pages.select-all",
        "kind": "shortcut",
        "keys": "Ctrl+A",
        "chooser": False,
        "requires": ["pages.select-all", "pages.add", "pages.watermark"],
        "built": False,
        "focus": {"role": "listbox", "name": "Pages"},
    }
    assert interface_plan(SPEC, PROJECT, frozenset({"demo.pages.add"}))["checks"][0]["built"]


def _key(title: str, browser: str = "chromium") -> tuple[str, str, str]:
    return (INTERFACE_SPEC, title, browser)


def test_only_what_is_new_on_the_winner_is_an_issue_and_the_worst_sets_the_penalty() -> None:
    base = InterfaceRun(
        {_key("undo"): "passed", _key("redo"): "failed", _key("cut"): "skipped"},
        {},
        [{"violations": [{"id": "label", "targets": ["#old"]}]}],
        [{"test": "undo", "findings": [{"kind": "request", "detail": "http://cdn.example/x.js"}]}],
    )
    candidate = InterfaceRun(
        {_key("undo"): "failed", _key("redo"): "failed", _key("cut"): "failed"},
        {_key("undo"): "Error: undo did not run\n  at line 4"},
        [{"violations": [{"id": "label", "targets": ["#old", "#new"]}]}],
        [{"test": "cut", "findings": [{"kind": "request", "detail": "http://cdn.example/x.js"},
                                      {"kind": "request", "detail": "http://evil.example/steal"}]}],
    )  # fmt: skip
    issues = winner_issues(base, candidate)
    assert [(i.severity, i.kind) for i in issues] == [
        ("high", "security"),
        ("medium", "does not work"),
        ("medium", "stopped working"),
        ("low", "accessibility"),
    ]
    assert issues[0].detail == "request: http://evil.example/steal"
    assert issues[2].detail == f"undo [chromium] in {INTERFACE_SPEC}: Error: undo did not run"
    assert issues[3].detail == "label at #new"
    result = verdict(issues, SCORING)
    assert (result.status, result.severity, result.penalty) == ("failed", "high", 1.0)
    assert verdict(issues[1:], SCORING).penalty == SCORING.winner_check.penalty["medium"]
    assert verdict([], SCORING).status == "passed"


def test_a_build_that_breaks_is_an_issue_and_promotion_counts_every_failure() -> None:
    broken = InterfaceRun({}, {}, [], [], build_error="cargo: error[E0425]")
    issues = winner_issues(InterfaceRun({}, {}, [], []), broken)
    assert [(i.severity, i.kind) for i in issues] == [("medium", "build")]
    staging = InterfaceRun({_key("undo"): "failed"}, {}, [], [])
    assert absolute_failures(staging) == [
        f"medium: does not work: undo [chromium] in {INTERFACE_SPEC}"
    ]
    assert absolute_failures(InterfaceRun({}, {}, [], [], ran=False, log="no display")) == [
        "The interface check did not run:\nno display"
    ]


def test_a_staging_commits_run_is_made_once_unless_it_did_not_run(tmp_path: Path) -> None:
    made: list[int] = []

    def produce() -> InterfaceRun:
        made.append(1)
        return InterfaceRun({_key("undo"): "passed"}, {}, [], [])

    path = tmp_path / "interface" / "demo.json"
    assert cached_run(path, produce).outcomes == {_key("undo"): "passed"}
    assert cached_run(path, produce).outcomes == {_key("undo"): "passed"}
    assert made == [1]
    other = tmp_path / "other.json"
    cached_run(other, lambda: InterfaceRun({}, {}, [], [], ran=False))
    assert not other.exists()


def test_an_interface_without_its_session_counts_only_once_the_tool_meets_a_criterion() -> None:
    session = _key("the interface registers its headless session")
    run = InterfaceRun({session: "failed"}, {}, [], [])
    assert winner_issues(run, run) == []
    assert winner_issues(InterfaceRun({session: "failed"}, {}, [], []), run, needs_session=True)[
        0
    ].kind == ("does not work")
    assert absolute_failures(run) == []
    assert len(absolute_failures(run, needs_session=True)) == 1
