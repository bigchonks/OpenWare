"""A round against a real sim server on port 4180, with a fake CLI agent and a scripted check:
the fix loop, undoing changes outside the tool directory, the push to the miner's own ref, going on
to the next feature after each push, and work that goes on through later rounds.
The real check needs builds and browsers; the -m devsim end-to-end test runs it."""

import math
import os
import sys
import threading
import time
from collections.abc import Callable, Collection, Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
import uvicorn

from devsim.tests.sim_fixture import git as owner_git
from devsim.tests.sim_fixture import owner_tree
from suite_agent_miner.checking import Prepared, WorkTree
from suite_agent_miner.cli_agent import CliAgent
from suite_agent_miner.client import SimClient
from suite_agent_miner.config import Config, ProjectSettings, TaskSettings
from suite_agent_miner.loop import AgentRun
from suite_agent_miner.repo import changed_paths, configure, git
from suite_agent_miner.workflow import (
    Agent,
    AgentJob,
    Miner,
    Outcome,
    RoundInfo,
    open_rounds,
    write_round_file,
)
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

    def __init__(self) -> None:
        self.patches: list[str] = []
        self.checks = 0

    def check_seconds(self, project: str) -> float:
        return 1.0

    def sync(self, tree: Path, projects: tuple[str, ...]) -> None:
        pass

    def prune(self, keep: Collection[str]) -> None:
        pass

    def results(self, project: str, commit: str, ports: tuple[int, int]) -> BaseResults:
        key = ("tests/acceptance/pdf-toolkit/merge.spec.ts", "pdf.merge.output", "chromium")
        return BaseResults(commit, {}, {project: ProjectRun({key: "failed"}, [])})

    def base_tree(self, commit: str, project: str, results: BaseResults) -> Path:
        return Path()

    def check(
        self,
        prepared: Prepared,
        base_tree: Path,
        patch: str,
        tree: WorkTree,
        waiting: Callable[[], None] | None = None,
        abandon: Callable[[], bool] | None = None,
    ) -> CheckReport:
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
        "pdf-toolkit",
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

    def make_agent(job: AgentJob) -> Agent:
        return CliAgent(
            (sys.executable, str(script)),
            job.tree.path,
            tmp_path / "agent.log",
            dict(os.environ),
            echo=False,
        )

    def miner() -> Miner:
        return Miner(
            repo=config.repo, name="pc", projects=("pdf-toolkit",), push_margin=5,
            max_fix_rounds=2, time_budget=None, checker=checker, make_agent=make_agent,
            check_hint="run the check", say=said.append,
        )  # fmt: skip

    client = SimClient(config.server, token)
    [outcome] = miner().mine(client.current_round, once=True)
    assert outcome.note == "The agent added nothing after its last push; the last push stands"
    assert outcome.value == 7.5, said
    assert said.count("pdf-toolkit: Going on to the next feature") == 2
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
    [again] = miner().mine(client.current_round, once=True)
    assert "pdf-toolkit: Continuing from the value 7.50 pushed earlier on this base" in said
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
    [outcome] = miner.mine(SimClient(server, token).current_round, once=True)
    assert outcome.note == "No time is left for a check; the last push stands"
    assert outcome.value == 2.5 and len(checker.patches) == 1
    [ref] = gitrepo.miner_refs(settings.repo)
    changed = git(clone, "diff", "--name-only", gitrepo.head(settings.repo, "staging"), ref.commit)
    assert changed.split() == ["tools/pdf-toolkit/src/feature.ts"]


def test_rounds_that_close_too_soon_are_skipped() -> None:
    row = {
        "status": "open",
        "number": 4,
        "base_commit": "b" * 40,
        "closes_at": "2026-11-06T12:02:00+00:00",
    }
    data = {"now": "2026-11-06T12:00:00+00:00", "projects": {"pdf-toolkit": row}}
    [info] = open_rounds(data, 100.0).values()
    assert (info.project, info.number, info.deadline) == ("pdf-toolkit", 4, 220.0)
    assert info.at(160.0).isoformat() == "2026-11-06T12:01:00+00:00"
    assert (
        open_rounds({"now": data["now"], "projects": {"pdf-toolkit": {"status": "evaluating"}}}, 0)
        == {}
    )
    miner = Miner(
        repo=Path(), name="pc", projects=("pdf-toolkit",), push_margin=120, max_fix_rounds=1,
        time_budget=None, checker=ScriptedChecker(), make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", clock=lambda: 100.0, say=lambda _m: None,
    )  # fmt: skip
    [outcome] = miner.mine(lambda: data, once=True)
    assert outcome.pushed is None and outcome.note == "The round closes too soon"


def test_with_parallel_above_one_a_project_works_in_its_own_copy(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, store = sim
    token = issue_miner_token(store, "pc")
    server, clone = f"http://127.0.0.1:{PORT}", tmp_path / "clone"
    url = Config(server, "pc", clone).git_url
    git(tmp_path, "-c", f"http.extraHeader=Authorization: Bearer {token}", "clone", "-q",
        "--branch", "staging", url, "clone")  # fmt: skip
    configure(clone, url, token)
    head = git(clone, "rev-parse", "HEAD").strip()
    script = tmp_path / "fake_agent.py"
    script.write_text(FAKE_AGENT)
    checker, worked_in = ScriptedChecker(), []
    checker.checks = 1

    def make_agent(job: AgentJob) -> Agent:
        worked_in.append(job.tree)
        return CliAgent((sys.executable, str(script)), job.tree.path, tmp_path / "a.log",
                        dict(os.environ), echo=False)  # fmt: skip

    miner = Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=checker, make_agent=make_agent, check_hint="", parallel=2,
        copies=tmp_path / "copies", say=lambda _m: None,
    )  # fmt: skip
    [outcome] = miner.mine(SimClient(server, token).current_round, once=True)
    copy = tmp_path / "copies" / "pdf-toolkit"
    assert worked_in and all(t == WorkTree(copy, (4173, 4174)) for t in worked_in)
    assert outcome.pushed and gitrepo.miner_refs(settings.repo)[0].commit == outcome.pushed
    assert (copy / "tools/pdf-toolkit/src/feature.ts").is_file()
    assert '"ports": [4173, 4174]' in (copy / ".agent-miner/round.json").read_text()
    assert git(clone, "rev-parse", "HEAD").strip() == head and changed_paths(clone) == []
    assert outcome.pushed in (clone / ".agent-miner/pushed.json").read_text()


def _clone(sim: tuple[Settings, Store], tmp_path: Path) -> tuple[Path, SimClient]:
    _, store = sim
    token = issue_miner_token(store, "pc")
    server, clone = f"http://127.0.0.1:{PORT}", tmp_path / "clone"
    url = Config(server, "pc", clone).git_url
    git(tmp_path, "-c", f"http.extraHeader=Authorization: Bearer {token}", "clone", "-q",
        "--branch", "staging", url, "clone")  # fmt: skip
    configure(clone, url, token)
    return clone, SimClient(server, token)


class TaskAgent:
    """Writes one file per task, merge.ts or bug.ts, and records its model, effort and prompt.
    With `then`, it calls it once the file is written, as the page would, and waits to be
    stopped."""

    def __init__(self, job: AgentJob, seen: list[Any], then: Callable[[str], None] | None) -> None:
        self.job, self.seen, self.then = job, seen, then
        self.stopped = threading.Event()

    def stop(self) -> None:
        self.stopped.set()

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        name = "bug" if "Fix pdf.merge.bug-empty" in task else "merge"
        self.seen.append((self.job.model, self.job.effort, task))
        src = self.job.tree.path / "tools/pdf-toolkit/src"
        src.mkdir(parents=True, exist_ok=True)
        (src / f"{name}.ts").write_text(f"export const {name} = 1;\n")
        if self.then is None:
            return AgentRun("", "The agent finished")
        self.then(name)
        assert self.stopped.wait(10)
        return AgentRun("", "Stopped")


class TaskChecker(ScriptedChecker):
    """Passes every change. merge.ts completes pdf.merge; bug.ts fixes the bug when `bugs` is
    set. Each file is worth 2.5."""

    def __init__(self, bugs: bool = True) -> None:
        super().__init__()
        self.bugs = bugs

    def check(
        self,
        prepared: Prepared,
        base_tree: Path,
        patch: str,
        tree: WorkTree,
        waiting: Callable[[], None] | None = None,
        abandon: Callable[[], bool] | None = None,
    ) -> CheckReport:
        self.patches.append(patch)
        files = [name for name in ("merge", "bug") if f"src/{name}.ts" in patch]
        data = report(True, 2.5 * len(files)).data
        data["score"]["features"] = [{"id": "pdf.merge", "value": 2.5}] if "merge" in files else []
        bugs = self.bugs and "bug" in files
        data["score"]["bugs"] = [{"id": "pdf.merge.bug-empty", "value": 2.5}] if bugs else []
        return CheckReport(data)


def test_picked_tasks_run_in_order_with_their_own_model_and_effort(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    clone, client = _clone(sim, tmp_path)
    seen: list[Any] = []
    picks = ProjectSettings(
        tasks=("pdf.merge", "pdf.merge.bug-empty"), effort="high",
        task_settings={"pdf.merge.bug-empty": TaskSettings(model="haiku", effort="low")},
    )  # fmt: skip
    miner = Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=TaskChecker(), make_agent=lambda job: TaskAgent(job, seen, None),
        check_hint="", say=lambda _m: None, default_model="opus", records=tmp_path / "runs",
        settings={"pdf-toolkit": picks},
    )  # fmt: skip
    [outcome] = miner.mine(client.current_round, once=True)
    assert [(model, effort) for model, effort, _ in seen] == [("opus", "high"), ("haiku", "low")]
    first, second = seen[0][2], seen[1][2]
    assert "Complete pdf.merge (Merge PDFs)" in first and "## Already pushed" not in first
    assert "Fix pdf.merge.bug-empty (s) in pdf.merge" in second and "## Already pushed" in second
    assert (outcome.value, outcome.note) == (5.0, "No picked tasks are left; the last push stands")
    [(_, state)] = miner.activity.view().projects
    assert [(t.task, t.outcome, t.value) for t in state.tasks] == [
        ("pdf.merge", "Done", 2.5),
        ("pdf.merge.bug-empty", "Done", 5.0),
    ]
    kept = tmp_path / "runs/pdf-toolkit/1/2"
    assert (kept / "prompt-1.md").read_text() == second
    assert "src/bug.ts" in (kept / "diff.patch").read_text()
    assert '"value": 5.0' in (kept / "report.json").read_text()


def test_cancel_throws_the_work_away_and_wrap_up_checks_and_pushes_it(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, _ = sim
    clone, client = _clone(sim, tmp_path)
    seen: list[Any] = []

    def page(name: str) -> None:
        miner.control.request("pdf-toolkit", "cancel" if name == "merge" else "wrapup")

    miner = Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=2,
        time_budget=None, checker=TaskChecker(bugs=False),
        make_agent=lambda job: TaskAgent(job, seen, page), check_hint="", say=lambda _m: None,
        settings={"pdf-toolkit": ProjectSettings(tasks=("pdf.merge", "pdf.merge.bug-empty"))},
    )  # fmt: skip
    [outcome] = miner.mine(client.current_round, once=True)
    [(_, state)] = miner.activity.view().projects
    assert [(t.outcome, t.note) for t in state.tasks] == [
        ("Cancelled", "Cancelled from the miner's page"),
        ("Wrapped up", "Wrapped up from the miner's page, and pushed"),
    ]
    assert len(seen) == 2 and outcome.value == 2.5
    assert not (clone / "tools/pdf-toolkit/src/merge.ts").exists()
    [ref] = gitrepo.miner_refs(settings.repo)
    changed = git(clone, "diff", "--name-only", gitrepo.head(settings.repo, "staging"), ref.commit)
    assert changed.split() == ["tools/pdf-toolkit/src/bug.ts"]
    assert miner.control.pending("pdf-toolkit") is None


LATER = ("2026-01-01T01:00:00+00:00", "2999-01-01T00:00:00+00:00")


class RoundAgent:
    """Writes merge.ts for pdf.merge and bug.ts for the bug, after `between`: the test moving the
    project's rounds while the agent works."""

    def __init__(self, job: AgentJob, between: Callable[[str], None]) -> None:
        self.job, self.between = job, between
        self.deadlines: list[float] = []

    def stop(self) -> None:
        pass

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        name = "bug" if "Fix pdf.merge.bug-empty" in task else "merge"
        self.deadlines.append(deadline)
        self.between(name)
        src = self.job.tree.path / "tools/pdf-toolkit/src"
        src.mkdir(parents=True, exist_ok=True)
        (src / f"{name}.ts").write_text(f"export const {name} = 1;\n")
        return AgentRun("", "The agent finished")


class FinishedError(Exception):
    """Ends a miner's run once its project's work has ended."""


def until_done(miner: Miner, client: SimClient) -> list[Outcome]:
    outcomes: list[Outcome] = []
    miner.on_outcome = outcomes.append

    def fetch() -> dict[str, Any]:
        if outcomes:
            raise FinishedError
        return client.current_round()

    with pytest.raises(FinishedError):
        miner.mine(fetch)
    return outcomes


def wait_until(condition: Callable[[], bool]) -> None:
    deadline = time.monotonic() + 10
    while not condition():
        assert time.monotonic() < deadline, "the miner did not see the round change"
        time.sleep(0.02)


def carrying(
    clone: Path, agent: Callable[[AgentJob], Agent], tasks: tuple[str, ...], **kw: Any
) -> Miner:
    return Miner(
        repo=clone, name="pc", projects=("pdf-toolkit",), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=kw.pop("checker", TaskChecker()), make_agent=agent,
        check_hint="", poll_seconds=0.05,
        settings={"pdf-toolkit": ProjectSettings(tasks=tasks, after_tasks="stop")}, **kw,
    )  # fmt: skip


def test_work_goes_on_into_the_next_round_and_a_pass_between_rounds_goes_out_when_one_opens(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, store = sim
    clone, client = _clone(sim, tmp_path)
    base = gitrepo.head(settings.repo, "staging")
    agents: list[RoundAgent] = []
    said: list[str] = []

    def close_round(_name: str) -> None:
        store.set_round(1, "evaluating")
        wait_until(lambda: miner.open_round("pdf-toolkit") is None)

    def heard(text: str) -> None:
        said.append(text)
        if "it is pushed when the next round of pdf-toolkit opens" in text:
            store.set_round(1, "done")
            store.open_round("pdf-toolkit", base, *LATER)

    def agent(job: AgentJob) -> Agent:
        agents.append(RoundAgent(job, close_round))
        return agents[-1]

    miner = carrying(clone, agent, ("pdf.merge",), say=heard)
    [outcome] = until_done(miner, client)
    assert (outcome.value, outcome.note) == (2.5, "No picked tasks are left; the last push stands")
    assert [a.deadlines for a in agents] == [[math.inf]], "one run of work, with no deadline"
    [ref] = gitrepo.miner_refs(settings.repo)
    assert ref.commit == outcome.pushed
    assert git(clone, "diff", "--name-only", base, ref.commit).split() == [
        "tools/pdf-toolkit/src/merge.ts"
    ]
    assert "pdf-toolkit: Pushed value 2.50 to refs/heads/miners/pc/pdf-toolkit in round 2" in said
    [(_, state)] = miner.activity.view().projects
    assert (state.round, state.session, state.pushed) == (2, 1, ref.commit)


def test_after_its_push_merges_the_work_moves_onto_the_new_base_and_only_what_followed_counts(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, store = sim
    clone, client = _clone(sim, tmp_path)
    base = gitrepo.head(settings.repo, "staging")
    checker, said = TaskChecker(), []

    def merge_the_push(name: str) -> None:
        if name != "bug":
            return
        [ref] = gitrepo.miner_refs(settings.repo)
        owner_git(settings.repo, "update-ref", "refs/heads/staging", ref.commit)
        store.set_round(1, "done")
        store.open_round("pdf-toolkit", ref.commit, *LATER)
        wait_until(lambda: getattr(miner.open_round("pdf-toolkit"), "base", "") == ref.commit)

    miner = carrying(
        clone, lambda job: RoundAgent(job, merge_the_push), ("pdf.merge", "pdf.merge.bug-empty"),
        checker=checker, say=said.append,
    )  # fmt: skip
    [outcome] = until_done(miner, client)
    merged = gitrepo.head(settings.repo, "staging")
    [ref] = gitrepo.miner_refs(settings.repo)
    assert (outcome.pushed, outcome.value) == (ref.commit, 2.5)
    assert git(clone, "diff", "--name-only", merged, ref.commit).split() == [
        "tools/pdf-toolkit/src/bug.ts"
    ]
    assert "src/bug.ts" in checker.patches[-1] and "src/merge.ts" not in checker.patches[-1]
    assert f"pdf-toolkit: Moved the work from base {base[:9]} onto {merged[:9]}" in said


def test_a_new_run_takes_up_the_work_left_on_its_base_and_moves_it_onto_a_newer_one(
    sim: tuple[Settings, Store], tmp_path: Path
) -> None:
    settings, _ = sim
    clone, _ = _clone(sim, tmp_path)
    base, said = git(clone, "rev-parse", "HEAD").strip(), []
    miner = carrying(clone, lambda *_: None, (), say=said.append)  # type: ignore[arg-type,return-value]
    tree, branch = WorkTree(clone, (4173, 4174)), "devsim/pdf-toolkit"
    left = clone / "tools/pdf-toolkit/src/left.ts"
    left.parent.mkdir(parents=True, exist_ok=True)
    left.write_text("export const left = 1;\n")
    write_round_file(tree, 1, "pdf-toolkit", base)

    def info(number: int, commit: str) -> RoundInfo:
        return RoundInfo(number, "pdf-toolkit", commit, datetime.now(UTC), 1e9)

    def owner_commit(path: str, text: str) -> str:
        owner = tmp_path / "owner"
        if not owner.is_dir():
            owner_git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), "owner")
        (owner / path).parent.mkdir(parents=True, exist_ok=True)
        (owner / path).write_text(text)
        owner_git(owner, "add", "-A")
        owner_git(owner, "commit", "-qm", f"owner changes {path}")
        owner_git(owner, "push", "-q", "origin", "HEAD:refs/heads/staging")
        return owner_git(owner, "rev-parse", "HEAD")

    assert not miner._resume(tree, branch, info(2, base), "pdf-toolkit"), (
        "a tree on another branch, as after the container checks out staging, starts afresh"
    )
    git(clone, "checkout", "-q", "-B", branch)
    assert miner._resume(tree, branch, info(2, base), "pdf-toolkit")
    assert left.is_file() and git(clone, "stash", "list") == ""
    newer = owner_commit("docs/notes.md", "owner notes\n")
    assert miner._resume(tree, branch, info(3, newer), "pdf-toolkit")
    assert git(clone, "rev-parse", "HEAD").strip() == newer and left.is_file()
    assert git(clone, "stash", "list") == ""
    write_round_file(tree, 3, "pdf-toolkit", newer)
    clash = owner_commit("tools/pdf-toolkit/src/left.ts", "export const other = 2;\n")
    assert miner._resume(tree, branch, info(4, clash), "pdf-toolkit")
    assert left.read_text() == "export const other = 2;\n"
    assert "agent-miner: before moving onto" in git(clone, "stash", "list")
    assert any("does not apply on" in message for message in said)
