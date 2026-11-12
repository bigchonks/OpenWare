"""A restarted miner continues from its best push, the agent's own check is reused, a check left
running by a stopped agent is stopped, and missing Anthropic credentials are a clear error."""

import subprocess
import sys
from collections.abc import Callable
from concurrent.futures import Future
from pathlib import Path

import anthropic
import pytest
from agent_fixture import git

from suite_agent_miner.agents import CLI_ENV, agent_factory, provider
from suite_agent_miner.checking import Prepared, WorkTree, stop_earlier_check
from suite_agent_miner.config import ApiSettings, Config, ConfigError, with_agent
from suite_agent_miner.providers.anthropic import AnthropicProvider
from suite_agent_miner.repo import has_commit
from suite_agent_miner.tools import RepoTools
from suite_agent_miner.turns import ModelError
from suite_agent_miner.workflow import AgentJob, Attempt, Miner, Pushed, RoundInfo
from suite_harness.local.base import BaseResults
from suite_harness.local.check import CheckReport
from suite_shared.devsim import DevsimSettings
from suite_shared.projects import load_project
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import load_spec

ROOT = find_root(Path(__file__))
INFO = RoundInfo(3, "pdf-toolkit", "b" * 40, None, 1e9)  # type: ignore[arg-type]


def test_the_best_push_of_a_round_is_remembered(clone: Path) -> None:
    Pushed("c1", 30.0).write(clone, INFO, "pdf-toolkit")
    assert Pushed.read(clone, INFO, "pdf-toolkit") == Pushed("c1", 30.0)
    assert Pushed.read(clone, RoundInfo(4, "pdf-toolkit", "b" * 40, None, 0), "pdf-toolkit") is None  # type: ignore[arg-type]
    assert Pushed.read(clone, INFO, "other") is None
    assert has_commit(clone, git(clone, "rev-parse", "HEAD").strip())
    assert not has_commit(clone, "0" * 40)


class CachedChecker:
    check_seconds = 60.0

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
        DevsimSettings(("pdf-toolkit",), 60, {"tests": 1}, 5), "tests/acceptance/pdf-toolkit",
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
        [sys.executable, "-c", code, "suite_agent_miner", "check"], stdout=subprocess.PIPE
    )
    assert leftover.stdout is not None and leftover.stdout.readline().strip() == b"ready"
    (tmp_path / "check.pid").write_text(str(leftover.pid))
    stop_earlier_check(tmp_path / "check.pid")
    assert leftover.wait(timeout=10) == 3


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
