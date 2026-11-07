"""A round against a real sim server on port 4180, with a fake CLI agent and a scripted check:
the fix loop, undoing changes outside the tool directory, and the push to the miner's own ref.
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
src = pathlib.Path("tools/pdf-toolkit/src")
src.mkdir(parents=True, exist_ok=True)
if "Check result" in prompt:
    (src / "fixed.ts").write_text("export const fixed = true;\\n")
else:
    (src / "feature.ts").write_text("export const feature = 1;\\n")
    pathlib.Path("stray.txt").write_text("outside the tool directory")
"""


def report(passed: bool) -> CheckReport:
    error = None if passed else {"code": "MINER_LINT", "message": "lint failed:\nformat feature.ts"}
    score = {
        "raw_value": 2.5,
        "components": {},
        "quality": 1.0,
        "value": 2.5,
        "score": 0.4,
        "changed_lines": 2,
    }
    return CheckReport({
        "status": "passed" if passed else "failed", "project": "pdf-toolkit", "base_commit": "0" * 40,
        "gates": [{"name": "lint", "status": "passed" if passed else "failed", "seconds": 1.0,
                   **({} if passed else {"message": error["message"]})}],  # type: ignore[index]
        "error": error, "tests": [], "score": score if passed else None,
    })  # fmt: skip


class ScriptedChecker:
    """The second check passes; every check records the patch it was given."""

    check_seconds = 1.0

    def __init__(self) -> None:
        self.patches: list[str] = []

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
        return report(passed=len(self.patches) > 1)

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
    assert outcome.note == "The check passed" and outcome.value == 2.5, said
    assert len(checker.patches) == 2 and all("stray.txt" not in p for p in checker.patches)
    assert "fixed.ts" in checker.patches[1]
    prompt = (config.repo / ".agent-miner/prompt.md").read_text()
    assert (
        "Error MINER_LINT" in prompt
        and "stray.txt" in prompt
        and "- [open] pdf.merge.output" in prompt
    )
    [ref] = gitrepo.miner_refs(settings.repo)
    assert (ref.miner, ref.project, ref.commit) == ("pc", "pdf-toolkit", outcome.pushed)
    base = gitrepo.head(settings.repo, "staging")
    changed = git(config.repo, "diff", "--name-only", base, ref.commit).split()
    assert changed == ["tools/pdf-toolkit/src/feature.ts", "tools/pdf-toolkit/src/fixed.ts"]
    assert not (config.repo / "stray.txt").exists()
    assert store.push_time("pc", "pdf-toolkit", ref.commit) is not None
    checker.patches.clear()
    [again] = miner.run_round(client.current_round())
    assert "Continuing from the value 2.50 pushed earlier this round" in said
    assert "fixed.ts" in checker.patches[0], "the restart starts from the pushed commit"
    assert again.pushed == outcome.pushed and again.value == 2.5
    assert gitrepo.miner_refs(settings.repo)[0].commit == outcome.pushed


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
