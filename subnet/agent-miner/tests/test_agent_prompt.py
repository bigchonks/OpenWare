from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

from openware_agent_miner.prompt import PromptFacts, fix_prompt, next_prompt, task_prompt
from openware_shared.devsim import DevsimSettings
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import Spec, parse_spec

SCORING = load_scoring(find_root(Path(__file__)))
DEVSIM = DevsimSettings(("pdf-toolkit",), 60, {"complexity": 1}, 8)

SPEC = parse_spec({
    "project": "pdf-toolkit",
    "features": [
        {"id": "pdf.split", "priority": 2, "directory": "split", "summary": "Split", "criteria": [
            {"id": "pdf.split.ranges", "given": "a PDF", "when": "the user splits", "then": "pages download"},
        ]},
        {"id": "pdf.rotate", "priority": 2, "depends_on": ["pdf.merge"], "directory": "rotate",
         "summary": "Rotate", "criteria": [{"id": "pdf.rotate.left", "given": "g", "when": "w", "then": "t"}]},
        {"id": "pdf.merge", "priority": 1, "directory": "merge", "summary": "Merge",
         "controls": [{"role": "button", "name": "Merge", "note": "downloads merged.pdf"}],
         "criteria": [
            {"id": "pdf.merge.output", "given": "g1", "when": "w1", "then": "t1"},
            {"id": "pdf.merge.remove", "given": "g2", "when": "w2", "then": "t2"},
        ]},
    ],
    "bugs": [
        {"id": "pdf.merge.bug-empty", "feature": "pdf.merge", "severity": "high", "summary": "Empty merge",
         "given": "g", "when": "w", "then": "t"},
    ],
})  # fmt: skip
NOW = datetime(2026, 11, 6, 12, 0, tzinfo=UTC)


def facts(met: frozenset[str]) -> PromptFacts:
    return PromptFacts(
        project="pdf-toolkit", tool_dir="tools/pdf-toolkit", spec=SPEC, met=met,
        validation=("tests/validation/pdf-toolkit",), round=3, base_commit="abc123",
        deadline=NOW + timedelta(minutes=45), check="call the run_checks tool",
        scoring=SCORING, devsim=DEVSIM, files="call the run_tests tool", check_minutes=4,
        test_files={"pdf.merge.output": "tests/validation/pdf-toolkit/merge.test.ts",
                    "pdf.merge.bug-empty": "tests/validation/pdf-toolkit/bugs.test.ts"},
    )  # fmt: skip


def test_a_dependency_that_is_complete_is_shown_as_complete() -> None:
    text = task_prompt(facts(frozenset({"pdf.merge.output", "pdf.merge.remove"})), NOW)
    assert "Depends on pdf.merge, all complete." in text


def test_task_prompt_lists_open_work_by_priority_with_rules_and_facts() -> None:
    text = task_prompt(facts(frozenset({"pdf.split.ranges"})), NOW)
    assert text.index("Priority 1: pdf.merge") < text.index("Priority 2: pdf.split")
    assert text.index("Priority 2: pdf.split") < text.index("Priority 2: pdf.rotate")
    assert "Priority 2: pdf.split (Split): complete" in text
    assert (
        "Priority 1: pdf.merge (Merge): OPEN, worth 100.00 once every criterion below is met"
        in text
    )
    assert "Priority 2: pdf.rotate (Rotate): OPEN, worth 50.00" in text
    assert "Depends on pdf.merge. Not complete yet: pdf.merge. Until then this feature" in text
    assert "- [open] pdf.merge.output: given g1, when w1, then t1" in text
    assert '- button "Merge" (downloads merged.pdf)' in text
    assert "`tests/validation/pdf-toolkit/merge.test.ts`" in text
    assert "Code in `tools/pdf-toolkit/src/features/merge/`" in text
    assert "validation tests in `tests/validation/pdf-toolkit/bugs.test.ts`" in text
    assert "tools/pdf-toolkit/src/headless.ts" in text and "owner checks the interface" in text
    assert "[OPEN, worth 15.00] pdf.merge.bug-empty (high, pdf.merge): Empty merge" in text
    assert "call the run_checks tool" in text and "docs/styling.md" in text
    flat = " ".join(text.split())
    assert "call the run_tests tool" in flat and "allow it at least 30 minutes" in flat
    assert "correct or delete it" in flat and "no binary files" in flat
    assert "changed lines" not in flat
    assert "counts for nothing, so finish each feature you start" in flat
    assert "Tests you write for your own code decide nothing" in flat
    assert "unit test file of your own" not in flat and "own browser tests" not in flat
    assert text.rstrip().endswith("Stop work by 2026-11-06 12:45 UTC, 45 minutes from now.")


def test_met_items_are_marked() -> None:
    text = task_prompt(facts(frozenset({"pdf.merge.output", "pdf.merge.bug-empty"})), NOW)
    assert "- [met] pdf.merge.output" in text and "- [open] pdf.merge.remove" in text
    assert "Open bugs" not in text


def report(status: str, value: float) -> dict[str, object]:
    return {
        "status": status, "project": "pdf-toolkit", "base_commit": "abc123456789",
        "gates": [{"name": "lint", "status": "failed" if status == "failed" else "passed",
                   "seconds": 2.0, "message": "lint failed:\nformat"}],
        "error": {"code": "MINER_LINT", "message": "lint failed:\nformat"} if status == "failed" else None,
        "tests": [], "score": {"raw_value": value, "components": {}, "quality": 1.0, "value": value,
                               "score": 0.5, "changed_lines": 10} if status == "passed" else None,
    }  # fmt: skip


def test_fix_prompt_carries_the_check_summary_and_undone_paths() -> None:
    text = fix_prompt(report("failed", 0.0), ["pnpm-lock.yaml"], 12)
    assert "Error MINER_LINT" in text and "lint: failed" in text
    assert "undone" in text and "pnpm-lock.yaml" in text and "About 12 minutes" in text
    assert "worth nothing" in fix_prompt(report("passed", 0.0), [], 5)
    assert "no changes under the tool directory" in fix_prompt(None, [], 5)


def test_after_a_push_the_agent_goes_on_to_the_next_feature() -> None:
    pushed = report("passed", 57.74)
    score = pushed["score"]
    assert isinstance(score, dict)
    score["features"] = [{"id": "pdf.rotate", "value": 57.74}]
    text = next_prompt(pushed, 14)
    assert "## Next" in text and "worth 57.74" in text and "pdf.rotate" in text
    assert "About 14 minutes" in text and "pushed work still counts" in text
    same = fix_prompt(report("passed", 57.74), [], 9, pushed=57.74)
    assert "no more than the 57.74 already pushed" in same and "Finish the feature" in same


def test_the_specs_interface_comes_before_the_features() -> None:
    lines = ("One editor for one document at a time.", "A toolbar across the top.")
    shaped = replace(facts(frozenset()), spec=replace(SPEC, interface=lines))
    text = task_prompt(shaped, NOW)
    assert "### How the tool fits together" in text
    assert "- One editor for one document at a time.\n- A toolbar across the top." in text
    assert text.index("How the tool fits together") < text.index("Priority 1: pdf.merge")
    flat = " ".join(text.split())
    assert "never stop early to save time" in flat
    assert "How the tool fits together" not in task_prompt(facts(frozenset()), NOW)


def test_a_picked_task_is_the_agents_only_task_and_pushed_work_is_kept() -> None:
    pushed = {"score": {"value": 2.5, "features": [{"id": "pdf.split"}], "bugs": []}}
    text = task_prompt(facts(frozenset({"pdf.merge.output"})), NOW, "pdf.rotate", pushed)
    task = text.split("## Your task")[1]
    assert task.startswith("\n\nComplete pdf.rotate (Rotate): make every one of its criteria pass.")
    assert "Still open:\npdf.rotate.left." in task and "Work on this task only." in task
    assert "It depends on pdf.merge, which are not complete yet" in task
    assert "Take one OPEN feature" not in text
    assert "worth 2.50: it completes\npdf.split. Keep it as it is." in text
    bug = task_prompt(facts(frozenset()), NOW, "pdf.merge.bug-empty")
    assert "Fix pdf.merge.bug-empty (Empty merge) in pdf.merge" in bug
    assert "`tests/validation/pdf-toolkit/bugs.test.ts`" in bug
    assert "`tools/pdf-toolkit/src/features/merge/`" in bug and "## Already pushed" not in bug


def test_work_that_carries_into_the_next_round_has_no_stop_time_unless_limited() -> None:
    closes = NOW + timedelta(minutes=20)
    carried = replace(facts(frozenset()), deadline=None, closes_at=closes)
    text = task_prompt(carried, NOW)
    assert "Round 3, base commit abc123. It closes at 12:20 UTC. Work that passes" in text
    assert "goes into the project's next round" in text and "Stop work by" not in text
    assert "finish well before the deadline" not in text
    limited = task_prompt(replace(carried, deadline=NOW + timedelta(minutes=90)), NOW)
    assert "Stop work by 2026-11-06 13:30 UTC, 90 minutes from now." in limited
    report = {
        "status": "failed", "project": "pdf-toolkit", "base_commit": "abc123", "error": None,
        "gates": [], "tests": [], "score": None,
    }  # fmt: skip
    assert "minutes are left" not in fix_prompt(report, [], None)
    assert fix_prompt(report, [], None).endswith("Run the full check again, then finish.\n")
    assert "minutes are left" not in next_prompt({"score": {"value": 2.5}}, None)


def test_a_native_tool_takes_its_version_and_updates_from_the_openware_crate() -> None:
    native = task_prompt(replace(facts(frozenset()), native=True), NOW)
    assert "packages/native-sdk/README.md" in native
    assert "`openware_native::version()`" in native and "`openware_native::updates`" in native
    assert "built from Openware's controls, `openware_native::ui`" in native
    assert "replace it with the library's" in native
    assert "Never paint an icon" in native
    assert "A control is as wide as its text" in native
    assert "Nothing slow runs while a frame is drawn" in native
    assert "openware_native" not in task_prompt(facts(frozenset()), NOW)


def _wide_spec(count: int) -> Spec:
    features: list[dict[str, object]] = [
        {"id": f"pdf.f{n}", "priority": 1 + n // 4, "directory": f"f{n}", "summary": f"Feature {n}",
         "controls": [{"role": "button", "name": f"Button {n}"}],
         "criteria": [{"id": f"pdf.f{n}.works", "given": "g", "when": "w", "then": f"t{n}"}]}
        for n in range(count)
    ]  # fmt: skip
    features[7]["depends_on"] = ["pdf.f9"]
    return parse_spec({"project": "pdf-toolkit", "features": features})


def test_only_the_features_to_work_on_now_are_given_in_full() -> None:
    wide = replace(facts(frozenset({"pdf.f0.works"})), spec=_wide_spec(12))
    text = task_prompt(wide, NOW)
    assert "Priority 1: pdf.f0 (Feature 0): complete" in text
    for n in (1, 2, 3, 4, 5):
        assert f"- [open] pdf.f{n}.works" in text and f'- button "Button {n}"' in text
    for n in (6, 8, 9, 10, 11):
        assert f"pdf.f{n} (Feature {n}): OPEN, worth" in text and "; in the spec file" in text
        assert f"pdf.f{n}.works" not in text and f"Button {n}" not in text
    assert "pdf.f7 (Feature 7): OPEN, worth 50.00, after pdf.f9; in the spec file" in text
    assert "under its id in `product/spec/pdf-toolkit.yaml`" in " ".join(text.split())
    assert "in the spec file" not in task_prompt(facts(frozenset()), NOW)


def test_a_picked_task_is_given_in_full_with_what_it_waits_on() -> None:
    wide = replace(facts(frozenset()), spec=_wide_spec(12))
    text = task_prompt(wide, NOW, "pdf.f7")
    assert "- [open] pdf.f7.works" in text and "- [open] pdf.f9.works" in text
    assert "pdf.f1.works" not in text and "pdf.f1 (Feature 1): OPEN" in text


def test_the_prompt_does_not_ask_for_small_changes_or_name_the_production_summary() -> None:
    flat = " ".join(task_prompt(facts(frozenset()), NOW, "pdf.merge").split()).lower()
    assert "smaller" not in flat and "llms.txt" not in flat
    assert "never compress code to make a change shorter" in flat


def test_a_setting_is_listed_with_its_default_and_range_and_a_command_with_its_presets() -> None:
    spec = parse_spec({"project": "pdf-toolkit", "features": [
        {"id": "pdf.stamp", "priority": 1, "directory": "stamp", "summary": "Stamp",
         "commands": [{"id": "page.stamp", "summary": "Stamps a page", "presets": ["Draft", "Final"],
                       "args": {"opacity": {"about": "Opacity in percent", "default": 50, "min": 0, "max": 100},
                                "page": "the page's position"}}],
         "criteria": [{"id": "pdf.stamp.settings", "given": "g", "when": "w", "then": "t"}]},
    ]})  # fmt: skip
    text = task_prompt(replace(facts(frozenset()), spec=spec), NOW)
    assert (
        "- page.stamp: Stamps a page (opacity: Opacity in percent (default 50; 0 to 100), "
        "page: the page's position); factory presets Draft, Final"
    ) in text


def test_a_winner_that_was_not_merged_is_told_before_the_task() -> None:
    issues = ('does not work: effect.vocoder: button "Apply" did not become attached',)
    text = task_prompt(replace(facts(frozenset()), rejected=issues), NOW, "pdf.merge")
    assert "## Not merged: fix this first" in text
    assert '- does not work: effect.vocoder: button "Apply" did not become attached' in text
    assert text.index("## Not merged") < text.index("## Your task")
    assert "Not merged" not in task_prompt(facts(frozenset()), NOW, "pdf.merge")


def test_an_agent_that_can_see_pictures_is_told_to_look_at_the_tool() -> None:
    seeing = replace(facts(frozenset()), look="run `agent-miner look` from the repository root")
    text = " ".join(task_prompt(seeing, NOW, "pdf.merge").split())
    assert "To see what you built: run `agent-miner look` from the repository root." in text
    assert "Before the full check, look at the tool with your work in it" in text
    assert "a label cut off or broken across lines" in text
    blind = " ".join(task_prompt(facts(frozenset()), NOW, "pdf.merge").split())
    assert "To see what you built" not in blind and "look at the tool" not in blind


def test_only_a_browser_tool_is_told_about_phones() -> None:
    seeing = replace(facts(frozenset()), look="run `agent-miner look`")
    text = " ".join(task_prompt(seeing, NOW, "pdf.merge").split())
    assert "the same with a finger on a phone" in text
    assert "and one of the tool on a phone, with what does not fit there. Open" in text
    native = task_prompt(replace(seeing, native=True), NOW, "pdf.merge")
    assert "phone" not in native.split("## The spec")[0]
