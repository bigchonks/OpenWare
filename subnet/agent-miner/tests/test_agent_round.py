"""A round against a real sim server on port 4180, with a fake CLI agent and a scripted check:
the fix loop, undoing changes outside the tool directory, the push to the miner's own ref, and
going on to the next feature after each push.
The real check needs builds and browsers; the -m devsim end-to-end test runs it."""

import os
import sys
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import uvicorn

from devsim.tests.sim_fixture import git as owner_git
from devsim.tests.sim_fixture import owner_tree
from suite_agent_miner.checking import Prepared
from suite_agent_miner.cli_agent import CliAgent
from suite_agent_miner.client import SimClient
from suite_agent_miner.config import Config
from suite_agent_miner.loop import AgentRun
from suite_agent_miner.repo import configure, git
from suite_agent_miner.workflow import Agent, Miner, RoundInfo
from suite_devsim import gitrepo
from suite_devsim.api import AppContext, create_app
from suite_devsim.auth import Auth, issue_miner_token, write_owner_token
from suite_devsim.settings import Settings
from suite_devsim.store import Store
from suite_devsim.worker import Operations
from suite_harness.local.base import BaseResults, ProjectRun
from suite_harness.local.check import CheckReport
from suite_harness.local.serve import port_in_use

PORT = 4180
FAKE_AGENT = """
import pathlib, sys
prompt = sys.stdin.read()
with open(".agent-miner/prompts.log", "a") as log:
    log.write(prompt + "\\n=====\\n")
src = pathlib.Path("tools/pdf-toolkit/src")
src.mkdir(parents=True, exist_ok=True)
if "## Next" in prompt:
    (src / "next.ts").write_text("export const next = 2;\\n")
elif "Check result" in prompt:
    (src / "fixed.ts").write_text("export const fixed = true;\\n")
else:
    (src / "feature.ts").write_text("export const feature = 1;\\n")
    pathlib.Path("stray.txt").write_text("outside the tool directory")
"""


def report(passed: bool, value: float = 2.5) -> CheckReport:
    """A passing report has pdf.merge.output newly passing and completes pdf.merge."""
    error = None if passed else {"code": "MINER_LINT", "message": "lint failed:\nformat feature.ts"}
    score = {
        "features": [{"id": "pdf.merge", "value": value}],
        "bugs": [],
        "raw_value": value,
        "components": {},
        "quality": 1.0,
        "value": value,
        "score": 0.4,
        "changed_lines": 2,
    }
    row = {"spec_id": "pdf.merge.output", "candidate": "passed", "base": "failed"}
    return CheckReport({
        "status": "passed" if passed else "failed", "project": "pdf-toolkit", "base_commit": "0" * 40,
        "gates": [{"name": "lint", "status": "passed" if passed else "failed", "seconds": 1.0,
                   **({} if passed else {"message": error["message"]})}],  # type: ignore[index]
        "error": error, "tests": [row] if passed else [], "score": score if passed else None,
    })  # fmt: skip


class ScriptedChecker:
    """Only the first check fails. A passing check is worth 2.5 for each file the patch adds under
    the tool's src/, so more work is worth more. Every check records its patch."""

    check_seconds = 1.0

    def __init__(self) -> None:
        self.patches: list[str] = []
        self.checks = 0

    def sync(self) -> None:
        pass

    def prune(self, keep: str) -> None:
        pass

    def results(self, project: str, commit: str) -> BaseResults:
        key = ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.output", "chromium")
        return BaseResults(commit, {}, {project: ProjectRun({key: "failed"}, [])})

    def base_tree(self, commit: str, results: BaseResults) -> Path:
        return Path()

    def check(self, prepared: Prepared, base_tree: Path, patch: str) -> CheckReport:
        self.patches.append(patch)
        self.checks += 1
        return report(self.checks > 1, 2.5 * patch.count("+++ b/tools/pdf-toolkit/src/"))

    def cached(self, prepared: Prepared, patch: str) -> CheckReport | None:
        return None


@pytest.fixture
def sim(tmp_path: Path) -> Iterator[tuple[Settings, Store]]:
    if port_in_use(PORT):
        pytest.skip(f"port {PORT} is in use")
    work = owner_tree(tmp_path / "work")
    owner_git(work, "init", "-q", "-b", "staging")
    owner_git(work, "add", "-A")
    owner_git(work, "commit", "-q", "-m", "owner files")
    settings = Settings(data=tmp_path / "data", source=work, release_api=None, port=PORT)
    gitrepo.create(settings.repo, work, 512 * 16)
    write_owner_token(settings.owner_token_file)
    store = Store(settings.db)
    store.open_round(
        1,
        gitrepo.head(settings.repo, "staging"),
        "2026-01-01T00:00:00+00:00",
        "2999-01-01T00:00:00+00:00",
    )
    context = AppContext(
        settings, store, Auth(store, settings.owner_token_file), Operations(settings, store)
    )
    server = uvicorn.Server(
        uvicorn.Config(create_app(context), host="127.0.0.1", port=PORT, log_level="warning")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.05)
    yield settings, store
    server.should_exit = True
    thread.join(timeout=10)


def test_a_round_fixes_and_pushes_only_the_tool_directory(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, store = sim
    token = issue_miner_token(store, "pc")
    config = Config(
        server=f"http://127.0.0.1:{PORT}",
        name="pc",
        repo=tmp_path / "clone",
        token=token,
        cache=tmp_path / "cache",
    )
    header = f"http.extraHeader=Authorization: Bearer {token}"
    git(tmp_path, "-c", header, "clone", "-q", "--branch", "staging", config.git_url, "clone")
    configure(config.repo, config.git_url, token)
    script = tmp_path / "fake_agent.py"
    script.write_text(FAKE_AGENT)
    checker, said = ScriptedChecker(), []

    def make_agent(tool_dir: str, run_checks: Any) -> Agent:
        return CliAgent(
            (sys.executable, str(script)),
            config.repo,
            tmp_path / "agent.log",
            dict(os.environ),
            echo=False,
        )

    miner = Miner(
        repo=config.repo, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=2,
        time_budget=None, checker=checker, make_agent=make_agent, check_hint="run the check", say=said.append,
    )  # fmt: skip
    client = SimClient(config.server, token)
    [outcome] = miner.run_round(client.current_round())
    assert outcome.note == "The agent added nothing after its last push; the last push stands"
    assert outcome.value == 7.5, said
    assert said.count("Going on to the next feature") == 2
    assert len(checker.patches) == 3 and all("stray.txt" not in p for p in checker.patches)
    assert "fixed.ts" in checker.patches[1] and "next.ts" in checker.patches[2]
    prompts = (config.repo / ".agent-miner/prompts.log").read_text().split("\n=====\n")[:-1]
    assert len(prompts) == 4
    fix, first_next, second_next = prompts[1], prompts[2], prompts[3]
    assert "Error MINER_LINT" in fix and "stray.txt" in fix and "- [open] pdf.merge.output" in fix
    assert (
        "## Next" in first_next
        and "worth 5.00" in first_next
        and "completes\npdf.merge" in first_next
    )
    assert "- [met] pdf.merge.output" in first_next, "pushed work counts as met in the next task"
    assert "worth 7.50" in second_next
    [ref] = gitrepo.miner_refs(settings.repo)
    assert (ref.miner, ref.project, ref.commit) == ("pc", "pdf-toolkit", outcome.pushed)
    base = gitrepo.head(settings.repo, "staging")
    changed = git(config.repo, "diff", "--name-only", base, ref.commit).split()
    assert changed == [f"tools/pdf-toolkit/src/{name}.ts" for name in ("feature", "fixed", "next")]
    assert not (config.repo / "stray.txt").exists()
    assert store.push_time("pc", "pdf-toolkit", ref.commit) is not None
    checker.patches.clear()
    [again] = miner.run_round(client.current_round())
    assert "Continuing from the value 7.50 pushed earlier this round" in said
    assert "next.ts" in checker.patches[0], "the restart starts from the pushed commit"
    assert again.pushed == outcome.pushed and again.value == 7.5
    assert again.note == "The agent added nothing after its last push; the last push stands"
    assert gitrepo.miner_refs(settings.repo)[0].commit == outcome.pushed


class TimedAgent:
    """Completes a feature at once; on the next one it works until its deadline."""

    def __init__(self, repo: Path, clock: list[float]) -> None:
        self.repo, self.clock = repo, clock

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        src = self.repo / "tools/pdf-toolkit/src"
        src.mkdir(parents=True, exist_ok=True)
        if fix and "## Next" in fix:
            (src / "unfinished.ts").write_text("export const unfinished = 1;\n")
            self.clock[0] = deadline
            return AgentRun("", "Stopped at the deadline")
        (src / "feature.ts").write_text("export const feature = 1;\n")
        return AgentRun("", "The agent finished")


def test_work_cut_off_by_the_deadline_leaves_the_last_push(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, store = sim
    token = issue_miner_token(store, "pc")
    server = f"http://127.0.0.1:{PORT}"
    clone = tmp_path / "clone"
    url = Config(server, "pc", clone).git_url
    git(tmp_path, "-c", f"http.extraHeader=Authorization: Bearer {token}", "clone", "-q",
        "--branch", "staging", url, "clone")  # fmt: skip
    configure(clone, url, token)
    checker, clock = ScriptedChecker(), [1000.0]
    checker.checks = 1
    miner = Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=2,
        time_budget=None, checker=checker, make_agent=lambda *_: TimedAgent(clone, clock),
        check_hint="run the check", clock=lambda: clock[0], say=lambda _m: None,
    )  # fmt: skip
    [outcome] = miner.run_round(SimClient(server, token).current_round())
    assert outcome.note == "No time is left for a check; the last push stands"
    assert outcome.value == 2.5 and len(checker.patches) == 1
    [ref] = gitrepo.miner_refs(settings.repo)
    changed = git(clone, "diff", "--name-only", gitrepo.head(settings.repo, "staging"), ref.commit)
    assert changed.split() == ["tools/pdf-toolkit/src/feature.ts"]


def test_rounds_that_close_too_soon_are_skipped() -> None:
    data = {"status": "open", "number": 4, "base_commit": "b" * 40,
            "now": "2026-11-06T12:00:00+00:00", "closes_at": "2026-11-06T12:02:00+00:00"}  # fmt: skip
    info = RoundInfo.parse(data, 100.0)
    assert info is not None and info.deadline == 220.0
    assert info.at(160.0).isoformat() == "2026-11-06T12:01:00+00:00"
    assert RoundInfo.parse({"status": "evaluating"}, 0.0) is None
    miner = Miner(
        repo=Path(), name="pc", projects=("pdf-toolkit",), push_margin=120, max_fix_rounds=1,
        time_budget=None, checker=ScriptedChecker(), make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", clock=lambda: 100.0, say=lambda _m: None,
    )  # fmt: skip
    [outcome] = miner.run_round(data)
    assert outcome.pushed is None and outcome.note == "The round closes too soon"
