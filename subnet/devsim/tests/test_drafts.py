"""Spec drafts, with a stand-in for Claude Code that edits the copy and reports as it does."""

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import pytest

from devsim.tests.sim_fixture import ROOT
from e2e.waiting import wait_for
from openware_devsim import drafts as drafts_module
from openware_devsim.drafts import Draft, Drafts, build_prompt, read_events
from openware_devsim.snapshot import owner_files
from openware_shared.errors import ErrorCode, HarnessError

SPEC = "product/spec/demo.yaml"
FAKE = """
import json, sys
from pathlib import Path
prompt = sys.argv[sys.argv.index("-p") + 1]
resumed = "--resume" in sys.argv
Path(__file__).with_name("argv.json").write_text(json.dumps(sys.argv))
spec = Path("product/spec/demo.yaml")
lines = spec.read_text().splitlines()
lines[-1] = lines[-1] + (" with notes" if resumed else " and more")
spec.write_text("\\n".join(lines) + "\\n")
Path("tests/validation/demo").mkdir(parents=True, exist_ok=True)
Path("tests/validation/demo/new.test.ts").write_text('test("demo.new", () => {});\\n')
Path("subnet").mkdir(exist_ok=True)
Path("subnet/stray.py").write_text("x = 1\\n")
print(json.dumps({"type": "system", "subtype": "init", "session_id": "s-1"}))
print(json.dumps({"type": "assistant", "message": {"content": [
    {"type": "text", "text": "Adding the entry"},
    {"type": "tool_use", "name": "Edit", "input": {"file_path": "product/spec/demo.yaml"}}]}}))
print(json.dumps({"type": "result", "subtype": "success", "is_error": False,
                  "result": "Added demo.new" + (" again" if resumed else ""), "session_id": "s-1"}))
"""


@pytest.fixture
def source(tmp_path: Path) -> Path:
    root = tmp_path / "source"
    (root / "product/spec").mkdir(parents=True)
    (root / SPEC).write_text("project: demo\nfeatures:\n  - first\n  - middle\n  - last\n")
    (root / "tests/validation/demo").mkdir(parents=True)
    (root / "tests/validation/demo/a.test.ts").write_text('test("demo.a", () => {});\n')
    (root / "packages/tool-sdk/src/headless").mkdir(parents=True)
    (root / "packages/tool-sdk/src/headless/index.ts").write_text("export {};\n")
    return root


def built(source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Drafts, str]:
    script = tmp_path / "claude.py"
    script.write_text(FAKE)
    found = Drafts(source, tmp_path / "cache", (sys.executable, str(script)))
    monkeypatch.setattr(Drafts, "_checks", lambda self, draft, work: [])
    monkeypatch.setattr(drafts_module, "build_prompt", lambda draft, source, check: "make it")
    draft = found.create("demo", "feature", "Add a thing", "Please add a thing")
    found.build(draft)
    draft_id, notes, _ = found.jobs.get_nowait()
    found._build(found.get(draft_id), notes)  # type: ignore[arg-type]
    return found, draft_id


def test_a_built_draft_holds_only_what_a_draft_may_change_and_stays_out_of_updates(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    draft = found.get(draft_id)
    assert draft is not None
    assert (draft.status, draft.session_id, draft.message) == ("built", "s-1", "Added demo.new")
    assert draft.changed == [SPEC, "tests/validation/demo/new.test.ts"]
    assert draft.ignored == ["subnet/stray.py"]
    before, after = found.files(draft)[SPEC]
    assert before is not None and after is not None and after.endswith("last and more\n")
    assert (source / SPEC).read_text().endswith("last\n"), "the working tree is untouched"
    events = read_events(found.session_log(draft))
    assert [e["type"] for e in events] == ["owner", "system", "assistant", "result"]
    subprocess.run(["git", "init", "-q", str(source)], check=True)
    files, _ = owner_files(source)
    assert SPEC in files and not any(path.startswith("product/drafts/") for path in files)


def test_pushing_live_merges_each_file_with_what_changed_since(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    spec = source / SPEC
    spec.write_text(spec.read_text().replace("first", "first, edited since"))
    draft = found.get(draft_id)
    assert draft is not None
    draft.problems = ["demo: demo.new has no validation test"]
    assert found.push(draft)[0] == "Fix the draft's problems first"
    draft.problems = []
    assert found.push(draft) == []
    assert spec.read_text() == (
        "project: demo\nfeatures:\n  - first, edited since\n  - middle\n  - last and more\n"
    )
    assert (source / "tests/validation/demo/new.test.ts").is_file()
    live = found.get(draft_id)
    assert live is not None and live.status == "live"
    assert not (tmp_path / "cache/drafts" / draft_id).exists()


def test_a_clash_with_the_working_tree_stops_the_push_and_writes_nothing(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    spec = source / SPEC
    spec.write_text(spec.read_text().replace("last", "last, changed by hand"))
    draft = found.get(draft_id)
    assert draft is not None
    problems = found.push(draft)
    assert problems and "changed in the working tree in the same place" in problems[0]
    assert not (source / "tests/validation/demo/new.test.ts").exists()
    assert found.get(draft_id).status == "built"  # type: ignore[union-attr]


def test_notes_go_back_to_the_same_session_and_the_owner_can_edit_a_file(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    draft = found.get(draft_id)
    assert draft is not None
    found.build(draft, "Call it something else")
    _, notes, _ = found.jobs.get_nowait()
    found._build(draft, notes)
    assert draft.notes == ["Call it something else"] and draft.message == "Added demo.new again"
    assert found.files(draft)[SPEC][1].endswith("last and more with notes\n")  # type: ignore[union-attr]
    found.save_file(draft, SPEC, "project: demo\nfeatures: []\n")
    assert found.files(draft)[SPEC][1] == "project: demo\nfeatures: []\n"
    with pytest.raises(ValueError):
        found.save_file(draft, "subnet/stray.py", "x = 2\n")
    stored = json.loads((found.folder(draft) / "draft.json").read_text())
    assert stored["session_id"] == "s-1"


def test_nothing_else_changes_a_draft_while_its_saved_file_is_checked(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    started, finish = threading.Event(), threading.Event()

    def held(self: Drafts, draft: object, work: Path) -> list[str]:
        started.set()
        assert finish.wait(10)
        return ["demo: demo.new has no validation test"]

    monkeypatch.setattr(Drafts, "_checks", held)
    saved = found.get(draft_id)
    assert saved is not None
    saving = threading.Thread(target=found.save_file, args=(saved, SPEC, "project: demo\n"))
    saving.start()
    assert started.wait(10)
    draft = found.get(draft_id)
    assert draft is not None
    assert found.push(draft) == ["The draft's checks are still running"]
    changes: tuple[Callable[[], None], ...] = (
        lambda: found.build(draft),
        lambda: found.build(draft, "Call it something else"),
        lambda: found.check(draft),
        lambda: found.edit(draft, "Another title", "Another request"),
        lambda: found.delete(draft),
        lambda: found.save_file(draft, SPEC, "project: other\n"),
    )
    for change in changes:
        with pytest.raises(ValueError, match="checks are still running"):
            change()
    finish.set()
    saving.join(10)
    assert found.jobs.empty() and not (source / "tests/validation/demo/new.test.ts").exists()
    after = found.get(draft_id)
    assert after is not None and (after.status, after.title) == ("built", "Add a thing")
    assert after.problems == ["demo: demo.new has no validation test"]
    assert found.files(after)[SPEC][1] == "project: demo\n"
    assert found.push(after)[0] == "Fix the draft's problems first", "checked, and free again"


def test_what_a_saves_checks_found_is_dropped_when_the_draft_is_no_longer_as_it_was(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    draft = found.get(draft_id)
    assert draft is not None

    def failed_meanwhile(self: Drafts, checked: Draft, work: Path) -> list[str]:
        stored = found.get(checked.id)
        assert stored is not None
        stored.status = "failed"
        found._save(stored)
        return ["demo: demo.new has no validation test"]

    monkeypatch.setattr(Drafts, "_checks", failed_meanwhile)
    found.save_file(draft, SPEC, "project: demo\n")
    after = found.get(draft_id)
    assert after is not None and (after.status, after.problems) == ("failed", [])

    def deleted_meanwhile(self: Drafts, checked: Draft, work: Path) -> list[str]:
        shutil.rmtree(found.folder(checked))
        return []

    monkeypatch.setattr(Drafts, "_checks", deleted_meanwhile)
    found.save_file(draft, SPEC, "project: demo\n")
    assert found.get(draft_id) is None and not found.folder(draft).exists()


def test_checks_that_cannot_run_are_a_problem_and_check_again_keeps_a_good_session(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    found, draft_id = built(source, tmp_path, monkeypatch)
    monkeypatch.undo()

    def broken(self: Drafts, draft: object, work: Path) -> list[str]:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "biome is not installed")

    monkeypatch.setattr(Drafts, "_check_copy", broken)
    draft = found.get(draft_id)
    assert draft is not None
    draft.status = "failed"
    found.check(draft)
    job = found.jobs.get_nowait()
    assert job == (draft_id, "failed", "check")
    found.jobs.put(job)
    loop = threading.Thread(target=found._loop, daemon=True)
    loop.start()
    wait_for(
        lambda: found.get(draft_id).status != "building",  # type: ignore[union-attr]
        30,
        "the draft's checks to end",
        every=0.05,
        worker=loop,
    )
    checked = found.get(draft_id)
    assert checked is not None and checked.status == "built", "its session had finished well"
    assert checked.problems == ["The checks could not run: biome is not installed"]


SLOW = """
import subprocess, sys, time
from pathlib import Path
started = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
Path(__file__).with_name("started.pid").write_text(str(started.pid))
time.sleep(600)
"""


def running(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return (
        "Z"
        not in subprocess.run(
            ["ps", "-p", str(pid), "-o", "stat="], capture_output=True, text=True, check=False
        ).stdout
    )


def test_a_session_over_its_time_ends_with_everything_it_started(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    script = tmp_path / "claude.py"
    script.write_text(SLOW)
    found = Drafts(source, tmp_path / "cache", (sys.executable, str(script)))
    monkeypatch.setattr(Drafts, "_checks", lambda self, draft, work: [])
    monkeypatch.setattr(drafts_module, "build_prompt", lambda draft, source, check: "make it")
    monkeypatch.setattr(drafts_module, "SESSION_SECONDS", 2)
    draft = found.create("demo", "feature", "Add a thing", "Please add a thing")
    found._build(draft, None)
    assert draft.status == "failed" and draft.message.startswith("The session was stopped after")
    started = int((tmp_path / "started.pid").read_text())
    deadline = time.monotonic() + 10
    while running(started) and time.monotonic() < deadline:
        time.sleep(0.1)
    assert not running(started), "what the session started is ended with it"


def test_a_session_may_run_the_coverage_check_of_its_own_copy_and_no_other_sim_command(
    source: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, draft_id = built(source, tmp_path, monkeypatch)
    argv = json.loads((tmp_path / "argv.json").read_text())
    allowed = argv[argv.index("--allowedTools") + 1]
    check = (
        f"uv run --project {source / 'subnet'} openware-devsim "
        f"--data {tmp_path / 'cache/drafts' / draft_id / 'sim'} --source . "
        "acceptance check --project demo"
    )
    assert allowed.endswith(f",Bash({check})"), "as written, with nothing allowed after it"
    assert "uv run" not in allowed.removesuffix(f"Bash({check})")

    draft = Draft("id", "pdf-toolkit", "bug", "A title", "A request")
    prompt = build_prompt(draft, ROOT, check)
    assert f"\n- {check}\n" in prompt and prompt.count("uv run") == 1
