import os
from pathlib import Path

import pytest

from openware_harness.local_env import load_local_env, parse_env


def test_parses_values_comments_quotes_and_export() -> None:
    text = '# model\nOPENWARE_MODEL="pinned-model"\nexport OPENWARE_MODEL_URL=https://example.com/v1\n\nEMPTY=\nnot a line\n'
    assert parse_env(text) == {
        "OPENWARE_MODEL": "pinned-model",
        "OPENWARE_MODEL_URL": "https://example.com/v1",
        "EMPTY": "",
    }


def test_shell_variables_win_over_the_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / ".env.local"
    path.write_text("OPENWARE_TEST_A=file\nOPENWARE_TEST_B=file\n")
    monkeypatch.setenv("OPENWARE_TEST_A", "shell")
    monkeypatch.delenv("OPENWARE_TEST_B", raising=False)
    load_local_env(path)
    assert (os.environ["OPENWARE_TEST_A"], os.environ["OPENWARE_TEST_B"]) == ("shell", "file")
    monkeypatch.delenv("OPENWARE_TEST_B")


def test_a_missing_file_changes_nothing(tmp_path: Path) -> None:
    load_local_env(tmp_path / "absent")
