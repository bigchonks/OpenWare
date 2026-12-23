from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from openware_agent_miner import checking
from openware_agent_miner.checking import WorkTree, run_files
from openware_agent_miner.config import Config
from openware_harness.local.browser import OpenwareResult

ROOT = Path(__file__).resolve().parents[3]
TOOL = "tools/pdf-toolkit"


def test_browser_tests_run_alone_with_the_owners_own_time_limits(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for folder in ("product", "schemas"):
        (tmp_path / folder).symlink_to(ROOT / folder)
    spec = f"{TOOL}/tests/e2e/workspace/workspace.spec.ts"
    (tmp_path / spec).parent.mkdir(parents=True)
    (tmp_path / spec).write_text("")
    ran: list[list[str]] = []

    def run(
        _serve: Path, _tests: Path, files: list[str], *_: Any, **options: Any
    ) -> OpenwareResult:
        assert options["timeout"] > 0
        ran.append(files)
        return OpenwareResult({(files[0], "opens", "chromium"): "passed"}, [], {})

    monkeypatch.setattr(checking, "run_command", lambda *_: SimpleNamespace(ok=True, output=""))
    monkeypatch.setattr(checking, "run_openware", run)
    config = Config("http://sim", "pc", tmp_path, cache=tmp_path / "cache")
    text = run_files(config, WorkTree(tmp_path, (4173, 4174)), TOOL, [spec])
    assert ran == [[spec]] and text.startswith("1 of 1 browser tests passed")
