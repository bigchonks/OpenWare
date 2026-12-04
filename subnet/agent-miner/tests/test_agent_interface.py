"""The miner's page and what feeds it: the agent's readable output, several projects at once,
pausing and skipping, and the local-only JSON API with its token, whose settings reach the config
file and the running miner."""

import http.client
import json
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from e2e.waiting import wait_for
from openware_agent_miner.activity import TaskRecord
from openware_agent_miner.config import Config, load_config, save_config
from openware_agent_miner.controls import (
    NATIVE_ON_WINDOWS,
    RESULTS_PENDING,
    RESULTS_SECONDS,
    SIM_TIMEOUT,
    MinerControls,
)
from openware_agent_miner.interface import TOKEN_HEADER, Interface
from openware_agent_miner.transcript import call_line, readable
from openware_agent_miner.workflow import Miner, Outcome, RoundInfo
from openware_shared.devsim import load_devsim
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import load_projects
from openware_shared.repo import find_root
from openware_shared.spec import load_spec


class FakeChecker:
    def check_seconds(self, project: str) -> float:
        return 1.0


def open_data(now: datetime, first: int, projects: tuple[str, ...]) -> dict[str, Any]:
    """The server's open rounds: each project has its own, numbered from `first`."""
    closes = (now + timedelta(minutes=30)).isoformat()
    rows = {
        project: {
            "status": "open",
            "number": first + i,
            "base_commit": "b" * 40,
            "closes_at": closes,
        }
        for i, project in enumerate(projects)
    }
    return {"now": now.isoformat(), "projects": rows}


class Recording(Miner):
    """Picks audio-editor on the page while it works on pdf-toolkit."""

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        self.activity.step("Agent working", project)
        if project == "pdf-toolkit":
            self.projects = ("pdf-toolkit", "audio-editor")
        return Outcome(project, None, 0.0, "Done here")


def recording() -> Recording:
    return Recording(
        repo=Path(), name="pc", projects=("pdf-toolkit",), push_margin=1, max_fix_rounds=0,
        time_budget=None, checker=FakeChecker(), make_agent=lambda *_: None,  # type: ignore[arg-type,return-value]
        check_hint="", say=lambda _m: None,
    )  # fmt: skip


class Concurrent(Miner):
    """Raises parallel to 2 from inside the first project, and each project waits until the other
    has started, so the round only ends well when they run at once."""

    seen: dict[str, tuple[int, tuple[int, int], float]]
    together: threading.Barrier

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        with self._lock:
            slot = self._slots[project]
        self.seen[project] = (slot, self.ports(slot), self.reserve(project))
        if self.parallel == 1:
            self.parallel = 2
            self.wake()
        self.together.wait()
        return Outcome(project, None, 0.0, "Done here")


def test_raising_parallel_mid_round_runs_the_next_project_alongside() -> None:
    now = datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
    data = open_data(now, 8, ("pdf-toolkit", "audio-editor"))
    miner = Concurrent(
        repo=Path(), name="pc", projects=("pdf-toolkit", "audio-editor"), push_margin=5,
        max_fix_rounds=0, time_budget=None, checker=FakeChecker(),  # type: ignore[arg-type]
        make_agent=lambda *_: None, check_hint="", say=lambda _m: None,  # type: ignore[arg-type]
    )  # fmt: skip
    miner.seen, miner.together = {}, threading.Barrier(2, timeout=10)
    outcomes = miner.mine(lambda: data, once=True)
    assert sorted((o.project, o.note) for o in outcomes) == [
        ("audio-editor", "Done here"),
        ("pdf-toolkit", "Done here"),
    ]
    # The second slot serves on the next ports, and its agent leaves room for the first's check.
    assert miner.seen == {
        "pdf-toolkit": (0, (4173, 4174), 6.0),
        "audio-editor": (1, (4175, 4176), 7.0),
    }
    assert miner.ports(2) == (4177, 4178) and not miner._slots


def test_a_project_chosen_while_another_works_starts_on_its_own_round() -> None:
    now = datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
    data = open_data(now, 7, ("pdf-toolkit", "audio-editor"))
    miner = recording()
    outcomes = miner.mine(lambda: data, once=True)
    assert [o.project for o in outcomes] == ["pdf-toolkit", "audio-editor"]
    view = miner.activity.view()
    assert [(p, s.round, s.stage, s.note) for p, s in view.projects] == [
        ("pdf-toolkit", 7, "Done", "Done here"),
        ("audio-editor", 8, "Done", "Done here"),
    ]


class Counting(Miner):
    """Ends each project's round at once and counts the rounds it worked on."""

    worked: list[tuple[str, int]]

    def _project(self, info: RoundInfo, project: str) -> Outcome:
        self.worked.append((project, info.number))
        return Outcome(project, None, 0.0, "Done here")


def test_each_project_starts_once_per_round_as_its_own_rounds_open() -> None:
    now = datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
    data = open_data(now, 1, ("pdf-toolkit",))
    miner = Counting(
        repo=Path(), name="pc", projects=("pdf-toolkit", "audio-editor"), push_margin=1,
        max_fix_rounds=0, time_budget=None, checker=FakeChecker(),  # type: ignore[arg-type]
        make_agent=lambda *_: None, check_hint="", say=lambda _m: None,  # type: ignore[arg-type]
        poll_seconds=0.01,
    )  # fmt: skip
    miner.worked = []
    polls = 0

    def fetch() -> dict[str, Any]:
        nonlocal polls
        polls += 1
        if polls == 5:
            data["projects"]["audio-editor"] = open_data(now, 2, ("audio-editor",))["projects"][
                "audio-editor"
            ]
        if polls == 9:
            data["projects"]["pdf-toolkit"]["number"] = 3
        return data

    miner.mine(fetch, once=True)
    assert miner.worked == [("pdf-toolkit", 1), ("audio-editor", 2)]
    while polls < 12:
        miner.mine(fetch, once=True)
    assert miner.worked == [("pdf-toolkit", 1), ("audio-editor", 2), ("pdf-toolkit", 3)]


def test_claude_code_events_become_readable_lines() -> None:
    assert readable('{"type":"system","subtype":"init","model":"claude-opus-5-5"}') == [
        "Claude Code started with claude-opus-5-5"
    ]
    blocks = [
        {"type": "text", "text": "Reading the spec"},
        {"type": "tool_use", "name": "Read", "input": {"file_path": "product/spec/pdf.yaml"}},
    ]
    assistant = {"type": "assistant", "message": {"content": blocks}}
    assert readable(json.dumps(assistant)) == ["Reading the spec", "> Read: product/spec/pdf.yaml"]
    result = {"type": "tool_result", "is_error": True, "content": "exit 1\nlint failed"}
    failed = {"type": "user", "message": {"content": [result]}}
    assert readable(json.dumps(failed)) == ["  error: exit 1 lint failed"]
    assert readable('{"type":"result","subtype":"error_max_turns"}') == ["Stopped: error_max_turns"]
    assert readable("plain output\n") == ["plain output"]
    assert readable("{not json") == ["{not json"]
    assert call_line("run_command", {"argv": ["pnpm", "test"]}) == "> run_command: pnpm test"


class Quick(Miner):
    def _project(self, info: RoundInfo, project: str) -> Outcome:
        return Outcome(project, None, 0.0, "Done here")


def test_a_paused_miner_starts_nothing_until_resumed_and_a_skipped_project_sits_out() -> None:
    now = datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
    data = open_data(now, 9, ("pdf-toolkit", "audio-editor"))
    miner = Quick(
        repo=Path(), name="pc", projects=("pdf-toolkit", "audio-editor"), push_margin=1,
        max_fix_rounds=0, time_budget=None, checker=FakeChecker(),  # type: ignore[arg-type]
        make_agent=lambda *_: None, check_hint="", say=lambda _m: None,  # type: ignore[arg-type]
    )  # fmt: skip
    miner.control.pause()
    miner.control.skip("audio-editor")
    resumed: list[bool] = []

    def resume() -> None:
        resumed.append(not miner.activity.view().projects[0][1].note)
        miner.control.resume()

    threading.Timer(0.3, resume).start()
    outcomes = miner.mine(lambda: data, once=True)
    assert resumed == [True], "nothing ran while paused"
    assert sorted((o.project, o.note) for o in outcomes) == [
        ("audio-editor", "Skipped for this round"),
        ("pdf-toolkit", "Done here"),
    ]
    assert not miner.control.is_skipped("audio-editor"), "a skip lasts one round"


class FakeClient:
    def __init__(self) -> None:
        self.base: dict[str, Any] | None = None
        """The server's results for a base; None while it has not prepared it."""
        self.rank = 1
        self.asked: list[float | None] = []
        self.answering = threading.Event()
        """Cleared while the server leaves `me` without an answer."""
        self.answering.set()

    def me(self, timeout: float | None = None) -> dict[str, Any]:
        self.asked.append(timeout)
        assert self.answering.wait(10)
        row = {"round": 6, "project": "pdf-toolkit", "status": "scored", "value": 2.5,
               "rank": self.rank}  # fmt: skip
        return {"pushes": [], "submissions": [row]}

    def base_results(self, commit: str, timeout: float | None = None) -> dict[str, Any] | None:
        return self.base


def controls(
    tmp_path: Path, platform: str = "linux", clock: Callable[[], float] = time.monotonic
) -> tuple[MinerControls, Path]:
    path = tmp_path / "config.yaml"
    save_config(Config("http://sim", "pc", find_root(), cache=tmp_path / "cache"), path)
    config = load_config(path)
    miner = recording()
    client: Any = FakeClient()
    return MinerControls(config, path, miner, client, platform=platform, clock=clock), path


def agents_own_task() -> TaskRecord:
    """The record of a task the agent chose itself: it has a title and no id."""
    return TaskRecord(
        1, "", "The agent's choice", "default", "default", datetime.now(UTC), outcome="Working"
    )


@dataclass
class Api:
    controls: MinerControls
    path: Path
    page: Interface
    port: int

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
        *,
        host: str = "127.0.0.1",
        token: str | None = None,
        kind: str = "application/json",
    ) -> tuple[int, Any, dict[str, str]]:
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        headers = {"Host": f"{host}:{self.port}", "Content-Type": kind,
                   TOKEN_HEADER: token or self.page.token}  # fmt: skip
        payload = None if body is None else json.dumps(body)
        connection.request(method, path, body=payload, headers=headers)
        response = connection.getresponse()
        text = response.read().decode()
        data = (
            json.loads(text) if response.getheader("Content-Type") == "application/json" else text
        )
        return response.status, data, dict(response.getheaders())


@pytest.fixture
def api(tmp_path: Path) -> Iterator[Api]:
    c, path = controls(tmp_path)
    page = Interface(c, title="pc on sim", repo=find_root())
    port = int(page.start("127.0.0.1", 0).rsplit(":", 1)[1])
    yield Api(c, path, page, port)
    page.stop()


def test_the_api_answers_only_this_computer_and_changes_need_its_token(api: Api) -> None:
    status, html, headers = api.request("GET", "/")
    nonce = headers["Content-Security-Policy"].split("'nonce-")[1].split("'")[0]
    assert status == 200 and f'<script nonce="{nonce}">' in html and "--openware-bg" in html
    assert f'<meta name="miner-token" content="{api.page.token}">' in html
    assert api.request("GET", "/api/state", host="evil.example")[0] == 421
    status, state, _ = api.request("GET", "/api/state")
    assert [p["id"] for p in state["projects"]] == list(load_devsim(find_root()).projects)
    assert state["miner"]["agent"]["kind"] == "Claude Code" and state["miner"]["parallel"] == 1
    assert state["results"]["submissions"][0]["status"] == "scored"
    status, tasks, _ = api.request("GET", "/api/projects/pdf-toolkit/tasks")
    assert status == 200 and not tasks["known"] and tasks["tasks"][0]["kind"] == "feature"
    assert api.request("GET", "/api/projects/nope/tasks")[0] == 404
    assert api.request("POST", "/api/miner", {"parallel": 2}, token="wrong")[0] == 403
    assert api.request("POST", "/api/miner", {"parallel": 2}, kind="text/plain")[0] == 415
    assert api.controls.miner.parallel == 1


def test_settings_and_actions_from_the_page_reach_the_config_and_the_miner(api: Api) -> None:
    miner = api.controls.miner
    ids = [t["id"] for t in api.request("GET", "/api/projects/pdf-toolkit/tasks")[1]["tasks"]]
    assert api.request("POST", "/api/miner", {"parallel": 2})[0] == 200
    assert load_config(api.path).parallel == 2 == miner.parallel
    settings = {"tasks": [ids[1], ids[0], ids[1]], "after_tasks": "choose", "model": "sonnet",
                "effort": "max", "time_limit_minutes": "", "task_settings": {ids[0]: {"effort": "low"}}}  # fmt: skip
    assert api.request("POST", "/api/projects/pdf-toolkit", {"settings": settings})[0] == 200
    saved = load_config(api.path).project_settings["pdf-toolkit"]
    assert saved.tasks == (ids[1], ids[0]) and saved.model == "sonnet"
    assert saved.task_settings[ids[0]].effort == "low" and saved.time_limit_minutes is None
    assert miner.settings["pdf-toolkit"] == saved
    nope = {"settings": {"tasks": ["nope"]}}
    status, problem, _ = api.request("POST", "/api/projects/pdf-toolkit", nope)
    assert status == 400 and "no task named nope" in problem["error"]
    direct = {"settings": settings | {"direct": True}}
    assert api.request("POST", "/api/projects/pdf-toolkit", direct)[0] == 200
    assert load_config(api.path).project_settings["pdf-toolkit"].direct is True
    assert miner.settings["pdf-toolkit"].direct is True
    status, problem, _ = api.request(
        "POST", "/api/projects/pdf-toolkit", {"settings": settings | {"direct": "yes"}}
    )
    assert status == 400 and problem["error"] == "Direct merges are on or off"
    assert api.request("POST", "/api/projects/pdf-toolkit", {"settings": settings})[0] == 200
    assert miner.settings["pdf-toolkit"] == saved
    status, problem, _ = api.request(
        "POST", "/api/projects/pdf-toolkit/action", {"action": "cancel"}
    )
    assert status == 400 and problem["error"] == "No task of pdf-toolkit is running"
    assert api.request("POST", "/api/projects/pdf-toolkit/action", {"action": "stop"})[0] == 200
    assert miner.control.is_skipped("pdf-toolkit"), (
        "stopping a project that has not started skips it"
    )
    miner.activity.step("Agent working", "pdf-toolkit")
    status, problem, _ = api.request("POST", "/api/projects/pdf-toolkit/action", {"action": "skip"})
    assert status == 400 and "already started" in problem["error"]
    assert api.request("POST", "/api/projects/pdf-toolkit/action", {"action": "pause"})[0] == 200
    state = api.request("GET", "/api/state")[1]
    pdf = next(p for p in state["projects"] if p["id"] == "pdf-toolkit")
    assert pdf["paused"] and pdf["stage"] == "Working" and pdf["settings"]["model"] == "sonnet"
    defaults = {"model": "opus", "effort": "high", "time_limit_minutes": 20, "max_fix_rounds": 1}
    assert api.request("POST", "/api/miner", {"paused": True, "defaults": defaults})[0] == 200
    config = load_config(api.path)
    assert (config.agent.cli.model, config.agent.cli.effort) == ("opus", "high")
    assert config.max_fix_rounds == 1 == miner.max_fix_rounds
    assert miner.control.paused and (miner.default_model, miner.time_budget) == ("opus", 20)
    bad = {"defaults": {"effort": "huge"}}
    status, problem, _ = api.request("POST", "/api/miner", bad)
    assert status == 400 and "effort must be one of" in problem["error"]


def test_the_page_reads_the_agents_output_and_what_a_task_left_behind(
    api: Api, tmp_path: Path
) -> None:
    log = api.controls.config.agent_log("pdf-toolkit")
    log.parent.mkdir(parents=True)
    log.write_text("\x1b[1m> Bash: pnpm test\x1b[0m\n")
    assert api.request("GET", "/api/projects/pdf-toolkit/output")[1] == {
        "text": "> Bash: pnpm test"
    }
    assert api.request("GET", "/api/projects/pdf-toolkit/records/1")[0] == 404
    closes = datetime.now(UTC) + timedelta(minutes=20)
    api.controls.miner.activity.round_opened("pdf-toolkit", 7, closes, "c" * 40)
    kept = tmp_path / "cache/runs/pdf-toolkit/7/1"
    kept.mkdir(parents=True)
    (kept / "prompt-2.md").write_text("fix it")
    (kept / "prompt-1.md").write_text("do it")
    (kept / "diff.patch").write_text("+++ b/tools/pdf-toolkit/src/a.ts")
    record = api.request("GET", "/api/projects/pdf-toolkit/records/1")[1]
    assert record == {
        "prompts": ["do it", "fix it"],
        "report": "",
        "diff": "+++ b/tools/pdf-toolkit/src/a.ts",
    }
    assert api.request("GET", "/api/projects/pdf-toolkit/check")[1] == {"report": "", "logs": []}


def test_a_ticked_project_reaches_the_config_and_the_running_miner(tmp_path: Path) -> None:
    root = find_root()
    offered, known = load_devsim(root).projects, load_projects(root)
    browser = [p for p in offered if not known[p].native]
    native = [p for p in offered if known[p].native]
    c, path = controls(tmp_path, platform="win32")
    choices = c.choices()
    assert isinstance(choices, list) and [x.id for x in choices] == list(offered)
    assert all(x.reason == NATIVE_ON_WINDOWS for x in choices if x.native)
    for project in browser:
        c.set_project(project, {"selected": True})
    assert c.miner.projects == tuple(browser) == load_config(path).projects
    if native:
        with pytest.raises(ValueError, match="Linux or WSL 2"):
            c.set_project(native[0], {"selected": True})
    for project in browser[1:]:
        c.set_project(project, {"selected": False})
    with pytest.raises(ValueError, match="at least one project"):
        c.set_project(browser[0], {"selected": False})
    with pytest.raises(LookupError, match="no project named nope"):
        c.set_project("nope", {"selected": True})
    with pytest.raises(ValueError, match="from 1 to"):
        c.set_miner({"parallel": len(offered) + 1})


def test_cancel_and_wrap_up_reach_a_task_the_agent_chose_itself(api: Api) -> None:
    miner = api.controls.miner
    miner.activity.step("Agent working", "pdf-toolkit")
    miner.activity.task_started("pdf-toolkit", agents_own_task())
    action = "/api/projects/pdf-toolkit/action"
    assert api.request("POST", action, {"action": "cancel"})[0] == 200
    assert miner.control.pending("pdf-toolkit") == "cancel"
    miner.control.take("pdf-toolkit")
    assert api.request("POST", action, {"action": "wrapup"})[0] == 200
    assert miner.control.pending("pdf-toolkit") == "wrapup"
    miner.activity.task_ended("pdf-toolkit", 1, "Wrapped up", "", None)
    status, problem, _ = api.request("POST", action, {"action": "cancel"})
    assert status == 400 and problem["error"] == "No task of pdf-toolkit is running"


def test_a_server_that_does_not_answer_holds_up_neither_the_state_nor_the_controls(
    tmp_path: Path,
) -> None:
    now = [0.0]
    c, _ = controls(tmp_path, clock=lambda: now[0])
    client: Any = c.client
    first = c.state()["results"]
    assert first["submissions"][0]["rank"] == 1 and client.asked == [SIM_TIMEOUT]
    now[0] = RESULTS_SECONDS - 1
    c.state()
    assert len(client.asked) == 1, "fetched at most every RESULTS_SECONDS"
    now[0] = RESULTS_SECONDS
    client.answering.clear()
    client.rank = 2
    assert c.state()["results"] == first, "what was fetched last, while the server is asked again"
    assert c.state()["results"] == first and len(client.asked) == 2, "one fetch at a time"
    c.set_miner({"paused": True})
    assert c.miner.control.paused
    waiting = c._refresh
    assert waiting is not None
    now[0] = RESULTS_SECONDS + 20
    client.answering.set()
    waiting.join(10)
    assert c.state()["results"]["submissions"][0]["rank"] == 2 and len(client.asked) == 2
    now[0] += RESULTS_SECONDS - 1
    c.state()
    assert len(client.asked) == 2, "the results are as old as their answer, not as its request"


def test_the_first_look_at_the_results_waits_for_them_and_others_meanwhile_do_not(
    tmp_path: Path,
) -> None:
    c, _ = controls(tmp_path)
    client: Any = c.client
    client.answering.clear()
    found: list[Any] = []
    first = threading.Thread(target=lambda: found.append(c.results()))
    first.start()
    wait_for(lambda: client.asked, 10, "the first look to ask", every=0.01, worker=first)
    assert c.results() == RESULTS_PENDING
    client.answering.set()
    first.join(10)
    assert found == [c.results()] and isinstance(found[0], dict)


def base_of(commit: str, projects: dict[str, list[str]]) -> dict[str, Any]:
    """The server's results for a base on which each project's given criteria pass."""
    runs = {
        name: {
            "tests": [
                {"file": f"{name}.test.ts", "title": title, "project": "code", "outcome": "passed"}
                for title in passing
            ],
            "axe": [],
        }
        for name, passing in projects.items()
    }
    return {"schema_version": 2, "commit": commit, "metrics": {}, "projects": runs}


def test_a_projects_tasks_are_known_once_its_own_results_on_the_base_are(api: Api) -> None:
    base, client = "b" * 40, api.controls.client
    assert isinstance(client, FakeClient)
    closes = datetime.now(UTC) + timedelta(minutes=20)
    api.controls.miner.activity.round_opened("pdf-toolkit", 7, closes, base)
    first = api.request("GET", "/api/projects/pdf-toolkit/tasks")[1]
    criterion = load_spec(find_root(), "pdf-toolkit").by_priority()[0].criteria[0].id
    assert first["base"] == base and not first["known"] and first["tasks"][0]["met"] == 0
    client.base = base_of(base, {"audio-editor": [criterion]})
    again = api.request("GET", "/api/projects/pdf-toolkit/tasks")[1]
    assert not again["known"], "another project's results say nothing about this one"
    client.base = base_of(base, {"audio-editor": [], "pdf-toolkit": [criterion]})
    known = api.request("GET", "/api/projects/pdf-toolkit/tasks")[1]
    assert known["known"] and known["tasks"][0]["met"] == 1


def test_a_fault_while_answering_the_page_is_an_answer_it_can_show(
    api: Api, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def broken(project: str) -> str:
        raise OSError("the log cannot be read")

    monkeypatch.setattr(api.controls, "output", broken)
    status, problem, _ = api.request("GET", "/api/projects/pdf-toolkit/output")
    assert (status, problem) == (500, {"error": "The miner hit a fault: the log cannot be read"})
    assert "OSError: the log cannot be read" in capsys.readouterr().err, (
        "the terminal has the trace"
    )

    def unreadable(project: str) -> dict[str, Any]:
        raise HarnessError(ErrorCode.VALIDATOR_REPO, "product/spec/pdf-toolkit.yaml is not valid")

    monkeypatch.setattr(api.controls, "tasks", unreadable)
    status, problem, _ = api.request("GET", "/api/projects/pdf-toolkit/tasks")
    assert (status, problem) == (500, {"error": "product/spec/pdf-toolkit.yaml is not valid"})
    assert api.request("GET", "/api/state")[0] == 200
