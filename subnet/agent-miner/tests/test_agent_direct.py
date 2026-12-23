"""Direct work against a real sim server: every agent run is pushed to the miner's direct ref and
merged without a round. The sim's build is stubbed; the -m devsim end-to-end test runs a real one."""

import os
import shutil
import sys
from collections.abc import Iterator
from concurrent.futures import Future
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from test_agent_round import FAKE_AGENT, ScriptedChecker, report

from devsim.tests.sim_fixture import git as owner_git
from devsim.tests.sim_fixture import served, sim_settings
from openware_agent_miner import workflow
from openware_agent_miner.checking import CheckReport, Prepared
from openware_agent_miner.cli_agent import CliAgent
from openware_agent_miner.client import SimClient
from openware_agent_miner.config import (
    Config,
    ConfigError,
    ProjectSettings,
    load_config,
    save_config,
)
from openware_agent_miner.direct import WAITING, DirectSessions, direct_ref
from openware_agent_miner.loop import AgentRun
from openware_agent_miner.repo import configure, git
from openware_agent_miner.tasks import next_worth, owner_files
from openware_agent_miner.workflow import Agent, AgentJob, Miner, RoundInfo
from openware_devsim import direct as sim_direct
from openware_devsim import gitrepo
from openware_devsim.auth import issue_miner_token
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations

PDF = "pdf-toolkit"
DIRECT = {PDF: ProjectSettings(direct=True)}


class Sim:
    """A served sim with a direct miner's clone, and a worker step whose builds pass."""

    def __init__(self, settings: Settings, store: Store, tmp_path: Path) -> None:
        self.settings, self.store, self.tmp = settings, store, tmp_path
        self.token = issue_miner_token(store, "pc")
        store.set_direct("pc", True)
        self.clone = tmp_path / "clone"
        url = Config(settings.base_url, "pc", self.clone).git_url
        header = f"http.extraHeader=Authorization: Bearer {self.token}"
        git(tmp_path, "-c", header, "clone", "-q", "--branch", "staging", url, "clone")
        configure(self.clone, url, self.token)
        self.client = SimClient(settings.base_url, self.token)
        self.ops = Operations(settings, store)

    def staging(self) -> str:
        return gitrepo.head(self.settings.repo, "staging")

    def merge(self) -> None:
        """What the sim's worker does with the queued pushes."""
        while self.ops.direct_merge():
            pass

    def owner_commit(self, path: str, text: str) -> str:
        work = self.tmp / "owner-work"
        owner_git(self.tmp, "clone", "-q", str(self.settings.repo), "owner-work")
        (work / path).parent.mkdir(parents=True, exist_ok=True)
        (work / path).write_text(text)
        owner_git(work, "add", "-A")
        owner_git(work, "commit", "-qm", "owner")
        owner_git(work, "push", "-q", "origin", "HEAD:refs/heads/staging")
        shutil.rmtree(work)
        return self.staging()

    def push(self, name: str) -> str:
        """A push of the miner's own, as an agent run leaves one."""
        target = self.clone / "tools/pdf-toolkit/src" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(f"export const {name.split('.', maxsplit=1)[0]} = 1;\n")
        git(self.clone, "add", "-A")
        git(
            self.clone, "-c", "user.name=pc", "-c", "user.email=pc@localhost", "commit", "-qm", name
        )
        git(self.clone, "push", "-q", "--force", "devsim", f"HEAD:{direct_ref('pc', PDF)}")
        return git(self.clone, "rev-parse", "HEAD").strip()


@pytest.fixture
def sim(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Sim]:
    monkeypatch.setattr(sim_direct, "built_tree", lambda repo, commit, cache, projects: cache)
    monkeypatch.setattr(sim_direct, "not_built", lambda *_: None)
    with served(sim_settings(tmp_path)) as (settings, store):
        yield Sim(settings, store, tmp_path)


def test_every_agent_run_is_pushed_for_a_direct_merge_with_no_round_open(
    sim: Sim, tmp_path: Path
) -> None:
    script = tmp_path / "fake_agent.py"
    script.write_text(FAKE_AGENT)
    checker, said = ScriptedChecker(), []

    def make_agent(job: AgentJob) -> Agent:
        return CliAgent(
            (sys.executable, str(script)), job.tree.path, tmp_path / "agent.log",
            dict(os.environ), echo=False,
        )  # fmt: skip

    miner = Miner(
        repo=sim.clone, name="pc", projects=(PDF,), push_margin=5, max_fix_rounds=2,
        time_budget=None, checker=checker, make_agent=make_agent, check_hint="run the check",
        say=said.append, settings=dict(DIRECT),
    )  # fmt: skip
    base = sim.staging()
    [outcome] = miner.mine(sim.client.current_round, once=True)
    assert outcome.value == 7.5, said
    assert gitrepo.miner_refs(sim.settings.repo) == [], "nothing goes to a round"
    [ref] = gitrepo.direct_refs(sim.settings.repo)
    assert (ref.miner, ref.project, ref.commit) == ("pc", PDF, outcome.pushed)
    pushes = list(reversed(sim.store.direct_merges()))
    assert [row["status"] for row in pushes] == ["replaced", "replaced", "queued"]
    first = git(sim.clone, "diff", "--name-only", base, pushes[0]["commit_sha"]).split()
    assert first == ["tools/pdf-toolkit/src/feature.ts"], "the run whose check failed was pushed"
    assert len(checker.patches) == 3 and "stray.txt" not in "".join(checker.patches)
    prompts = (sim.clone / ".agent-miner/prompts.log").read_text().split("\n=====\n")[:-1]
    assert "## Direct merges" in prompts[0] and "## This round" not in prompts[0]
    assert "whether or not the check passes" in prompts[0]

    sim.merge()
    merged = sim.staging()
    assert merged != base and sim.store.direct_merges()[0]["status"] == "merged"
    names = git(sim.clone, "ls-tree", "--name-only", f"{outcome.pushed}:tools/pdf-toolkit/src")
    assert names.split() == ["feature.ts", "fixed.ts", "next.ts"]
    assert gitrepo.tree_of(sim.settings.repo, merged) == gitrepo.tree_of(
        sim.settings.repo, str(outcome.pushed)
    )


def test_a_miner_the_owner_has_not_allowed_works_in_rounds(sim: Sim) -> None:
    sim.store.set_direct("pc", False)
    said: list[str] = []
    sessions = DirectSessions(sim.clone, said.append)
    data = sim.client.current_round()
    assert sessions.sessions(data, [PDF], []) is None
    assert sessions.sessions(data, [PDF], []) is None
    assert len(said) == 1 and "has not allowed this miner direct merges" in said[0]
    assert sessions.sessions(data, [], []) == {}


def test_a_session_keeps_its_base_through_its_own_merges(sim: Sim) -> None:
    said: list[str] = []
    sessions = DirectSessions(sim.clone, said.append)
    base = sim.staging()

    def poll(running: bool = True) -> dict[str, object]:
        found = sessions.sessions(sim.client.current_round(), [PDF], [PDF] if running else [])
        assert found is not None
        return {name: (s.number, s.base) for name, s in found.items()}

    assert poll(running=False) == {PDF: (1, base)}
    sessions.pushed(PDF, sim.push("a.ts"))
    sim.merge()
    assert sim.staging() != base and poll() == {PDF: (1, base)}, "its own merge moves nothing"
    assert any("merged into staging" in line for line in said)

    sim.owner_commit("docs/note.md", "A note\n")
    assert poll() == {PDF: (1, base)}, "a change no check reads moves nothing"

    moved = sim.owner_commit(
        "product/spec/pdf-toolkit.yaml", "project: pdf-toolkit\nfeatures: []\n"
    )
    assert poll() == {PDF: (1, moved)}, "an owner update to the project moves the work"


def test_the_next_session_waits_for_the_project_to_change_on_staging(sim: Sim) -> None:
    said: list[str] = []
    sessions = DirectSessions(sim.clone, said.append)

    def poll(running: bool = False) -> dict[str, int]:
        found = sessions.sessions(sim.client.current_round(), [PDF], [PDF] if running else [])
        assert found is not None
        return {name: s.number for name, s in found.items()}

    assert poll() == {PDF: 1}
    pushed = sim.push("a.ts")
    sessions.pushed(PDF, pushed)
    sessions.ended(PDF)
    assert poll() == {}, "its push is still to merge"
    sim.merge()
    assert poll() == {PDF: 2}, "the merged push changed the project"
    sessions.ended(PDF)
    assert poll() == {} and poll() == {}, "nothing was pushed, so nothing changed"
    sim.owner_commit("docs/note.md", "A note\n")
    assert poll() == {}
    sim.owner_commit("tools/pdf-toolkit/src/owner.ts", "export const owner = 1;\n")
    assert poll() == {PDF: 3}


def test_work_starts_again_once_after_a_refused_push(
    sim: Sim, monkeypatch: pytest.MonkeyPatch
) -> None:
    said: list[str] = []
    sessions = DirectSessions(sim.clone, said.append)

    def poll() -> dict[str, int]:
        found = sessions.sessions(sim.client.current_round(), [PDF], [])
        assert found is not None
        return {name: s.number for name, s in found.items()}

    assert poll() == {PDF: 1}
    target = sim.clone / "tools/pdf-toolkit/package.json"
    target.write_text("{}\n")
    sessions.pushed(PDF, sim.push("a.ts"))
    sessions.ended(PDF)
    sim.merge()
    assert sim.store.direct_merges()[0]["status"] == "refused"
    assert poll() == {PDF: 2}, "the agent gets to fix what was refused"
    assert any(
        "the sim refused push" in line and "MINER_DEPENDENCY_CHANGE" in line for line in said
    )
    sessions.ended(PDF)
    assert poll() == {}, "and only once for each refusal"


def test_a_miner_shows_a_waiting_direct_project_and_keeps_a_running_rounds_kind(sim: Sim) -> None:
    said: list[str] = []
    miner = Miner(
        repo=sim.clone, name="pc", projects=(PDF,), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=ScriptedChecker(), make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", say=said.append, settings=dict(DIRECT),
    )  # fmt: skip
    rounds = miner._poll(sim.client.current_round, {})
    assert rounds[PDF].direct and rounds[PDF].end == float("inf") and rounds[PDF].closes is None
    assert rounds[PDF].label == "Direct work" and rounds[PDF].base == sim.staging()
    miner.direct.ended(PDF)
    assert miner._poll(sim.client.current_round, {}) == {} and miner._waiting[PDF] == WAITING


def test_the_direct_setting_is_saved_and_checked(tmp_path: Path) -> None:
    config = Config(server="http://sim", name="pc", repo=tmp_path, project_settings=dict(DIRECT))
    save_config(config, tmp_path / "config.yaml")
    assert load_config(tmp_path / "config.yaml").project_settings[PDF].direct is True
    text = (tmp_path / "config.yaml").read_text().replace("direct: true", "direct: 'yes'")
    (tmp_path / "config.yaml").write_text(text)
    with pytest.raises(ConfigError, match="direct must be true or false"):
        load_config(tmp_path / "config.yaml")


class CountingAgent:
    """Adds one more file to its project at every run, and notes whose run it was and which of the
    project's files it found."""

    def __init__(self, job: AgentJob, runs: list[tuple[str, int]]) -> None:
        self.job, self.runs = job, runs

    def stop(self) -> None:
        pass

    def work(self, task: str, fix: str | None, deadline: float) -> AgentRun:
        src = self.job.tree.path / self.job.tool_dir / "src"
        src.mkdir(parents=True, exist_ok=True)
        found = len(list(src.iterdir()))
        self.runs.append((self.job.project, found))
        (src / f"file{found}.ts").write_text(f"export const file{found} = 1;\n")
        return AgentRun("", "The agent finished")


class CountingChecker(ScriptedChecker):
    """Passes every change; each file is worth 2.5."""

    def check(self, prepared: Prepared, base_tree: Path, patch: str, *_: object) -> CheckReport:
        return report(True, 2.5 * patch.count(f"+++ b/{prepared.project.tool_dir}/src/"))


def test_projects_that_earn_the_same_take_turns_after_each_task(
    sim: Sim, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(Miner, "earns", lambda *_: 1.0)
    audio, runs, said = "audio-editor", list[tuple[str, int]](), list[str]()
    miner = Miner(
        repo=sim.clone, name="pc", projects=(PDF, audio), push_margin=5, max_fix_rounds=1,
        time_budget=None, checker=CountingChecker(), make_agent=lambda j: CountingAgent(j, runs),
        check_hint="", say=said.append, poll_seconds=0.05, records=tmp_path / "records",
        settings={PDF: ProjectSettings(direct=True), audio: ProjectSettings(direct=True)},
    )  # fmt: skip
    changed = False

    def fetch() -> dict[str, Any]:
        nonlocal changed
        if len(runs) >= 7:
            raise KeyboardInterrupt
        if len(runs) >= 3 and not changed:
            # Something else changes one project between its turns, so its work moves.
            sim.merge()
            sim.owner_commit("tools/audio-editor/owner.ts", "export const owner = 1;\n")
            changed = True
        return sim.client.current_round()

    with pytest.raises(KeyboardInterrupt):
        miner.mine(fetch)
    assert [project for project, _ in runs[:6]] == [PDF, audio] * 3, said
    assert [found for project, found in runs[:6] if project == PDF] == [0, 1, 2], said
    assert [found for project, found in runs[:6] if project == audio] == [0, 1, 2], said
    assert any("Moved the work" in text for text in said), said
    tasks = dict(miner.activity.view().projects)[PDF].tasks
    assert [task.number for task in tasks][:3] == [1, 2, 3]
    sim.merge()
    for tool in (PDF, audio):
        listed = owner_git(
            sim.settings.repo, "ls-tree", "-r", "--name-only", "staging", f"tools/{tool}/src"
        )
        assert "file2.ts" in listed, listed


def test_the_next_task_goes_to_the_project_where_it_earns_the_most(
    sim: Sim, monkeypatch: pytest.MonkeyPatch
) -> None:
    audio, shares = "audio-editor", {PDF: 0.0, "audio-editor": 0.0}
    known = {p: SimpleNamespace(emission_share=0.0) for p in shares}
    monkeypatch.setattr(workflow, "load_projects", lambda _: known)
    miner = Miner(
        repo=sim.clone, name="pc", projects=(PDF, audio), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=CountingChecker(), make_agent=lambda j: CountingAgent(j, []),
        check_hint="", say=lambda _: None,
        settings={PDF: ProjectSettings(direct=True), audio: ProjectSettings(direct=True)},
    )  # fmt: skip
    assert not miner.another_waits(PDF, 1.0), "nothing is known to be open yet"
    now, base = datetime.now(UTC), sim.staging()
    miner._rounds = {p: RoundInfo(1, p, base, now, 0.0, direct=True) for p in shares}
    miner._running = {PDF: Future()}
    miner._worths[audio] = 50.0
    assert not miner.another_waits(PDF, 100.0), "its own next task is worth more"
    assert miner.another_waits(PDF, 50.0), "equal ones take turns"
    assert miner.another_waits(PDF, 33.3)
    known[PDF].emission_share, known[audio].emission_share = 0.75, 0.25
    assert not miner.another_waits(PDF, 33.3), "a share weighs the worth"
    assert miner.another_waits(PDF, 10.0)
    miner._running = {}
    miner._worths[PDF] = 10.0
    assert miner._in_order(()) == [audio, PDF]
    known[audio].emission_share = 0.0
    assert miner._in_order(()) == [PDF, audio], "a project that earns nothing comes last"


def test_the_worth_of_the_next_task_leaves_out_what_is_done_or_still_waits(sim: Sim) -> None:
    spec, scoring = owner_files(sim.clone, None, PDF)
    feature = spec.by_priority()[0]
    assert next_worth(spec, scoring, frozenset()) == feature.value(scoring.value.feature_base)
    everything = frozenset(spec.items())
    assert next_worth(spec, scoring, everything) == 0.0
    bug = spec.bugs[0]
    worth = scoring.value.bug_severity[bug.severity]
    assert next_worth(spec, scoring, everything - {bug.id}) == worth
    assert next_worth(spec, scoring, frozenset(), bug.id) == worth


def test_one_project_alone_keeps_its_place(sim: Sim) -> None:
    miner = Miner(
        repo=sim.clone, name="pc", projects=(PDF, "audio-editor"), push_margin=5, max_fix_rounds=0,
        time_budget=None, checker=CountingChecker(), make_agent=lambda j: CountingAgent(j, []),
        check_hint="", say=lambda _: None, settings=dict(DIRECT),
    )  # fmt: skip
    assert not miner.another_waits(PDF, 0.0), "the other project has no round to work in"
