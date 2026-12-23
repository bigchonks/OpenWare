"""CLI mode with a fake agent: the prompt by file or standard input, the clone as the working
directory, and the deadline."""

import math
import os
import sys
import threading
import time
from pathlib import Path

import pytest

from openware_agent_miner import cli_agent
from openware_agent_miner.agents import with_choices
from openware_agent_miner.cli_agent import STOPPED, CliAgent, command_line
from openware_agent_miner.config import CLAUDE

FAKE = """
import json, pathlib, subprocess, sys, time
prompt = pathlib.Path(sys.argv[1]).read_text() if len(sys.argv) > 1 else sys.stdin.read()
if "sleep" in prompt:
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    time.sleep(60)
out = pathlib.Path("tools/pdf-toolkit/src/agent.txt")
out.write_text(prompt.splitlines()[-1] + "|" + str(pathlib.Path.cwd().resolve()))
print("agent done")
print(json.dumps({"type": "assistant", "message": {"content": [
    {"type": "tool_use", "name": "Bash", "input": {"command": "pnpm test"}}]}}))
"""


def fake(tmp_path: Path) -> str:
    script = tmp_path / "fake_agent.py"
    script.write_text(FAKE)
    return str(script)


def test_command_line_fills_in_the_prompt_file() -> None:
    path = Path("repo/.agent-miner/prompt.md")
    assert command_line(("claude", "-p"), path) == (["claude", "-p"], True)
    argv, use_stdin = command_line(("codex", "exec", "Do what {prompt_file} says"), path)
    assert argv == ["codex", "exec", f"Do what {path} says"] and not use_stdin


def test_prompt_on_stdin_then_as_a_file(clone: Path, tmp_path: Path) -> None:
    log = tmp_path / "agent.log"
    agent = CliAgent((sys.executable, fake(tmp_path)), clone, log, dict(os.environ), echo=False)
    run = agent.work("task\nfirst line", None, time.monotonic() + 60)
    assert run.note == "The agent exited with code 0"
    output = clone / "tools/pdf-toolkit/src/agent.txt"
    assert output.read_text() == f"first line|{clone.resolve()}"
    text = log.read_text()
    assert "--- Agent run started at " in text
    assert "agent done\n> Bash: pnpm test\n" in text
    with_file = CliAgent(
        (sys.executable, fake(tmp_path), "{prompt_file}"), clone, log, dict(os.environ), echo=False
    )
    with_file.work("task", "fix: lint failed", time.monotonic() + 60)
    assert output.read_text().startswith("fix: lint failed|")
    assert (clone / ".agent-miner/prompt.md").read_text() == "task\n\nfix: lint failed"


def test_the_agent_is_stopped_at_the_deadline(clone: Path, tmp_path: Path) -> None:
    agent = CliAgent(
        (sys.executable, fake(tmp_path)), clone, tmp_path / "a.log", dict(os.environ), echo=False
    )
    started = time.monotonic()
    run = agent.work("please sleep", None, started + 2)
    assert run.note == "The agent was stopped at the deadline"
    assert time.monotonic() - started < 15


def test_missing_program_and_no_time(clone: Path, tmp_path: Path) -> None:
    missing = CliAgent(
        ("no-such-agent-xyz",), clone, tmp_path / "a.log", dict(os.environ), echo=False
    )
    assert "not installed" in missing.work("task", None, time.monotonic() + 60).note
    assert missing.work("task", None, time.monotonic()).note == "No time is left for the agent"


def test_the_page_stops_a_running_agent_at_once(clone: Path, tmp_path: Path) -> None:
    agent = CliAgent(
        (sys.executable, fake(tmp_path)), clone, tmp_path / "a.log", dict(os.environ), echo=False
    )
    started = time.monotonic()
    threading.Timer(1.0, agent.stop).start()
    assert agent.work("please sleep", None, started + 60).note == STOPPED
    assert time.monotonic() - started < 15
    agent.stop()
    assert agent.work("task", None, time.monotonic() + 60).note == STOPPED, "a stop before a run"
    assert agent.work("task", None, time.monotonic() + 60).note == "The agent exited with code 0"


def test_claude_code_gets_the_chosen_model_and_effort() -> None:
    assert with_choices(CLAUDE, "opus", "max")[-4:] == ("--model", "opus", "--effort", "max")
    earlier = (*CLAUDE, "--model", "x", "--effort=low")
    assert with_choices(earlier, "sonnet", None) == (*CLAUDE, "--effort=low", "--model", "sonnet")
    assert with_choices(("C:/bin/claude.exe", "-p"), None, "high") == (
        "C:/bin/claude.exe",
        "-p",
        "--effort",
        "high",
    )
    assert with_choices(("codex", "exec"), "opus", "max") == ("codex", "exec")


FAILS_ONCE = """
import pathlib, sys
seen = pathlib.Path("seen")
count = int(seen.read_text()) + 1 if seen.exists() else 1
seen.write_text(str(count))
sys.exit(1 if count == 1 else 0)
"""


def test_a_failed_command_runs_again_after_a_wait_when_asked(
    clone: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cli_agent, "RETRY_SECONDS", (0,))
    log, env = tmp_path / "a.log", dict(os.environ)
    command = (sys.executable, "-c", FAILS_ONCE)
    once = CliAgent(command, clone, log, env, echo=False)
    assert once.work("task", None, math.inf).note == "The agent exited with code 1"
    (clone / "seen").unlink()
    again = CliAgent(command, clone, log, env, echo=False, retry=True)
    assert again.work("task", None, math.inf).note == "The agent exited with code 0"
    assert "exited with code 1; running it again" in log.read_text()


def test_a_wait_after_a_failure_ends_with_a_stop_and_never_passes_the_deadline(
    clone: Path, tmp_path: Path
) -> None:
    command = (sys.executable, "-c", "raise SystemExit(1)")
    agent = CliAgent(command, clone, tmp_path / "a.log", dict(os.environ), echo=False, retry=True)
    note = agent.work("task", None, time.monotonic() + 30).note
    assert note == "The agent exited with code 1"
    threading.Timer(2, agent.stop).start()
    started = time.monotonic()
    assert agent.work("task", None, math.inf).note == cli_agent.STOPPED
    assert time.monotonic() - started < 15
