"""Each project's base on the real repository: results that stand when staging moves only in other
projects' files, merges that need no second check, and the owner's winner check before a merge."""

import json
import os
import time
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from devsim.tests.sim_fixture import git
from devsim.tests.test_publish import FakeReleases
from openware_devsim import config, evaluate, merge, worker
from openware_devsim.evaluate import WINNER_RUN, Evaluator
from openware_devsim.merge import Merger
from openware_devsim.rounds import CheckDidNotRunError, Outcome
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations, Worker
from openware_harness.local.base import (
    BaseResults,
    BaseTree,
    PackageSettings,
    ProjectRun,
    forget_package,
    load_base,
    package_outcome,
    runtime_folder,
    save_project,
)
from openware_harness.local.validation import CODE, CodeResult
from openware_harness.local.winner import (
    InterfaceRun,
    Issue,
    Verdict,
    kept_damaged,
    kept_run,
    load_run,
    save_run,
)
from openware_harness.workspace import build_candidate
from openware_shared.errors import ErrorCode, HarnessError

PDF, AUDIO = "pdf-toolkit", "audio-editor"
NATIVE = "audio-editor-native"
TIMES = ("2026-01-01T00:00:00+00:00", "2026-01-01T01:00:00+00:00")
MET = {("tests/validation/pdf-toolkit/merge.test.ts", "pdf.merge.output", CODE): "passed"}
PASSED = Verdict("passed")


class Staging:
    """A clone that puts owner and miner commits straight onto the sim's staging."""

    def __init__(self, settings: Settings, tmp_path: Path) -> None:
        self.clone = tmp_path / "staging-clone"
        git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), str(self.clone))

    def commit(self, *paths: str) -> str:
        for path in paths:
            target = self.clone / path
            target.parent.mkdir(parents=True, exist_ok=True)
            before = target.read_text() if target.is_file() else ""
            target.write_text(
                f"{before}\n# changed\n" if path.endswith(".yaml") else f"// {path}\n"
            )
        git(self.clone, "add", "-A")
        git(self.clone, "commit", "-qm", "change")
        git(self.clone, "push", "-q", "origin", "HEAD:refs/heads/staging")
        return git(self.clone, "rev-parse", "HEAD")


@pytest.fixture
def sim(settings: Settings, tmp_path: Path) -> tuple[Operations, Store, Staging]:
    store = Store(settings.db)
    return Operations(settings, store), store, Staging(settings, tmp_path)


def test_results_stand_while_staging_moves_only_in_other_projects_files(
    sim: tuple[Operations, Store, Staging], settings: Settings
) -> None:
    ops, store, staging = sim
    first = ops.staging_head()
    metrics = {"tools": {PDF: {"lines": 1}, AUDIO: {"lines": 9}}}
    save_project(settings.cache, first, PDF, PDF, ProjectRun(MET, []), metrics)
    store.open_round(PDF, first, *TIMES)
    elsewhere = staging.commit(
        "tools/audio-editor/src/a.ts", "tests/validation/audio/a.test.ts",
        "product/spec/audio-editor.yaml", "docs/notes.md", "subnet/agent-miner/x.py",
    )  # fmt: skip
    assert ops.base_ready(elsewhere, PDF)
    found = load_base(settings.cache, elsewhere)
    assert found is not None and found.results.projects[PDF].tests == MET
    assert found.results.metrics == {"tools": {PDF: {"lines": 1}}}
    assert not ops.base_ready(elsewhere, AUDIO), "audio has no results to carry over"
    shared = staging.commit("packages/sdk/src/shared.ts")
    assert not ops.base_ready(shared, PDF), "shared code can change every project's results"


def _submission(
    ops: Operations, store: Store, settings: Settings, staging: Staging, tmp_path: Path
) -> dict[str, Any]:
    """A pdf-toolkit submission checked on the current staging head, as the evaluator leaves it."""
    head = ops.staging_head()
    miner = tmp_path / "miner"
    git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), str(miner))
    (miner / "tools/pdf-toolkit/src").mkdir(parents=True)
    (miner / "tools/pdf-toolkit/src/feature.ts").write_text("export const feature = 1;\n")
    git(miner, "add", "-A")
    git(miner, "commit", "-qm", "feature")
    git(miner, "push", "-q", "origin", "HEAD:refs/devsim/rounds/1/a/pdf-toolkit")
    commit = git(miner, "rev-parse", "HEAD")
    work = tmp_path / "work"
    patch = git(miner, "diff", "--full-index", head, commit) + "\n"
    build_candidate(settings.repo, work / "candidate", head, head, patch)
    (work / "check").mkdir()
    number = store.open_round(PDF, head, *TIMES)
    row_id = store.add_submission(number, "a", PDF, commit, "tree", TIMES[0])
    store.update_submission(
        row_id, status="scored", value=2.0, work_path=str(work), rebased_onto=head
    )
    row = store.submission(row_id)
    assert row is not None
    return row


def test_a_winner_merges_without_a_second_check_when_staging_moved_elsewhere(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    staging.commit("tools/audio-editor/src/c.ts")

    def recheck(_row: dict[str, Any], _head: str) -> Outcome:
        raise AssertionError("staging moved only in audio-editor's files")

    merger = Merger(
        settings.repo, settings.cache, recheck, ops.unaffected, lambda *_: (PASSED, "r")
    )
    assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    after = ops.staging_head()
    git(staging.clone, "fetch", "-q", "origin", "staging")
    files = git(staging.clone, "ls-tree", "-r", "--name-only", after).split()
    assert {"tools/pdf-toolkit/src/feature.ts", "tools/audio-editor/src/c.ts"} <= set(files)
    merged = store.submission(row["id"])
    assert merged is not None and merged["winner_status"] == "passed"


def test_a_winner_is_checked_again_when_staging_changed_shared_code(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    staging.commit("packages/sdk/src/shared.ts")
    checked: list[str] = []

    def recheck(_row: dict[str, Any], head: str) -> Outcome:
        checked.append(head)
        return Outcome("failed", "MINER_TESTS", 0, 0, 0, None)

    merger = Merger(
        settings.repo, settings.cache, recheck, ops.unaffected, lambda *_: (PASSED, "r")
    )
    assert merger.merge(store, row["round"], PDF, [row]) is None
    assert checked == [ops.staging_head()]


def test_a_second_check_that_cannot_run_runs_once_more_then_stops_the_rounds_merging(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    staging.commit("packages/sdk/src/shared.ts")
    before = ops.staging_head()
    could_not_run = Outcome("error", "VALIDATOR_DOCKER", 0, 0, 0, None)
    outcomes: list[Outcome | HarnessError] = [
        could_not_run,
        HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "the base did not build"),
    ]
    checked: list[int] = []

    def recheck(submission: dict[str, Any], _head: str) -> Outcome:
        checked.append(submission["id"])
        outcome = outcomes.pop(0)
        if isinstance(outcome, HarnessError):
            raise outcome
        return outcome

    def winner(*_: Any) -> tuple[Verdict, str]:
        raise AssertionError("a submission whose check did not run has no winner check")

    stopping = [False]
    merger = Merger(
        settings.repo, settings.cache, recheck, ops.unaffected, winner, lambda: stopping[0]
    )
    reason = f"the check of submission {row['id']} on staging {before[:9]} did not run: "
    with pytest.raises(CheckDidNotRunError, match=reason + "the base did not build"):
        merger.merge(store, row["round"], PDF, [row, row])
    assert checked == [row["id"], row["id"]], "checked twice; the next submission is not tried"
    assert ops.staging_head() == before

    outcomes += [could_not_run, Outcome("failed", "MINER_TESTS", 0, 0, 0, None)]
    assert merger.merge(store, row["round"], PDF, [row]) is None
    assert outcomes == [], "a check that runs the second time gives the submission's result"

    outcomes += [could_not_run]
    stopping[0] = True
    assert merger.merge(store, row["round"], PDF, [row]) is None, "a stop is not a reason"
    assert outcomes == [], "and the check does not run again while the sim stops"

    # A check that passed before and runs out of time on the moved staging was slowed by the
    # machine: it runs once more, and a second time-out is a check that did not run.
    slow = Outcome("failed", "MINER_TIMEOUT", 0, 0, 0, None)
    stopping[0] = False
    outcomes += [slow, slow]
    checked.clear()
    with pytest.raises(CheckDidNotRunError, match=reason + "MINER_TIMEOUT"):
        merger.merge(store, row["round"], PDF, [row])
    assert checked == [row["id"], row["id"]]


def test_a_winner_that_fails_the_winner_check_is_not_merged_and_loses_its_penalty(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    before = ops.staging_head()
    broken = Verdict("failed", [Issue("medium", "stopped working", "Undo")], "medium", 0.5)
    checked: list[tuple[int, str]] = []

    def winner(submission: dict[str, Any], work: str, head: str) -> tuple[Verdict, str]:
        checked.append((submission["id"], head))
        return broken, "reports/winner.json"

    merger = Merger(settings.repo, settings.cache, lambda *_: None, ops.unaffected, winner)  # type: ignore[arg-type,return-value]
    assert merger.merge(store, row["round"], PDF, [row]) is None
    assert checked == [(row["id"], before)] and ops.staging_head() == before
    found = store.submission(row["id"])
    assert found is not None
    assert (found["winner_status"], found["winner_severity"], found["penalty"]) == (
        "failed",
        "medium",
        0.5,
    )
    assert (
        found["score"] == round(row["score"] - 0.5, 4)
        and found["winner_report"] == "reports/winner.json"
    )


def test_a_winner_check_that_cannot_run_stops_the_rounds_merging(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    calls: list[int] = []

    def winner(submission: dict[str, Any], work: str, head: str) -> tuple[Verdict, str]:
        calls.append(submission["id"])
        return Verdict("error", message="no browser"), "r"

    merger = Merger(settings.repo, settings.cache, lambda *_: None, ops.unaffected, winner)  # type: ignore[arg-type,return-value]
    assert merger.merge(store, row["round"], PDF, [row, row]) is None
    assert calls == [row["id"]], "the next submission is not tried either"
    found = store.submission(row["id"])
    assert found is not None and found["winner_status"] == "error" and found["penalty"] == 0


def test_an_owner_update_that_changes_nothing_checks_read_needs_no_build(
    sim: tuple[Operations, Store, Staging], settings: Settings
) -> None:
    ops, store, staging = sim
    first = ops.staging_head()
    for project in ops.projects():
        save_project(settings.cache, first, project, project, ProjectRun(MET, []), {})
        store.open_round(project, first, *TIMES)
    update = staging.commit("docs/devsim.md", "subnet/devsim/src/openware_devsim/rounds.py")
    found = ops.prepare(update, build=False)
    assert set(found.results.projects) == set(ops.projects())
    assert not (settings.cache / "bases" / update / "built").exists()


def test_downloads_are_built_once_and_stand_until_the_tool_changes(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, _store, staging = sim
    cache = settings.cache
    packaged: list[str] = []
    outcomes = ["linux: packaged app, 1 bytes", "windows: the build failed\nlinux: packaged app, 1"]

    signers: list[Any] = []

    def package(
        _cache: Path,
        commit: str,
        project: str,
        systems: tuple[str, ...],
        given: PackageSettings,
        signer: Any = None,
    ) -> str:
        assert systems == ops.config(commit).devsim.download_systems == ("windows",)
        seen.append(given)
        signers.append(signer)
        packaged.append(commit)
        (cache / "bases" / commit / f"package-{project}.settings").write_text(given.fingerprint)
        dist = cache / "bases" / commit / "repo/tools" / project / "dist"
        dist.mkdir(parents=True, exist_ok=True)
        (dist / "app").write_text(commit)
        (cache / "bases" / commit / f"package-{project}").write_text(outcomes[len(packaged) - 1])
        return outcomes[len(packaged) - 1]

    def built(commit: str) -> str:
        (cache / "bases" / commit / "repo").mkdir(parents=True)
        (cache / "bases" / commit / "built").write_text(commit)
        return commit

    builds: list[str] = []

    def build_tree(_repo: Path, commit: str, _cache: Path, _projects: Any = None) -> Path:
        builds.append(built(commit))
        return cache / "bases" / commit / "repo"

    monkeypatch.setattr(worker, "package_native", package)
    monkeypatch.setattr(worker, "built_tree", build_tree)
    first = ops.staging_head()
    seen: list[PackageSettings] = []
    assert ops.package() and builds == packaged == [first], "an unbuilt head is built for them"
    assert not ops.package()
    assert ops.package_problems() == []

    elsewhere = built(staging.commit("tools/pdf-toolkit/src/a.ts", "tests/validation/audio/a.ts"))
    assert ops.package() and packaged == [first], "another project's change builds nothing"
    assert (cache / "bases" / elsewhere / "repo/tools" / NATIVE / "dist/app").read_text() == first

    changed = built(staging.commit(f"tools/{NATIVE}/src/main.rs"))
    assert ops.package() and packaged == [first, changed]
    assert ops.package_problems() == [
        f"Downloads of {NATIVE} on {changed[:9]} are incomplete: "
        "windows: the build failed; linux: packaged app, 1"
    ]
    assert seen == [PackageSettings("0.0.1"), PackageSettings("0.0.2")], (
        "a sim that publishes nowhere compiles in a version only"
    )

    environments = [
        {"name": "production", "shell_origin": "https://openware.example"},
        {"name": "staging", "shell_origin": "https://staging.openware.example"},
    ]
    listed = settings.data / "environments.json"
    listed.write_text(json.dumps(environments))
    ops.settings = replace(settings, environments_file=listed)
    ops.publisher.api = releases = FakeReleases([], [], public_key="cd" * 32)
    outcomes.append("windows: packaged app, 1 bytes")
    assert ops.package() and packaged == [first, changed, changed], "new update settings"
    sites = (
        ("stable", "https://openware.example"),
        ("preview", "https://staging.openware.example"),
    )
    assert seen[-1] == PackageSettings("0.0.2", sites, "cd" * 32)
    assert seen[-1].env() == {
        "OPENWARE_APP_VERSION": "0.0.2",
        "OPENWARE_UPDATE_STABLE": "https://openware.example",
        "OPENWARE_UPDATE_PREVIEW": "https://staging.openware.example",
        "OPENWARE_UPDATE_PUBLIC_KEY": "cd" * 32,
    }
    assert [*signers[:2], signers[-1]] == [None, None, releases.sign], (
        "a sim that publishes nowhere signs nothing; else the release service signs"
    )
    assert not ops.package()
    moved = built(staging.commit("docs/a.md"))
    assert ops.package() and packaged == [first, changed, changed], "signed downloads carry over"
    assert (cache / "bases" / moved / f"package-{NATIVE}.settings").read_text() == seen[
        -1
    ].fingerprint


@pytest.mark.parametrize(
    ("outcome", "published"),
    [
        (None, False),
        ("", False),
        ("windows: the build failed\nlinux: the build failed\nnot packaged", False),
        ("linux: packaged app, 1 bytes\nnot packaged", False),
        ("windows: skipped, the MinGW compiler is not installed", False),
        ("linux: packaged app, 1 bytes", True),
        ("windows: the build failed\nlinux: packaged app, 1 bytes", True),
    ],
)
def test_a_native_tools_build_is_published_only_once_packaging_wrote_its_downloads(
    sim: tuple[Operations, Store, Staging], settings: Settings, outcome: str | None, published: bool
) -> None:
    ops, _, _ = sim
    head = ops.staging_head()
    if outcome is not None:
        marker = settings.cache / "bases" / head / f"package-{NATIVE}"
        marker.parent.mkdir(parents=True)
        marker.write_text(outcome)
    assert ops.publisher.packaged(head, NATIVE) is published


def test_only_the_trees_a_later_step_reads_are_kept(
    sim: tuple[Operations, Store, Staging], settings: Settings
) -> None:
    ops, store, staging = sim
    cache = settings.cache

    def built(commit: str, packaged: bool = False) -> Path:
        directory = cache / "bases" / commit
        (directory / "repo/tools" / NATIVE / "dist").mkdir(parents=True)
        for marker in ("built", f"headless-{NATIVE}"):
            (directory / marker).write_text(commit)
        if packaged:
            (directory / f"package-{NATIVE}").write_text("linux: packaged app, 1 bytes")
        save_project(cache, commit, PDF, PDF, ProjectRun(MET, []), {})
        return directory

    def age(path: Path, days: float) -> None:
        then = time.time() - days * 86400
        os.utime(path, (then, then))

    first = ops.staging_head()
    built(first)
    earlier = staging.commit(f"tools/{NATIVE}/src/main.rs")
    store.open_round(PDF, earlier, *TIMES)
    built(earlier, packaged=True)
    refused = built("f" * 40)
    head = staging.commit("tools/pdf-toolkit/src/a.ts")

    assert ops.needed_trees() == {head, earlier}, "the downloads are copied from it"
    assert ops.prune() == sorted([first, "f" * 40]), "an older staging head is not published again"
    assert sorted(path.name for path in refused.iterdir()) == ["build.lock", "projects"]

    built(head, packaged=True)
    assert ops.needed_trees() == {head}
    assert ops.prune() == [earlier]
    found = load_base(cache, earlier)
    assert found is not None and found.results.projects[PDF].tests == MET, "its results stay"
    assert (cache / "bases" / head / "repo").is_dir()
    assert ops.prune() == []

    settled = [cache / "bases" / earlier, refused, cache / "config" / ("f" * 40)]
    settled[2].mkdir(parents=True)
    for path in (*settled, cache / "bases" / head, cache / "config" / head):
        age(path, worker.RETAIN_DAYS - 1)
    ops.prune()
    assert all(path.is_dir() for path in settled)
    for path in (*settled, cache / "bases" / head, cache / "config" / head):
        age(path, worker.RETAIN_DAYS + 1)
    ops.prune()
    assert [path.is_dir() for path in settled] == [True, False, False], "a round builds on it"
    assert (cache / "bases" / head / "repo").is_dir() and (cache / "config" / head).is_dir()


INTERFACE = ("tests/harness/interface-check.spec.ts", "undo", "chromium")
WHOLE = InterfaceRun({INTERFACE: "passed"}, {}, [], [])


def _interface_runs(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, answers: dict[str, InterfaceRun]
) -> list[str]:
    """Makes the winner check take its runs from `answers`, by where each runs, and lists them."""
    made: list[str] = []

    def check_tree(inputs: Any, _scoring: Any, *, build: bool = True) -> InterfaceRun:
        made.append(inputs.out.name)
        return answers[inputs.out.name]

    monkeypatch.setattr(evaluate, "check_tree", check_tree)
    monkeypatch.setattr(evaluate, "candidate_tree", lambda *_: tmp_path / "tree")
    return made


def _evaluator(
    ops: Operations,
    settings: Settings,
    tmp_path: Path,
    stopping: Callable[[], bool] = lambda: False,
) -> Evaluator:
    def base(commit: str, _project: str) -> BaseTree:
        return BaseTree(commit, tmp_path / "base", BaseResults(commit, {}, {}))

    return Evaluator(settings, base, ops.earlier_interface, stopping)


def test_a_staging_run_stopped_at_its_limit_is_no_baseline_and_a_winners_is_an_issue(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    head, work = ops.staging_head(), Path(row["work_path"])
    stopped = InterfaceRun({}, {}, [], [], log="Stopped after 1800 seconds", timed_out=True)
    answers = {"staging": stopped, "candidate": WHOLE}
    made = _interface_runs(monkeypatch, tmp_path, answers)
    evaluator = _evaluator(ops, settings, tmp_path)

    result, report = evaluator.winner(row, str(work), head)
    assert result.status == "error" and f"on staging {head[:9]} itself" in result.message
    assert made == ["staging"], "the winner's run would have nothing to compare with"
    assert not kept_run(settings.cache, head, PDF).exists(), "and the stopped run is not kept"
    assert json.loads(Path(report).read_text())["status"] == "error"

    answers.update(staging=WHOLE, candidate=replace(WHOLE, timed_out=True))
    result, _ = evaluator.winner(row, str(work), head)
    assert (result.status, result.severity) == ("failed", "medium")
    assert "seconds, so not every test ran" in result.issues[0].detail
    assert not (work / WINNER_RUN).exists()


def test_a_run_without_a_test_is_no_baseline_on_staging_and_an_issue_on_a_winner(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    head, work = ops.staging_head(), Path(row["work_path"])
    empty = InterfaceRun({}, {}, [], [], log="Error: No tests found")
    answers = {"staging": WHOLE, "candidate": empty}
    made = _interface_runs(monkeypatch, tmp_path, answers)
    evaluator = _evaluator(ops, settings, tmp_path)

    result, _ = evaluator.winner(row, str(work), head)
    assert (result.status, result.severity) == ("failed", "medium")
    assert "before any test ran" in result.issues[0].detail
    assert not (work / WINNER_RUN).exists()

    kept_run(settings.cache, head, PDF).unlink()
    answers.update(staging=empty, candidate=WHOLE)
    made.clear()
    result, _ = evaluator.winner(row, str(work), head)
    assert result.status == "error" and "before any test ran on staging" in result.message
    assert made == ["staging"], "the winner's run would have nothing to compare with"
    assert not kept_run(settings.cache, head, PDF).exists()


def test_a_winner_merges_though_its_run_cannot_be_kept(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    save_run(Path(row["work_path"]) / WINNER_RUN, WHOLE)

    def full(*_: Any) -> None:
        raise OSError(28, "No space left on device")

    def recheck(_row: dict[str, Any], _head: str) -> Outcome:
        raise AssertionError("staging has not moved")

    monkeypatch.setattr(merge, "save_run", full)
    merger = Merger(
        settings.repo, settings.cache, recheck, ops.unaffected, lambda *_: (PASSED, "r")
    )
    assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    assert not kept_run(settings.cache, ops.staging_head(), PDF).exists()


def test_a_long_verdict_message_is_logged_with_its_opening_and_its_end() -> None:
    message = "The check did not run on staging:\n" + "x" * 5000 + "\nError: no display"
    found = merge.shortened(message)
    assert len(found) == 2000
    assert found.startswith("The check did not run on staging:")
    assert found.endswith("Error: no display")
    assert merge.shortened("no browser") == "no browser"


def test_a_merged_winners_run_stands_for_staging_until_what_the_check_reads_changes(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    winners = InterfaceRun({INTERFACE: "passed", (*INTERFACE[:2], "firefox"): "passed"}, {}, [], [])
    made = _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": winners})
    evaluator = _evaluator(ops, settings, tmp_path)

    def recheck(_row: dict[str, Any], _head: str) -> Outcome:
        raise AssertionError("staging has not moved")

    merger = Merger(settings.repo, settings.cache, recheck, ops.unaffected, evaluator.winner)

    assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    merged = ops.staging_head()
    assert load_run(kept_run(settings.cache, merged, PDF)) == winners, "the tree that was checked"

    git(staging.clone, "pull", "-q", "origin", "staging")
    elsewhere = staging.commit("tools/audio-editor/src/c.ts", "docs/notes.md")
    assert ops.earlier_interface(elsewhere, PDF) == winners
    assert ops.earlier_interface(elsewhere, AUDIO) is None, "audio-editor has no run to take"
    made.clear()
    assert evaluator._staging_run(elsewhere, PDF, lambda: WHOLE) == winners
    assert made == [] and load_run(kept_run(settings.cache, elsewhere, PDF)) == winners

    shared = staging.commit("tests/harness/interface-check.spec.ts")
    assert ops.earlier_interface(shared, PDF) is None, "the check itself changed"
    assert evaluator._staging_run(shared, PDF, lambda: WHOLE) == WHOLE


def _failing_winner(settings: Settings, row: dict[str, Any], calls: list[str]) -> Any:
    """A winner check that fails with a medium issue and writes its report as the evaluator does."""
    broken = Verdict("failed", [Issue("medium", "stopped working", "Undo")], "medium", 0.5)

    def winner(submission: dict[str, Any], _work: str, head: str) -> tuple[Verdict, str]:
        calls.append(head)
        report = settings.reports / str(row["id"]) / "winner" / "report.json"
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps({**broken.to_dict(), "staging": head}))
        return broken, str(report)

    return winner


def test_a_merge_that_runs_again_keeps_a_failed_winner_check_and_takes_one_penalty(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    store.update_submission(row["id"], score=0.8)
    calls: list[str] = []
    merger = Merger(
        settings.repo, settings.cache, lambda *_: None, ops.unaffected,  # type: ignore[arg-type,return-value]
        _failing_winner(settings, row, calls),
    )  # fmt: skip
    first = ops.staging_head()

    def ranked() -> list[dict[str, Any]]:
        found = store.submission(row["id"])
        assert found is not None
        return [found]

    assert merger.merge(store, row["round"], PDF, ranked()) is None
    assert merger.merge(store, row["round"], PDF, ranked()) is None, "as after a restart"
    assert calls == [first], "the failed check on the same staging head stands"
    assert (ranked()[0]["score"], ranked()[0]["penalty"]) == (0.3, 0.5)

    staging.commit("tools/audio-editor/src/c.ts")
    assert merger.merge(store, row["round"], PDF, ranked()) is None
    assert calls == [first, ops.staging_head()], "staging moved, so it is checked there"
    assert ranked()[0]["score"] == 0.3, "the penalty is taken from the score as it was scored"

    merger = Merger(
        settings.repo, settings.cache, lambda *_: None, ops.unaffected, lambda *_: (PASSED, "r")  # type: ignore[arg-type,return-value]
    )  # fmt: skip
    staging.commit("tools/audio-editor/src/d.ts")
    assert merger.merge(store, row["round"], PDF, ranked()) == row["id"]
    assert (ranked()[0]["score"], ranked()[0]["penalty"]) == (0.8, 0), "a pass gives it back"


def test_a_merge_that_runs_again_after_merging_merges_nothing_more(
    sim: tuple[Operations, Store, Staging], settings: Settings, tmp_path: Path
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    checked: list[int] = []

    def winner(submission: dict[str, Any], _work: str, _head: str) -> tuple[Verdict, str]:
        checked.append(submission["id"])
        return PASSED, "r"

    merger = Merger(settings.repo, settings.cache, lambda *_: None, ops.unaffected, winner)  # type: ignore[arg-type,return-value]
    assert merger.merge(store, row["round"], PDF, [row]) == row["id"]
    merged = ops.staging_head()
    other = store.add_submission(row["round"], "b", PDF, "c" * 40, "tree", TIMES[0])
    second = store.submission(other)
    assert second is not None
    assert merger.merge(store, row["round"], PDF, [second]) == row["id"], "the round has its merge"
    assert checked == [row["id"]] and ops.staging_head() == merged
    assert len(store.merges(row["round"])) == 1


def test_a_staging_run_made_while_the_sim_stops_is_not_kept(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    head, work = ops.staging_head(), Path(row["work_path"])
    made = _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": WHOLE})
    stopping = [True]
    evaluator = _evaluator(ops, settings, tmp_path, lambda: stopping[0])

    result, _ = evaluator.winner(row, str(work), head)
    assert result.status == "error" and made == ["staging"]
    assert not kept_run(settings.cache, head, PDF).exists(), "its commands were being ended"

    # The stop can reach the commands before the sim knows of it: the run looks whole when it is
    # made, and the stop shows only afterwards.
    stopping[0] = False
    real = evaluate.check_tree

    def stopped_during(inputs: Any, scoring: Any, *, build: bool = True) -> InterfaceRun:
        found = real(inputs, scoring, build=build)
        stopping[0] = inputs.out.name == "candidate"
        return found

    monkeypatch.setattr(evaluate, "check_tree", stopped_during)
    result, _ = evaluator.winner(row, str(work), head)
    assert result.status == "error" and "stopped" in result.message
    assert not kept_run(settings.cache, head, PDF).exists()
    assert not (work / WINNER_RUN).exists()

    stopping[0] = False
    monkeypatch.setattr(evaluate, "check_tree", real)
    result, _ = evaluator.winner(row, str(work), head)
    assert result.status == "passed"
    kept = kept_run(settings.cache, head, PDF)
    assert load_run(kept) == WHOLE

    stopping[0] = True
    evaluator.winner(row, str(work), head)
    assert load_run(kept) == WHOLE, "a run kept before the stop stays"


def test_a_winner_check_that_cannot_start_is_one_that_did_not_run(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    head, work = ops.staging_head(), Path(row["work_path"])

    def taken(inputs: Any, _scoring: Any, *, build: bool = True) -> InterfaceRun:
        if inputs.out.name == "candidate":
            raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "Port 4177 is in use")
        return WHOLE

    monkeypatch.setattr(evaluate, "check_tree", taken)
    monkeypatch.setattr(evaluate, "candidate_tree", lambda *_: tmp_path / "tree")
    result, report = _evaluator(ops, settings, tmp_path).winner(row, str(work), head)
    assert result.status == "error" and "Port 4177 is in use" in result.message
    assert json.loads(Path(report).read_text())["status"] == "error"


def test_a_packaged_head_is_checked_without_working_out_its_version(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, _store, _staging = sim
    head = ops.staging_head()
    directory = settings.cache / "bases" / head
    (directory / "repo").mkdir(parents=True)
    (directory / "built").write_text(head)
    (directory / f"package-{NATIVE}").write_text("windows: packaged app, 1 bytes")

    def version(*_: Any) -> str:
        raise AssertionError("a packaged head needs no version, which takes git to work out")

    monkeypatch.setattr(ops.publisher, "version", version)
    assert not ops.package()
    assert ops.needed_trees() == {head}


def test_a_failed_release_check_is_shown_and_does_not_end_the_worker(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, store, _staging = sim
    running = Worker(replace(settings, reconcile_seconds=0), store, ops)
    seen: list[str] = []

    def reconcile() -> list[str]:
        seen.append(ops.release_problem)
        running.wake.set()
        if len(seen) == 1:
            raise ValueError("a b.txt is not an allowed build path")
        if len(seen) == 3:
            ops.stopping.set()
        return []

    monkeypatch.setattr(ops.publisher, "reconcile", reconcile)
    monkeypatch.setattr(running.machine, "work", lambda: False)
    monkeypatch.setattr(ops, "package", lambda: False)
    monkeypatch.setattr(ops, "prune", lambda: [])
    running.run()
    assert seen == ["", "Publishing failed and is tried again: ValueError: a b.txt is not an allowed build path", ""]  # fmt: skip
    assert running.last_error == ""


def test_a_queued_owner_update_is_kept_until_it_is_applied_or_refused(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, store, _staging = sim
    before = ops.staging_head()
    (settings.source / "README.md").write_text("owner edit\n")
    retire = "tools/pdf-toolkit/tests/e2e/old.spec.ts"
    ops.queue_update([retire], ["tools/pdf-toolkit"])
    assert json.loads(settings.pending_update_file.read_text()) == {
        "retire": [retire],
        "reset": ["tools/pdf-toolkit"],
    }

    restarted = Operations(settings, store)
    assert restarted.retire == set(), "only the server takes a kept update up"
    assert restarted.resume_update()
    assert (restarted.retire, restarted.reset) == ({retire}, {"tools/pdf-toolkit"})

    def killed(commit: str, build: bool = True) -> None:
        restarted.stopping.set()
        raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, "typecheck was killed on this machine")

    monkeypatch.setattr(restarted, "prepare", killed)
    restarted.owner_update()
    assert restarted.update_problem == "", "a stop is no refusal"
    assert settings.pending_update_file.is_file() and restarted.retire == {retire}

    again = Operations(settings, store)
    assert again.resume_update()

    def failing(*_: Any, **__: Any) -> None:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(worker, "owner_update", failing)
    with pytest.raises(OSError):
        again.owner_update()
    assert "stays queued" in again.update_problem and "No space left" in again.update_problem
    assert again.reset == {"tools/pdf-toolkit"} and settings.pending_update_file.is_file()
    monkeypatch.undo()

    def refused(commit: str, build: bool = True) -> None:
        raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "knip found unused code")

    monkeypatch.setattr(again, "prepare", refused)
    again.owner_update()
    assert not settings.pending_update_file.exists(), "a refused update is not tried again"
    assert ops.staging_head() == before

    later = Operations(settings, store)
    assert not later.resume_update()
    assert "refused: knip found unused code" in later.update_problem, (
        "the reason outlives a restart"
    )
    monkeypatch.setattr(later, "prepare", lambda commit, build=True: None)
    later.owner_update()
    assert later.staging_head() != before and later.update_problem == ""
    assert not settings.update_problem_file.exists()


def test_an_update_queued_while_another_is_applied_stays_queued(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, _store, _staging = sim
    (settings.source / "README.md").write_text("owner edit\n")
    ops.queue_update()

    def prepare(commit: str, build: bool = True) -> None:
        ops.queue_update(["tools/pdf-toolkit/tests/e2e/old.spec.ts"])

    monkeypatch.setattr(ops, "prepare", prepare)
    ops.owner_update()
    assert json.loads(settings.pending_update_file.read_text())["retire"] == [
        "tools/pdf-toolkit/tests/e2e/old.spec.ts"
    ]


WINDOW_FILES = (
    "apps/window/src/main.rs",
    "packages/native-sdk/src/lib.rs",
    "rust-toolchain.toml",
    "scripts/window-runtime.sh",
    "scripts/window-vendor.sh",
    "scripts/window-package.sh",
)
WINDOW_BUILT = "windows: built openware-window-windows-x86_64.exe"
WINDOW_FAILED = "windows: the build failed\nnot built"
PACKAGED = "windows: packaged app, 1 bytes"


class Packaging:
    """The sim's packaging with stand-ins for the scripts: what was built and packaged, in order."""

    def __init__(self, ops: Operations, staging: Staging, cache: Path) -> None:
        self.ops, self.staging, self.cache = ops, staging, cache
        self.windows: list[str] = []
        """The commits the desktop window was built on."""
        self.packaged: list[tuple[str, str]] = []
        self.versions: dict[tuple[str, str], str] = {}
        self.outcome = WINDOW_BUILT
        """What the next build of the desktop window gives."""

    def _marked(self, commit: str, project: str, given: PackageSettings, inputs: str) -> str:
        directory = self.cache / "bases" / commit
        (directory / f"package-{project}.settings").write_text(given.fingerprint)
        (directory / f"package-{project}.inputs").write_text(inputs)
        (directory / f"package-{project}").write_text(PACKAGED)
        return PACKAGED

    def dist(self, commit: str, project: str) -> Path:
        return self.cache / "bases" / commit / "repo/tools" / project / "dist"

    def build(
        self, _cache: Path, commit: str, key: str, systems: tuple[str, ...], given: PackageSettings
    ) -> str:
        assert systems == ("windows",) and not given.version
        self.windows.append(commit)
        runtime_folder(self.cache, key).mkdir(parents=True)
        (runtime_folder(self.cache, key) / "outcome").write_text(self.outcome)
        return self.outcome

    def package(
        self, _cache: Path, commit: str, project: str, systems: tuple[str, ...],
        given: PackageSettings, runtime: Path, inputs: str, signer: Any = None,
    ) -> str:  # fmt: skip
        assert systems == ("windows",) and (runtime / "outcome").read_text() == WINDOW_BUILT
        self.packaged.append((commit, project))
        self.versions[commit, project] = given.version
        (self.dist(commit, project) / f"{project}-windows-x86_64.exe").write_text(commit)
        (self.dist(commit, project) / "downloads.json").write_text("[]")
        return self._marked(commit, project, given, inputs)

    def native(
        self,
        _cache: Path,
        commit: str,
        project: str,
        _systems: Any,
        given: PackageSettings,
        _signer: Any = None,
    ) -> str:
        self.dist(commit, project).mkdir(parents=True, exist_ok=True)
        (self.dist(commit, project) / "app").write_text(commit)
        return self._marked(commit, project, given, "")

    def built(self, commit: str, **pages: str) -> str:
        """The commit's tree as built, with each browser project's page and the shell's."""
        for project, name in ((PDF, "pdf"), (AUDIO, "audio")):
            self.dist(commit, project).mkdir(parents=True)
            (self.dist(commit, project) / "index.html").write_text(pages.get(name, "page"))
        shell = self.cache / "bases" / commit / "repo/apps/shell/dist"
        shell.mkdir(parents=True)
        (shell / "index.html").write_text("shell")
        (self.cache / "bases" / commit / "built").write_text(commit)
        return commit

    def download(self, commit: str, project: str) -> str:
        """The commit the project's download on `commit` was packaged on."""
        return (self.dist(commit, project) / f"{project}-windows-x86_64.exe").read_text()

    def all(self, ready: bool = False) -> int:
        """Packages until nothing is left to package, and gives how many projects that were."""
        step = self.ops.package_ready if ready else self.ops.package
        count = 0
        while step():
            count += 1
        return count

    def windowed(self) -> str:
        """A staging head with the desktop window, built and with every project packaged."""
        window = self.built(self.staging.commit(*WINDOW_FILES))
        assert self.all() == 3
        return window


@pytest.fixture
def packaging(
    sim: tuple[Operations, Store, Staging], settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> Packaging:
    ops, _store, staging = sim
    # Only the projects these tests name, whatever else the sim runs.
    read = config.load_devsim
    monkeypatch.setattr(
        config, "load_devsim", lambda root: replace(read(root), projects=(PDF, AUDIO, NATIVE))
    )
    found = Packaging(ops, staging, settings.cache)
    monkeypatch.setattr(worker, "build_runtime", found.build)
    monkeypatch.setattr(worker, "package_window", found.package)
    monkeypatch.setattr(worker, "package_native", found.native)
    return found


def test_a_browser_projects_desktop_version_is_packaged_in_a_window_that_is_built_once(
    packaging: Packaging,
) -> None:
    ops = packaging.ops
    first = packaging.built(ops.staging_head())
    assert packaging.all() == 1 and not ops.package_ready()
    assert not packaging.windows and not packaging.packaged, "no desktop window, no desktop version"
    assert ops.needed_trees() == {first}

    window = packaging.built(packaging.staging.commit(*WINDOW_FILES))
    assert not ops.package_ready(), "the window is still to compile, which no publishing waits for"
    assert ops.package() and not packaging.windows, "the native project is packaged first"
    assert ops.package() and packaging.packaged == [(window, PDF)]
    assert ops.package() and packaging.packaged == [(window, PDF), (window, AUDIO)]
    assert not ops.package() and packaging.windows == [window], "built once"
    version = ops.publisher.version(window, PDF, "tools/pdf-toolkit")
    assert packaging.versions[window, PDF] == version == "0.0.2", "the window is a new version"
    assert ops.publisher.packaged(window, PDF) and ops.package_problems() == []


def test_desktop_downloads_are_there_before_staging_is_published_and_stand_while_their_files_do(
    packaging: Packaging, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, staging = packaging.ops, packaging.staging
    window = packaging.windowed()
    ops.publisher.api = FakeReleases([], [])
    changed = packaging.built(staging.commit("tools/pdf-toolkit/src/a.ts"), pdf="new page")
    assert ops.needed_trees() == {changed, window}, "downloads are copied from it"
    seen: list[list[bool]] = []

    def reconcile() -> list[str]:
        seen.append([ops.publisher.packaged(changed, name) for name in (PDF, AUDIO)])
        return []

    monkeypatch.setattr(ops.publisher, "reconcile", reconcile)
    assert ops.reconcile() == [] and seen == [[True, True]], "packaged before it is published"
    assert ops.release_problem == ""
    assert packaging.packaged[2:] == [(changed, PDF)], "only the app that changed"
    assert packaging.windows == [window], "and nothing compiles"
    assert packaging.download(changed, AUDIO) == window, "the other app's downloads stand"
    assert packaging.versions[changed, PDF] == "0.0.3"
    page = packaging.dist(changed, AUDIO) / "index.html"
    assert page.read_text() == "page", "the browser build is the commit's own"
    assert packaging.all() == 1, "the native project's downloads stand too"

    rebuilt = packaging.built(staging.commit("docs/a.md"), pdf="new page", audio="other bytes")
    assert packaging.all(ready=True) == 2
    assert packaging.packaged[3:] == [(rebuilt, AUDIO)], "other files, whatever git says"
    assert packaging.download(rebuilt, PDF) == changed
    assert packaging.versions[rebuilt, AUDIO] == packaging.versions[window, AUDIO]


def test_an_unbuilt_staging_head_is_built_only_for_downloads_it_cannot_take_over(
    packaging: Packaging, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, staging, cache = packaging.ops, packaging.staging, settings.cache
    builds: list[str] = []

    def build_tree(_repo: Path, commit: str, _cache: Path, _projects: Any = None) -> Path:
        builds.append(packaging.built(commit))
        return cache / "bases" / commit / "repo"

    monkeypatch.setattr(worker, "built_tree", build_tree)
    window = packaging.windowed()
    staging.commit("docs/a.md")
    assert not ops.package() and builds == [], "every download stands from the commit before"

    forget_package(cache, window, NATIVE)
    later = staging.commit("docs/b.md")
    assert packaging.all() == 3 and builds == [later], "its packaging there was cut short"
    assert (packaging.dist(later, NATIVE) / "app").read_text() == later
    assert packaging.download(later, PDF) == window, "the desktop versions are taken over"

    (cache / "bases" / later / f"package-{NATIVE}").write_text(
        "linux: the build failed\nnot packaged"
    )
    staging.commit("docs/c.md")
    assert not ops.package() and builds == [later], "a failure that holds is not made again"


def test_packaging_this_machine_cut_short_runs_again_after_a_pause(
    packaging: Packaging, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, staging = packaging.ops, packaging.staging
    clock = [time.monotonic()]
    monkeypatch.setattr(worker, "time", SimpleNamespace(monotonic=lambda: clock[0], time=time.time))
    window = packaging.windowed()
    head = packaging.built(staging.commit(f"tools/{NATIVE}/src/main.rs"))
    calls: list[str] = []

    def cut_short(_cache: Path, commit: str, *_: Any) -> str:
        calls.append(commit)
        return "linux: packaged app, 1 bytes\nnot packaged"

    monkeypatch.setattr(worker, "package_native", cut_short)
    assert not ops.package() and calls == [head], "nothing new to publish"
    assert packaging.all() == 2 and calls == [head], "the other apps go on, and it waits"
    clock[0] += worker.PACKAGE_RETRY_SECONDS + 1
    monkeypatch.setattr(worker, "package_native", packaging.native)
    assert ops.package() and package_outcome(packaging.cache, head, NATIVE) == PACKAGED

    def window_cut_short(_cache: Path, commit: str, *_: Any) -> str:
        packaging.windows.append(commit)
        return "windows: the build failed\nnot built"

    monkeypatch.setattr(worker, "build_runtime", window_cut_short)
    moved = packaging.built(staging.commit("apps/window/src/cli.rs"))
    assert ops.package(), "the native project"
    assert not ops.package() and not ops.package()
    assert packaging.windows == [window, moved], "the window is built once for both apps"
    assert package_outcome(packaging.cache, moved, PDF) is None
    assert package_outcome(packaging.cache, moved, AUDIO) is None, "neither is recorded as failed"
    clock[0] += worker.PACKAGE_RETRY_SECONDS + 1
    monkeypatch.setattr(worker, "build_runtime", packaging.build)
    assert packaging.all() == 2 and packaging.windows == [window, moved, moved]


def test_a_desktop_window_that_does_not_build_leaves_the_browser_apps_without_downloads(
    packaging: Packaging, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops, staging, cache = packaging.ops, packaging.staging, settings.cache
    window = packaging.windowed()
    packaging.outcome = WINDOW_FAILED
    broken = packaging.built(staging.commit("apps/window/src/window.rs"))
    assert not ops.package_ready()
    assert packaging.all() == 3 and packaging.windows == [window, broken]
    assert len(packaging.packaged) == 2 and not ops.publisher.packaged(broken, PDF)
    assert package_outcome(cache, broken, AUDIO) == "windows: the build failed\nnot packaged"
    assert ops.package_problems() == [
        f"Downloads of {name} on {broken[:9]} are incomplete: windows: the build failed; "
        "not packaged"
        for name in (PDF, AUDIO)
    ]
    after = packaging.built(staging.commit("tools/audio-editor/src/a.ts"))
    assert packaging.all(ready=True) == 2, "each is recorded as not packaged"
    assert len(packaging.windows) == 2, "a build that failed is not made again"
    assert not ops.publisher.packaged(after, AUDIO)

    packaging.outcome = WINDOW_BUILT
    fixed = packaging.built(staging.commit("apps/window/src/cli.rs"))

    def stopped(*given: Any) -> str:
        ops.stopping.set()
        return packaging.package(*given)

    monkeypatch.setattr(worker, "package_window", stopped)
    assert ops.package(), "the native project"
    assert not ops.package() and package_outcome(cache, fixed, PDF) is None, "a stop is no outcome"
    assert packaging.windows == [window, broken, fixed]


NEW_TEST = ("tests/validation/pdf-toolkit/merge.test.ts", "pdf.merge.add", CODE)
Rerun = Callable[[CodeResult], tuple[Verdict, list[tuple[list[str], str | None]]]]


def _seeded_winner(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Rerun:
    """The winner check of a submission whose check newly passed one validation test, after an
    interface check that passes, as a function of what each validation run gives. It gives the
    verdict and the files and seed of each validation run."""
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    tests = [
        {"file": NEW_TEST[0], "title": NEW_TEST[1], "project": CODE, "base": "failed",
         "candidate": "passed"},
        {"file": NEW_TEST[0], "title": "pdf.merge.kept", "project": CODE, "base": "passed",
         "candidate": "passed"},
    ]  # fmt: skip
    report = tmp_path / "check-report.json"
    report.write_text(json.dumps({"tests": tests}))
    row = {**row, "report_path": str(report)}
    _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": WHOLE})
    evaluator = _evaluator(ops, settings, tmp_path)

    def check(answer: CodeResult) -> tuple[Verdict, list[tuple[list[str], str | None]]]:
        made: list[tuple[list[str], str | None]] = []

        def run_validation(_tree: Path, _project: Any, files: list[str], *_: Any, **kw: Any) -> Any:
            made.append((files, kw.get("seed")))
            return answer

        monkeypatch.setattr(evaluate, "run_validation", run_validation)
        result, _ = evaluator.winner(row, str(Path(row["work_path"])), ops.staging_head())
        return result, made

    return check


def test_a_winners_new_tests_run_again_with_a_seed_drawn_for_the_check(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    check = _seeded_winner(sim, settings, tmp_path, monkeypatch)
    failing = CodeResult({NEW_TEST: "failed"}, {NEW_TEST: "AssertionError: 4 pages, not 3"})
    result, made = check(failing)
    assert (result.status, result.severity) == ("failed", "medium")
    [issue] = result.issues
    assert issue.kind == "unpredictable values" and "pdf.merge.add" in issue.detail
    [(files, seed), (again, same)] = made
    assert files == again == [NEW_TEST[0]] and seed is not None and seed == same
    assert f"fails with seed {seed}" in issue.detail

    result, made = check(CodeResult({NEW_TEST: "passed"}, {}))
    assert result.status == "passed" and len(made) == 1
    assert made[0][1] != seed, "each check draws a seed of its own"

    result, _ = check(CodeResult({}, {}, ran=False, log="Cannot find module vitest"))
    assert result.status == "error" and "Cannot find module vitest" in result.message


def test_a_winner_that_a_damaged_file_stops_is_not_merged(
    sim: tuple[Operations, Store, Staging],
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ops, store, staging = sim
    row = _submission(ops, store, settings, staging, tmp_path)
    _interface_runs(monkeypatch, tmp_path, {"staging": WHOLE, "candidate": WHOLE})
    evaluator = _evaluator(ops, settings, tmp_path)
    file = "tests/damaged/pdf-toolkit.test.ts"
    key = (file, "alpha.pdf damaged takes no harm", CODE)
    answers = {
        "tree": CodeResult({key: "failed"}, {key: "Error: alpha.pdf empty: no answer"}),
        "base": CodeResult({key: "passed"}, {}),
    }
    made: list[str] = []

    def run_validation(tree: Path, _project: Any, files: list[str], *_: Any, **kw: Any) -> Any:
        assert files == [file] and "seed" not in kw, "with the tests' public seed"
        made.append(tree.name)
        return answers[tree.name]

    def check() -> Verdict:
        (tmp_path / "tree/tests/damaged").mkdir(parents=True)
        (tmp_path / "tree" / file).write_text("")
        return evaluator.winner(row, str(Path(row["work_path"])), ops.staging_head())[0]

    monkeypatch.setattr(evaluate, "run_validation", run_validation)
    result = check()
    assert (result.status, result.severity) == ("failed", "medium")
    assert [issue.kind for issue in result.issues] == ["damaged files"]
    assert made == ["tree", "base", "tree"], "staging says what is new, then once more"
    assert kept_damaged(settings.cache, ops.staging_head(), PDF).is_file()

    failed = answers["tree"]
    answers["tree"] = CodeResult({}, {}, ran=False, log="Killed")
    result = check()
    assert result.status == "error" and "Killed" in result.message, "nobody's fault"

    answers["tree"] = failed
    kept_damaged(settings.cache, ops.staging_head(), PDF).unlink()
    monkeypatch.setattr(evaluator, "stopping", lambda: "base" in made[-2:])
    made.clear()
    assert check().status == "error" and "base" in made
    kept = kept_damaged(settings.cache, ops.staging_head(), PDF)
    assert not kept.exists(), "a run the sim's stop may have cut short goes again"
