"""The full test reports and changes nothing: its report is kept in the data folder, out of reach of
the checks' commands, while its working tree and its checks' logs stay in the work folder, where
those commands run."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from openware_devsim import gitrepo
from openware_devsim.full_test import FullTester
from openware_devsim.settings import Settings
from openware_devsim.store import Store


def full_tester(settings: Settings, store: Store) -> FullTester:
    return FullTester(settings, store, lambda _: None)  # type: ignore[arg-type,return-value]


def test_a_full_tests_report_goes_to_the_data_folder_and_its_tree_to_the_work_folder(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = replace(settings, work=tmp_path / "work")
    store = Store(settings.db)
    full = full_tester(settings, store)
    staging = gitrepo.head(settings.repo, "staging")
    worked: list[tuple[str, Path]] = []

    def check(commit: str, work: Path) -> dict[str, dict[str, Any]]:
        worked.append((commit, work))
        return {"pdf-toolkit": {"status": "failed", "error": None}}

    monkeypatch.setattr(full, "check", check)
    test_id = store.add_full_test()
    full.run(test_id)
    row = store.full_test(test_id)
    assert row is not None
    assert (row["status"], row["message"]) == ("failed", "The full test failed for pdf-toolkit")
    assert (row["commit_sha"], worked) == (staging, [(staging, tmp_path / "work/full-tests/1")])
    report = Path(row["report_path"])
    assert report == settings.data / "full-tests" / str(test_id) / "report.json"
    assert json.loads(report.read_text())["projects"]["pdf-toolkit"]["status"] == "failed"
    assert gitrepo.head(settings.repo, "staging") == staging


def test_a_full_test_that_passes_says_on_which_commit(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = Store(settings.db)
    full = full_tester(settings, store)
    monkeypatch.setattr(full, "check", lambda *_: {"pdf-toolkit": {"status": "passed"}})
    test_id = store.add_full_test()
    full.run(test_id)
    row = store.full_test(test_id)
    staging = gitrepo.head(settings.repo, "staging")
    assert row is not None
    assert (row["status"], row["message"]) == ("passed", f"Every project passed on {staging[:9]}")


def test_a_full_test_that_cannot_run_is_ended_and_says_why(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = Store(settings.db)
    full = full_tester(settings, store)

    def unreadable(commit: str, work: Path) -> dict[str, Any]:
        raise KeyError("priority")

    monkeypatch.setattr(full, "check", unreadable)
    test_id = store.add_full_test()
    full.run(test_id)
    found = store.full_test(test_id)
    assert found is not None
    assert (found["status"], found["message"]) == ("error", "KeyError: 'priority'")
    assert found["finished_at"] is not None and found["report_path"] is None
