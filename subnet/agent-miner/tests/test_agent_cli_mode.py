"""CLI mode with a fake agent: the prompt by file or standard input, the clone as the working
directory, and the deadline."""

import os
import sys
import time
from pathlib import Path

from suite_agent_miner.cli_agent import CliAgent, command_line

FAKE = """
import pathlib, subprocess, sys, time
prompt = pathlib.Path(sys.argv[1]).read_text() if len(sys.argv) > 1 else sys.stdin.read()
if "sleep" in prompt:
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    time.sleep(60)
out = pathlib.Path("tools/pdf-toolkit/src/agent.txt")
out.write_text(prompt.splitlines()[-1] + "|" + str(pathlib.Path.cwd().resolve()))
print("agent done")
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
    assert "agent done" in log.read_text()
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
