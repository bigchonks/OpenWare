"""sandbox.json in the data folder: the checks build and run in the work folder it names, as the
user it names, while the drafts and everything the owner keeps stay in the data folder."""

import json
from pathlib import Path

import pytest

from openware_devsim import cli
from openware_harness.local import sandbox


def test_without_sandbox_json_everything_stays_in_the_data_folder(tmp_path: Path) -> None:
    settings = cli.settings_from(
        cli.parser().parse_args(["--data", str(tmp_path), "round", "status"])
    )
    assert settings.sandbox_user is None and settings.work is None
    assert settings.cache == tmp_path / "cache" == settings.drafts_cache
    assert settings.full_tests == tmp_path / "full-tests" == settings.full_test_reports


def test_sandbox_json_moves_the_checks_to_the_work_folder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    work = tmp_path / "work"
    (tmp_path / "sandbox.json").write_text(
        json.dumps({"user": "openware-sandbox", "work": str(work)})
    )
    configured: list[tuple[str, Path]] = []
    monkeypatch.setattr(
        sandbox, "configure", lambda user, folder: configured.append((user, folder))
    )
    monkeypatch.setitem(cli.COMMANDS, "round", lambda settings, args: settings)

    settings = cli.settings_from(
        cli.parser().parse_args(["--data", str(tmp_path), "round", "status"])
    )
    assert settings.cache == work / "cache" and settings.full_tests == work / "full-tests"
    assert settings.drafts_cache == tmp_path / "cache"
    assert settings.full_test_reports == tmp_path / "full-tests", "out of the sandbox user's reach"
    assert settings.owner_token_file.parent == tmp_path and settings.reports.parent == tmp_path

    cli.main(["--data", str(tmp_path), "round", "status"])
    assert configured == [("openware-sandbox", work)]
