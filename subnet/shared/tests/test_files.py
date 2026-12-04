from pathlib import Path

import pytest

from openware_shared.files import write_atomic


def test_replaces_the_file_and_leaves_nothing_else(tmp_path: Path) -> None:
    path = tmp_path / "state.json"
    write_atomic(path, '{"round": 1}')
    write_atomic(path, '{"round": 2}\n')
    assert path.read_bytes() == b'{"round": 2}\n'
    assert [p.name for p in tmp_path.iterdir()] == ["state.json"]


def test_a_write_that_fails_keeps_the_old_contents(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "state.json"
    write_atomic(path, "old")

    def killed(_descriptor: int) -> None:
        raise OSError("power loss")

    monkeypatch.setattr("openware_shared.files.os.fsync", killed)
    with pytest.raises(OSError, match="power loss"):
        write_atomic(path, "new")
    assert path.read_text() == "old"
    assert [p.name for p in tmp_path.iterdir()] == ["state.json"]
