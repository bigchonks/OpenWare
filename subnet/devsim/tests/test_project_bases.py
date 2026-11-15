"""Each project's base on the real repository: results that stand when staging moves only in other
projects' files, merges that need no second check, and the owner's winner check before a merge."""

import json
import os
import time
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from devsim.tests.sim_fixture import git
from devsim.tests.test_publish import FakeReleases
from suite_devsim import worker
from suite_devsim.merge import Merger
from suite_devsim.rounds import Outcome
from suite_devsim.settings import Settings
from suite_devsim.store import Store
from suite_devsim.worker import Operations
from suite_harness.local.base import PackageSettings, ProjectRun, load_base, save_project
from suite_harness.local.validation import CODE
from suite_harness.local.winner import Issue, Verdict
from suite_harness.workspace import build_candidate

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
    update = staging.commit("docs/devsim.md", "subnet/devsim/src/suite_devsim/rounds.py")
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

    def package(
        _cache: Path, commit: str, project: str, systems: tuple[str, ...], given: PackageSettings
    ) -> str:
        assert systems == ops.config(commit).devsim.download_systems == ("windows",)
        seen.append(given)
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

    monkeypatch.setattr(worker, "package_native", package)
    first = ops.staging_head()
    seen: list[PackageSettings] = []
    assert not ops.package(), "a tree that is not built yet has nothing to package"
    built(first)
    assert ops.package() and packaged == [first]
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
        {"name": "production", "shell_origin": "https://suite.example"},
        {"name": "staging", "shell_origin": "https://staging.suite.example"},
    ]
    listed = settings.data / "environments.json"
    listed.write_text(json.dumps(environments))
    key = settings.data / "update-key.pem"
    key.write_text("key")
    ops.settings = replace(settings, environments_file=listed, update_key_file=key)
    ops.publisher.api = FakeReleases([], [])
    outcomes.append("windows: packaged app, 1 bytes")
    assert ops.package() and packaged == [first, changed, changed], "new update settings"
    sites = (("stable", "https://suite.example"), ("preview", "https://staging.suite.example"))
    assert seen[-1] == PackageSettings("0.0.2", sites, key)
    assert seen[-1].env() == {
        "SUITE_APP_VERSION": "0.0.2",
        "SUITE_UPDATE_STABLE": "https://suite.example",
        "SUITE_UPDATE_PREVIEW": "https://staging.suite.example",
        "SUITE_UPDATE_KEY": str(key),
    }
    assert not ops.package()
    moved = built(staging.commit("docs/a.md"))
    assert ops.package() and packaged == [first, changed, changed], "signed downloads carry over"
    assert (cache / "bases" / moved / f"package-{NATIVE}.settings").read_text() == seen[
        -1
    ].fingerprint


def test_only_the_trees_a_later_step_reads_are_kept(
    sim: tuple[Operations, Store, Staging], settings: Settings
) -> None:
    ops, store, staging = sim
    cache = settings.cache

    def built(commit: str, packaged: bool = False) -> Path:
        directory = cache / "bases" / commit
        (directory / "repo/tools" / NATIVE / "dist").mkdir(parents=True)
        for marker in ("built", f"headless-{NATIVE}", *([f"package-{NATIVE}"] * packaged)):
            (directory / marker).write_text(commit)
        save_project(cache, commit, PDF, PDF, ProjectRun(MET, []), {})
        return directory

    def age(path: Path, days: float) -> None:
        then = time.time() - days * 86400
        os.utime(path, (then, then))

    production = ops.staging_head()
    built(production)
    earlier = staging.commit(f"tools/{NATIVE}/src/main.rs")
    store.open_round(PDF, earlier, *TIMES)
    built(earlier, packaged=True)
    refused = built("f" * 40)
    head = staging.commit("tools/pdf-toolkit/src/a.ts")

    assert ops.needed_trees() == {head, production, earlier}, "the downloads are copied from it"
    assert ops.prune() == ["f" * 40]
    assert sorted(path.name for path in refused.iterdir()) == ["build.lock", "projects"]

    built(head, packaged=True)
    assert ops.needed_trees() == {head, production}
    assert ops.prune() == [earlier]
    found = load_base(cache, earlier)
    assert found is not None and found.results.projects[PDF].tests == MET, "its results stay"
    assert (cache / "bases" / production / "repo").is_dir()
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
