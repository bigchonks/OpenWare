from dataclasses import replace
from pathlib import Path

import pytest

from openware_harness.local import winner
from openware_harness.local.browser import OpenwareResult
from openware_harness.local.winner import (
    INTERFACE_SPEC,
    InterfaceInputs,
    InterfaceRun,
    absolute_failures,
    cached_run,
    interface_plan,
    is_baseline,
    load_run,
    save_run,
    verdict,
    winner_issues,
)
from openware_harness.sandbox.docker import KILLED, StepResult
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import parse_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
PROJECT = Project("demo", ("tools/demo/**",), 0, (), ())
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
                    {"role": "menuitem", "name": "Rename", "menu": ["Document"], "opens": "Rename <file>"},
                    {"role": "button", "name": "Rename", "dialog": "Rename <file>", "command": "pages.add"},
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
    }, "controls with a placeholder in their name or their dialog's, or no command, are left out"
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
        "everywhere": True,
    }
    assert interface_plan(SPEC, PROJECT, frozenset({"demo.pages.add"}))["checks"][0]["built"]
    assert plan["workspace"] is None
    work = replace(SPEC, ui_check=replace(SPEC.ui_check, workspace=("listbox", "Pages")))
    assert interface_plan(work, PROJECT)["workspace"] == {"role": "listbox", "name": "Pages"}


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


def test_a_build_that_breaks_is_an_issue_and_the_full_test_counts_every_failure() -> None:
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


def test_a_winner_run_stopped_at_its_time_limit_is_an_issue_beside_what_it_recorded() -> None:
    base = InterfaceRun({_key("undo"): "passed", _key("redo"): "passed"}, {}, [], [])
    stopped = InterfaceRun({}, {}, [], [], timed_out=True)
    issues = winner_issues(base, stopped, limit=1800)
    assert [(i.severity, i.kind) for i in issues] == [("medium", "does not work")]
    assert "over 1800 seconds" in issues[0].detail
    assert verdict(issues, SCORING).status == "failed"

    partial = InterfaceRun({_key("undo"): "failed"}, {}, [], [], timed_out=True)
    details = [issue.detail for issue in winner_issues(base, partial)]
    assert len(details) == 2 and "over its time limit" in details[0]
    assert details[1].startswith("undo [chromium]"), "the failures it recorded count too"

    failures = absolute_failures(stopped, limit=1800)
    assert len(failures) == 1 and "over 1800 seconds" in failures[0]


def test_a_winner_run_that_ended_before_any_test_ran_is_an_issue() -> None:
    base = InterfaceRun({_key("undo"): "passed"}, {}, [], [])
    empty = InterfaceRun({}, {}, [], [], log="Error: Cannot find module './missing'\n")
    issues = winner_issues(base, empty)
    assert [(i.severity, i.kind) for i in issues] == [("medium", "does not work")]
    assert "before any test ran" in issues[0].detail
    assert issues[0].detail.endswith("Cannot find module './missing'")
    assert verdict(issues, SCORING).status == "failed"

    failures = absolute_failures(InterfaceRun({}, {}, [], []))
    assert len(failures) == 1 and failures[0].endswith("when a test file cannot be loaded")


def test_only_a_build_the_tree_fails_is_a_build_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    native = Project("demo", ("tools/demo/**",), 0, (), (), kind="native")
    result = StepResult(0, "")
    error: HarnessError | None = None

    def run_sequence(*_: object) -> None:
        if error is not None:
            raise error

    def interface_run(_inputs: InterfaceInputs) -> InterfaceRun:
        raise AssertionError("nothing is built to run")

    monkeypatch.setattr(winner, "run_command", lambda *_: result)
    monkeypatch.setattr(winner, "run_sequence", run_sequence)
    monkeypatch.setattr(winner, "interface_run", interface_run)

    def check(project: Project) -> InterfaceRun:
        inputs = InterfaceInputs(tmp_path, project, SPEC, (4177, 4178), tmp_path / "out", 1800)
        return winner.check_tree(inputs, SCORING)

    for result in (
        StepResult(-15, "Compiling demo"),
        StepResult(KILLED, "Compiling demo"),
        StepResult(127, "cargo: not found", not_started=True),
        StepResult(101, "No space left on device"),
    ):
        found = check(native)
        assert not found.ran and found.build_error is None, result
        assert "on this machine" in found.log and result.output in found.log
        assert not is_baseline(found)

    result = StepResult(101, "error[E0425]: cannot find value")
    found = check(native)
    assert found.ran and found.build_error == result.output and is_baseline(found)

    result = StepResult(124, "Stopped after 3600 seconds", timed_out=True)
    found = check(native)
    assert found.build_error == result.output and not is_baseline(found), "staging's is not kept"
    issues = winner_issues(InterfaceRun({_key("undo"): "passed"}, {}, [], []), found)
    assert [(i.severity, i.kind) for i in issues] == [("medium", "build")], "a winner's counts"

    error = HarnessError(ErrorCode.VALIDATOR_INTERNAL, "build was killed on this machine", "build")
    found = check(PROJECT)
    assert not found.ran and found.log == error.message and found.build_error is None
    error = HarnessError(ErrorCode.MINER_TIMEOUT, "build: Stopped after 900 seconds", "build")
    found = check(PROJECT)
    assert found.build_error == error.message and found.timed_out
    error = HarnessError(ErrorCode.MINER_BUILD, "build failed:\nTS2304", "build")
    found = check(PROJECT)
    assert found.build_error == error.message and is_baseline(found)


def test_a_stopped_run_is_carried_from_the_openware_and_through_its_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stopped = OpenwareResult({_key("undo"): "passed"}, [], {}, timed_out=True, log="Stopped")
    monkeypatch.setattr(winner, "run_openware", lambda *_, **__: stopped)
    inputs = InterfaceInputs(tmp_path, PROJECT, SPEC, (4177, 4178), tmp_path / "out", 1800)
    found = winner.interface_run(inputs)
    assert found.ran and found.timed_out and found.outcomes == stopped.outcomes
    assert InterfaceRun.from_dict(found.to_dict()) == found

    before = found.to_dict()
    del before["timed_out"]
    assert not InterfaceRun.from_dict(before).timed_out, "a file kept before the field existed"


def test_a_stopped_staging_run_is_not_kept_and_one_kept_without_tests_is_made_again(
    tmp_path: Path,
) -> None:
    whole = InterfaceRun({_key("undo"): "passed"}, {}, [], [])
    path = tmp_path / "interface" / "demo.json"
    stopped = InterfaceRun({_key("undo"): "passed"}, {}, [], [], timed_out=True)
    assert cached_run(path, lambda: stopped) is stopped
    assert not path.exists()

    save_run(path, InterfaceRun({}, {}, [], []))
    assert load_run(path) is None, "a run with no test and no build error was stopped"
    assert cached_run(path, lambda: whole) == whole and load_run(path) == whole

    unbuilt = InterfaceRun({}, {}, [], [], build_error="error[E0425]")
    assert cached_run(tmp_path / "unbuilt.json", lambda: unbuilt) == unbuilt
    assert load_run(tmp_path / "unbuilt.json") == unbuilt, "a build that fails is a result"
    path.write_text("{")
    assert load_run(path) is None and cached_run(path, lambda: whole) == whole


def test_an_interface_without_its_session_counts_only_once_the_tool_meets_a_criterion() -> None:
    session = _key("the interface registers its headless session")
    run = InterfaceRun({session: "failed"}, {}, [], [])
    assert winner_issues(run, run) == []
    assert winner_issues(InterfaceRun({session: "failed"}, {}, [], []), run, needs_session=True)[
        0
    ].kind == ("does not work")
    assert absolute_failures(run) == []
    assert len(absolute_failures(run, needs_session=True)) == 1


def test_a_session_issue_says_what_the_session_had_to_do() -> None:
    session = _key("the interface registers its headless session")
    unmet = "the session opens the plan's files and runs its setup within 30 seconds"
    message = f"Error: {unmet}\n\nexpect(received).not.toBeNull()\n\nReceived: null"
    run = InterfaceRun({session: "failed"}, {session: message}, [], [])
    title = "the interface registers its headless session [chromium]"
    assert [issue.detail for issue in winner_issues(run, run, needs_session=True)] == [
        f"{title}: it does not. Expected: {unmet}"
    ]
    silent = InterfaceRun({session: "failed"}, {}, [], [])
    assert [issue.detail for issue in winner_issues(silent, silent, needs_session=True)] == [
        f"{title}: it does not"
    ]


def test_a_control_that_plays_audio_is_listened_to_once_its_criterion_is_met() -> None:
    spec = parse_spec(
        {
            "project": "demo",
            "features": [
                {
                    "id": "demo.playback", "priority": 1, "directory": "playback", "summary": "Play",
                    "commands": [{"id": "transport.play", "summary": "Plays"}],
                    "controls": [
                        {"role": "button", "name": "Play", "command": "transport.play",
                         "sounds": "demo.playback.sound"},
                        {"role": "button", "name": "Stop", "command": "transport.play"},
                    ],
                    "criteria": [
                        {"id": "demo.playback.play", "given": "g", "when": "w", "then": "t"},
                        {"id": "demo.playback.sound", "given": "g", "when": "w", "then": "t"},
                    ],
                }
            ],
        }
    )  # fmt: skip
    silent = interface_plan(spec, PROJECT, frozenset({"demo.playback.play"}))["checks"]
    assert [check["sounds"] for check in silent] == [False, False]
    heard = interface_plan(spec, PROJECT, frozenset({"demo.playback.sound"}))["checks"]
    assert [check["sounds"] for check in heard] == [True, False]


def test_the_check_runs_the_owners_specs_and_no_test_a_miner_wrote(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    own = tmp_path / "tools/demo/tests/e2e/pages/pages.spec.ts"
    own.parent.mkdir(parents=True)
    own.write_text("// a miner's test of its own tool")
    asked: list[list[str]] = []

    def run_openware(
        serve: Path, tests: Path, files: list[str], *_: object, **__: object
    ) -> OpenwareResult:
        asked.append(files)
        return OpenwareResult({_key("undo"): "passed"}, [], {})

    monkeypatch.setattr(winner, "run_openware", run_openware)
    inputs = InterfaceInputs(tmp_path, PROJECT, SPEC, (4177, 4178), tmp_path / "out", 1800)
    assert winner.interface_run(inputs).ran
    assert asked == [[INTERFACE_SPEC]]


def test_a_native_tools_connections_and_programs_are_high_issues_and_so_is_a_tampered_record(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    record = tmp_path / "security.jsonl"
    record.write_text(
        '{"test": "native app", "findings": [{"kind": "connection", "detail": "203.0.113.7 port 443"},'
        ' {"kind": "program", "detail": "/usr/bin/uname -a"}]}\n'
        '{"test": "native app", "findings": "none"}\n'
        "\n"
        "not json\n"
    )
    found = winner._security(record)
    staging = InterfaceRun({_key("undo"): "passed"}, {}, [], [])
    issues = winner_issues(staging, InterfaceRun({_key("undo"): "passed"}, {}, [], found))
    assert [(issue.severity, issue.kind, issue.detail) for issue in issues] == [
        ("high", "security", "connection: 203.0.113.7 port 443"),
        ("high", "security", "program: /usr/bin/uname -a"),
        ("high", "security", "record: a line that is no finding: not json"),
        (
            "high",
            "security",
            'record: a line that is no finding: {"test": "native app", "findings": "none"}',
        ),
    ]
    ran = {_key("undo"): "passed"}
    assert winner_issues(InterfaceRun(ran, {}, [], found), InterfaceRun(ran, {}, [], found)) == []

    monkeypatch.setattr(winner, "SECURITY_BYTES", 40)
    longest = winner._security(record)[-1]["findings"]
    assert longest == [
        {"kind": "record", "detail": "the record is longer than 0 MB; the rest is not read"}
    ]


def test_a_blob_with_a_new_id_is_no_new_finding() -> None:
    ran = {("check.spec.ts", "edit.undo: Ctrl+Z", "webkit"): "passed"}

    def refused(blob: str) -> InterfaceRun:
        detail = f"Refused to load blob:http://app.localhost:4173/{blob} because of the policy"
        entry = {"test": "print", "findings": [{"kind": "policy", "detail": detail}]}
        return InterfaceRun(ran, {}, [], [entry])

    before = refused("0cccc0e7-34a0-4fe3-9b13-be64fb06c5c9")
    after = refused("391ce821-5688-40dd-9c26-f802cdccfe93")
    assert winner.winner_issues(before, after) == []
    clean = InterfaceRun(ran, {}, [], [])
    assert [issue.kind for issue in winner.winner_issues(clean, after)] == ["security"]


def test_a_winner_is_checked_where_its_change_can_have_broken_something() -> None:
    [pages] = SPEC.features
    zoom = replace(
        pages,
        id="demo.zoom",
        directory="zoom",
        commands=(replace(pages.commands[0], id="view.zoom", shortcut=("Ctrl+1",)),),
        controls=(),
        criteria=(replace(pages.criteria[0], id="demo.zoom.in"),),
    )
    spec = replace(SPEC, features=(pages, zoom))

    def checked(paths: list[str], newly_met: frozenset[str] = frozenset()) -> dict[str, bool]:
        changed = winner.changed_by(spec, PROJECT, [f"tools/demo/{p}" for p in paths], newly_met)
        plan = interface_plan(spec, PROJECT, changed=changed)
        return {check["title"]: check["everywhere"] for check in plan["checks"]}

    whole = {check["title"] for check in interface_plan(spec, PROJECT)["checks"]}
    assert checked(["src/features/zoom/state.ts"]) == {"view.zoom: Ctrl+1": True}
    assert checked(["src/features/zoom/state.test.ts", "tests/zoom.spec.ts"]) == {}
    shared = checked(["src/features/zoom/state.ts", "src/model/page.ts"])
    assert set(shared) == whole and [t for t, all_ in shared.items() if all_] == [
        "view.zoom: Ctrl+1"
    ]
    built = checked(["src/model/page.ts"], frozenset({"demo.zoom.in"}))
    assert built == shared, "a feature it newly completes counts as changed"
    assert set(checked(["src/features/other/state.ts"])) == whole, "no feature owns that folder"


def test_the_interface_tests_main_fails_are_remembered(tmp_path: Path) -> None:
    undo = ("check.spec.ts", "edit.undo: Ctrl+Z", "webkit")
    session = ("check.spec.ts", winner.SESSION_TESTS[0], "webkit")
    assert winner.known_failures(tmp_path, "demo") == frozenset()
    winner.keep_known_failures(tmp_path, "demo", {undo, session})
    assert winner.known_failures(tmp_path, "demo") == {undo}, "a winner always has a session"
    winner.keep_known_failures(tmp_path, "demo", ())
    assert winner.known_failures(tmp_path, "demo") == frozenset()
