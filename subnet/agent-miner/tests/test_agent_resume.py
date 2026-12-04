"""A restarted miner continues from its best push, the agent's own check is reused, a check left
running by a stopped agent is stopped, and missing Anthropic credentials are a clear error."""

import errno
import io
import os
import subprocess
import sys
from collections.abc import Callable
from concurrent.futures import Future
from pathlib import Path
from types import SimpleNamespace
from typing import cast

import anthropic
import pytest
from agent_fixture import git

from openware_agent_miner import files
from openware_agent_miner.agents import CLI_ENV, agent_factory, provider
from openware_agent_miner.checking import (
    LocalChecker,
    Prepared,
    WorkTree,
    read_state,
    stop_earlier_check,
    write_state,
)
from openware_agent_miner.client import SimClient
from openware_agent_miner.config import ApiSettings, Config, ConfigError, with_agent
from openware_agent_miner.files import write_whole
from openware_agent_miner.providers.anthropic import AnthropicProvider
from openware_agent_miner.repo import has_commit
from openware_agent_miner.tools import RepoTools
from openware_agent_miner.turns import ModelError
from openware_agent_miner.workflow import AgentJob, Attempt, Miner, Pushed, RoundInfo
from openware_harness.local.base import BaseResults
from openware_harness.local.check import CheckReport
from openware_shared.devsim import DevsimSettings
from openware_shared.projects import load_project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.spec import load_spec

ROOT = find_root(Path(__file__))


def test_the_best_push_on_a_base_is_remembered_through_its_rounds(clone: Path) -> None:
    Pushed("c1", 30.0).write(clone, "b" * 40, "pdf-toolkit")
    assert Pushed.read(clone, "b" * 40, "pdf-toolkit") == Pushed("c1", 30.0)
    assert Pushed.read(clone, "c" * 40, "pdf-toolkit") is None, "a newer base starts at zero"
    assert Pushed.read(clone, "b" * 40, "other") is None
    assert has_commit(clone, git(clone, "rev-parse", "HEAD").strip())
    assert not has_commit(clone, "0" * 40)


class CachedChecker:
    def check_seconds(self, project: str) -> float:
        return 60.0

    def __init__(self, report: CheckReport) -> None:
        self.report, self.checked = report, 0

    def cached(self, prepared: Prepared, patch: str) -> CheckReport | None:
        return self.report if "feature.ts" in patch else None

    def check(
        self,
        prepared: Prepared,
        base_tree: Path,
        patch: str,
        tree: WorkTree,
        waiting: Callable[[], None] | None = None,
        abandon: Callable[[], bool] | None = None,
    ) -> CheckReport:
        self.checked += 1
        return self.report


def test_the_agents_own_check_of_the_same_change_is_reused(clone: Path) -> None:
    base = git(clone, "rev-parse", "HEAD").strip()
    (clone / "tools/pdf-toolkit/src/feature.ts").write_text("export const a = 1;\n")
    report = CheckReport({"status": "passed", "score": {"value": 4.0}, "error": None})
    checker, said = CachedChecker(report), []
    miner = Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=checker, make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", say=said.append,
    )  # fmt: skip
    prepared = Prepared(
        base, BaseResults(base, {}, {}), load_project(ROOT, "pdf-toolkit"),
        load_spec(ROOT, "pdf-toolkit"), load_scoring(ROOT),
        DevsimSettings(("pdf-toolkit",), 60, {"complexity": 1}, 5), "tests/acceptance/pdf-toolkit",
    )  # fmt: skip
    tree: Future[Path] = Future()
    tree.set_result(clone)
    info = RoundInfo(3, "pdf-toolkit", base, None, 1e9)  # type: ignore[arg-type]
    assert Attempt(miner, info, prepared, tree, WorkTree(clone, (4173, 4174))).check() is report
    assert checker.checked == 0 and "Using the agent's own check" in said[0]


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX signals")
def test_a_check_left_running_by_a_stopped_agent_is_stopped(tmp_path: Path) -> None:
    code = (
        "import signal, sys, time\n"
        "signal.signal(signal.SIGTERM, lambda *_: sys.exit(3))\n"
        "print('ready', flush=True)\n"
        "time.sleep(60)\n"
    )
    leftover = subprocess.Popen(
        [sys.executable, "-c", code, "openware_agent_miner", "check"], stdout=subprocess.PIPE
    )
    assert leftover.stdout is not None and leftover.stdout.readline().strip() == b"ready"
    (tmp_path / "check.pid").write_text(str(leftover.pid))
    stop_earlier_check(tmp_path / "check.pid")
    assert leftover.wait(timeout=10) == 3


@pytest.mark.parametrize(
    ("command", "owner"),
    [("run", ""), ("round", ""), ("check", " miner")],
    ids=["the miner", "one round", "a pid the running miner has again"],
)
def test_a_check_never_stops_the_miner(tmp_path: Path, command: str, owner: str) -> None:
    code = "import time\nprint('ready', flush=True)\ntime.sleep(60)\n"
    miner = subprocess.Popen(
        [sys.executable, "-c", code, "agent-miner", command], stdout=subprocess.PIPE
    )
    try:
        assert miner.stdout is not None and miner.stdout.readline().strip() == b"ready"
        (tmp_path / "check.pid").write_text(f"{miner.pid}{owner}")
        stop_earlier_check(tmp_path / "check.pid")
        assert miner.poll() is None
    finally:
        miner.kill()
        miner.wait(timeout=10)


def test_the_miners_own_check_is_marked_and_the_check_command_is_not(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = Config("http://s", "pc", tmp_path, cache=tmp_path / "cache")
    pid_file = config.cache / "work/pdf-toolkit/check.pid"
    written: list[str] = []
    monkeypatch.setattr(
        LocalChecker, "_check", lambda *_: written.append(pid_file.read_text()) or CheckReport({})
    )
    prepared = cast(Prepared, SimpleNamespace(project=SimpleNamespace(id="pdf-toolkit")))
    tree = WorkTree(tmp_path, (4173, 4174))
    for standalone in (False, True):
        checker = LocalChecker(config, SimClient("http://s", "t"), standalone=standalone)
        checker.check(prepared, tmp_path, "", tree)
    assert written == [f"{os.getpid()} miner", str(os.getpid())]
    assert not pid_file.exists()


def test_anthropic_without_a_key_is_a_clear_error(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(ConfigError, match="Put ANTHROPIC_API_KEY=<key> in"):
        provider(ApiSettings(), [], tmp_path)
    keyless = AnthropicProvider(anthropic.Anthropic(base_url="http://127.0.0.1:9"), "m", "s", [])
    with pytest.raises(ModelError, match="Set ANTHROPIC_API_KEY"):
        keyless.send([], "hello", 30)


def test_cli_agents_get_long_shell_timeouts_and_api_agents_a_test_runner(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("BASH_DEFAULT_TIMEOUT_MS", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    (tmp_path / ".env").write_text("ANTHROPIC_API_KEY=sk-file\n")
    config = Config("http://s", "pc", tmp_path, cache=tmp_path / "cache")
    copy = WorkTree(tmp_path / "copy", (4175, 4176))
    job = AgentJob("pdf-toolkit", "tools/pdf-toolkit", copy, str, "sonnet", "max")
    cli = agent_factory(config, tmp_path / "c.yaml", echo=False)(job)
    assert (cli.repo, cli.log) == (copy.path, config.agent_log("pdf-toolkit"))  # type: ignore[attr-defined]
    assert cli.command[-4:] == ("--model", "sonnet", "--effort", "max")  # type: ignore[attr-defined]
    assert cli.env["BASH_DEFAULT_TIMEOUT_MS"] == CLI_ENV["BASH_DEFAULT_TIMEOUT_MS"]  # type: ignore[attr-defined]
    # A key in .env would make Claude Code bill the API instead of the signed-in plan.
    assert "ANTHROPIC_API_KEY" not in cli.env  # type: ignore[attr-defined]
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    api = with_agent(config, "openai", "m", "http://127.0.0.1:9/v1")
    agent = agent_factory(api, tmp_path / "c.yaml")(job)
    tools: RepoTools = agent.tools  # type: ignore[attr-defined]
    assert tools.repo == copy.path
    assert "run_tests" in {spec.name for spec in tools.specs()}
    assert tools.call("run_tests", {"files": []}, 1e12).is_error
    assert tools.hidden >= {"OPENWARE_DEVSIM_TOKEN", "OPENAI_API_KEY", "ANTHROPIC_AUTH_TOKEN"}
    monkeypatch.setenv("ANTHROPIC_API_KEY", "k")
    slow = AgentJob("pdf-toolkit", "tools/pdf-toolkit", copy, str, check_seconds=900.0)
    claude = agent_factory(with_agent(config, "anthropic"), tmp_path / "c.yaml")(slow)
    assert claude.provider.params["cache_control"]["ttl"] == "1h"  # type: ignore[attr-defined]


def test_each_project_keeps_its_own_check_time(tmp_path: Path) -> None:
    config = Config("http://s", "pc", tmp_path, cache=tmp_path / "cache")
    checker = LocalChecker(config, SimClient("http://s", "t"))
    write_state(config.cache, check_seconds=1500)
    assert checker.check_seconds("audio-editor") == 600, "one time for every project is not used"
    write_state(config.cache, check_seconds={"audio-editor": 1500})
    assert checker.check_seconds("audio-editor") == 1500
    assert checker.check_seconds("pdf-toolkit") == 600


@pytest.mark.parametrize("left", ["", '{"check_seconds": {"pdf-toolk', "[1, 2]"])
def test_a_state_file_cut_short_holds_nothing_and_the_next_write_repairs_it(
    tmp_path: Path, left: str
) -> None:
    config = Config("http://s", "pc", tmp_path, cache=tmp_path / "cache")
    config.cache.mkdir()
    (config.cache / "state.json").write_text(left)
    checker = LocalChecker(config, SimClient("http://s", "t"))
    assert checker.check_seconds("pdf-toolkit") == 600
    write_state(config.cache, check_seconds={"pdf-toolkit": 240})
    assert checker.check_seconds("pdf-toolkit") == 240
    assert read_state(config.cache) == {"check_seconds": {"pdf-toolkit": 240}}


def test_a_file_is_replaced_whole_or_not_at_all(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "folder" / "state.json"
    write_whole(path, "first")
    write_whole(path, "second")
    assert path.read_text() == "second" and [p.name for p in path.parent.iterdir()] == [path.name]
    if sys.platform != "win32":
        assert path.stat().st_mode & 0o777 == 0o600

    class FullDisk(io.StringIO):
        def write(self, _text: str) -> int:
            raise OSError(errno.ENOSPC, "No space left on device")

    def fdopen(handle: int, *_args: object, **_options: object) -> FullDisk:
        os.close(handle)
        return FullDisk()

    monkeypatch.setattr(files.os, "fdopen", fdopen)
    with pytest.raises(OSError, match="No space left"):
        write_whole(path, "third")
    assert path.read_text() == "second" and [p.name for p in path.parent.iterdir()] == [path.name]


def test_task_records_are_kept_for_the_newest_runs_whatever_their_round_numbers(
    tmp_path: Path,
) -> None:
    records = tmp_path / "runs"
    miner = Miner(
        repo=tmp_path, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=CachedChecker(CheckReport({})), make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", records=records,
    )  # fmt: skip
    for age, number in enumerate(("1", "2", "315", "316")):
        folder = records / "pdf-toolkit" / number
        folder.mkdir(parents=True)
        os.utime(folder, (1e9 - age * 100, 1e9 - age * 100))
    miner._keep_records("pdf-toolkit", 3)
    kept = sorted(p.name for p in (records / "pdf-toolkit").iterdir())
    assert kept == ["1", "2"], "rounds numbered within each project start again from 1"
