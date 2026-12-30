"""The miner's page as a browser runs it: its script in jsdom, reading and changing a miner this
test serves. The page's timers run only when a test fires them, so nothing happens between a
test's steps. Needs Node and the jsdom the monorepo's browser packages are tested with; skipped
without them."""

import json
import queue
import re
import shutil
import subprocess
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from html import escape
from pathlib import Path
from typing import Any

import pytest
from test_agent_interface import Api, FakeClient, agents_own_task, base_of, controls

from e2e.practice import practice_root
from openware_agent_miner import page as page_module
from openware_agent_miner.interface import Interface
from openware_agent_miner.page import SCRIPT, STYLE, THEME, page_html
from openware_shared.pagestyle import BASE, TONES
from openware_shared.repo import find_root
from openware_shared.spec import load_spec

DRIVER = Path(__file__).with_name("page_driver.mjs")
JSDOM_FROM = "apps/shell/package.json"
"""A package of the monorepo that depends on jsdom, which the driver takes it from."""
HELPERS = """
const el = (id) => document.getElementById(id);
const click = async (id) => { el(id).click(); await test.settle(); };
const STATE = "GET /api/state", TASKS = "GET /api/projects/pdf-toolkit/tasks";
"""
CARRIES_ON = "This page carries on by itself when the miner answers again."


class Browser:
    """One Node process that holds the page; a command is a line in and its answer a line out."""

    def __init__(self, process: subprocess.Popen[str]) -> None:
        self.process = process
        self.lines: queue.Queue[str] = queue.Queue()
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        assert self.process.stdout is not None
        for line in self.process.stdout:
            self.lines.put(line)

    def answer(self) -> dict[str, Any]:
        found: dict[str, Any] = json.loads(self.lines.get(timeout=60))
        return found

    def command(self, **command: Any) -> Any:
        assert self.process.stdin is not None
        self.process.stdin.write(json.dumps(command) + "\n")
        self.process.stdin.flush()
        reply = self.answer()
        assert "error" not in reply, reply["error"]
        assert not reply["errors"], "\n".join(reply["errors"])
        return reply["value"]


@pytest.fixture(scope="module")
def browser() -> Iterator[Browser]:
    node = shutil.which("node")
    if node is None:
        pytest.skip("needs Node")
    process = subprocess.Popen(
        [node, str(DRIVER), str(find_root() / JSDOM_FROM)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    )  # fmt: skip
    found = Browser(process)
    try:
        if not found.answer()["ready"]:
            pytest.skip("needs the monorepo's jsdom, which pnpm install brings")
        yield found
    finally:
        assert process.stdin is not None
        process.stdin.close()
        try:
            process.wait(10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


@dataclass
class Page:
    browser: Browser
    api: Api

    def open(self, down: bool = False) -> None:
        """Loads the page afresh and waits for its first look at the miner's state."""
        self.browser.command(open=f"http://127.0.0.1:{self.api.port}/", down=down)

    def run(self, code: str) -> Any:
        """Runs the body of an async function in the page and returns what it returns."""
        return self.browser.command(run=HELPERS + code)

    @property
    def client(self) -> FakeClient:
        client: Any = self.api.controls.client
        assert isinstance(client, FakeClient)
        return client


@pytest.fixture
def page(browser: Browser, tmp_path: Path) -> Iterator[Page]:
    c, path = controls(tmp_path)
    interface = Interface(c, title="pc on sim", repo=practice_root())
    port = int(interface.start("127.0.0.1", 0).rsplit(":", 1)[1])
    yield Page(browser, Api(c, path, interface, port))
    interface.stop()


def test_the_page_is_styled_from_what_it_shares_with_the_dev_sim_and_the_openwares_tokens() -> None:
    html = page_html(title="pc", repo=practice_root(), token="t", nonce="n")
    assert STYLE.startswith(BASE) and BASE in html
    assert "button.danger{background:var(--openware-danger-fill)" in BASE
    assert "button:hover:enabled{background:var(--openware-surface-hover)}" in BASE
    tokens = json.loads((practice_root() / THEME).read_text(encoding="utf-8"))["light"]
    assert set(re.findall(r"var\(--openware-([a-z0-9-]+)", STYLE)) <= set(tokens)
    assert "rgb" not in STYLE and "box-shadow:var(--openware-shadow)" in STYLE
    assert STYLE.count("z-index:var(--openware-z-") == STYLE.count("z-index:") == 2
    assert "style:" not in SCRIPT and "secondary" not in SCRIPT
    assert f'<meta name="status-tones" content="{escape(json.dumps(TONES))}">' in html
    assert (TONES["error"], TONES["scored"], TONES["queued"]) == ("bad", "good", "warn")


def test_an_agents_own_task_can_be_ended_and_the_keyboard_keeps_its_place(page: Page) -> None:
    miner = page.api.controls.miner
    miner.activity.step("Agent working", "pdf-toolkit")
    miner.activity.task_started("pdf-toolkit", agents_own_task())
    page.open()
    shown = page.run("""
      open("pdf-toolkit");
      const labels = () => [...el("project-head").querySelectorAll("button")].map((b) => b.textContent);
      const offered = [labels(), el("act-wrapup").className, el("act-cancel").className];
      el("act-cancel").focus();
      await click("act-cancel");
      const cancelled = [labels(), document.activeElement.id];
      await click("act-pause");
      return { offered, asked: test.asked, cancelled, paused: [labels(), document.activeElement.id] };
    """)
    assert shown["offered"] == [
        ["Wrap up", "Cancel task", "Stop project", "Pause project"], "primary", "danger",
    ]  # fmt: skip
    assert shown["asked"] == [
        "Cancel the agent's task? Its unpushed changes are thrown away; work already pushed stays."
    ]
    assert miner.control.pending("pdf-toolkit") == "cancel"
    assert shown["cancelled"] == [["Stop project", "Pause project"], "act-pause"]
    assert miner.control.project_paused("pdf-toolkit")
    assert shown["paused"] == [["Stop project", "Resume project"], "act-pause"]
    tabs = page.run("""
      el("tab-output").focus();
      const seen = [];
      for (const key of ["ArrowRight", "End", "ArrowRight", "ArrowLeft", "Home", "Enter"]) {
        document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        seen.push(`${ui.tab} ${document.activeElement.id}`);
      }
      await click("tab-history");
      const stops = [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.tabIndex);
      return { seen, stops, details: el("record-1").getAttribute("aria-label") };
    """)
    assert tabs["seen"] == [
        "tasks tab-tasks", "history tab-history", "output tab-output", "history tab-history",
        "output tab-output", "output tab-output",
    ]  # fmt: skip
    assert tabs["stops"] == [-1, -1, -1, 0] and tabs["details"] == "Details of task 1"


def test_a_poll_leaves_alone_what_has_not_changed_and_what_the_person_selected(page: Page) -> None:
    activity, control = page.api.controls.miner.activity, page.api.controls.miner.control
    activity.say("first")
    page.open()
    kept = page.run("""
      const before = ["header-status", "sidebar", "overview-messages", "overview-results"].map(el);
      await poll();
      return before.map((node) => node.isConnected);
    """)
    assert kept == [True, True, True, True], "an unchanged region keeps its elements"
    activity.say("second")
    control.pause()
    selected = page.run("""
      const range = document.createRange();
      range.selectNodeContents(el("messages"));
      getSelection().addRange(range);
      await poll();
      const during = [el("messages").textContent.includes("second"), el("header-status").textContent.includes("Paused")];
      await poll(true);
      return [...during, el("messages").textContent.includes("second")];
    """)
    assert selected == [False, True, True], (
        "only the region with the selection waits, unless forced"
    )
    activity.say("third")
    scrolled = page.run("""
      getSelection().removeAllRanges();
      const pane = el("messages");
      Object.defineProperty(pane, "scrollHeight", { value: 1000 });
      pane.scrollTop = 40;
      await poll();
      return [el("messages") === pane, el("messages").textContent.includes("third"), el("messages").scrollTop];
    """)
    assert scrolled == [False, True, 40], "messages read further up stay where they are"
    refused = page.run("""
      el("select-pdf-toolkit").click();
      await test.settle();
      return [el("select-pdf-toolkit").checked, el("notice").textContent];
    """)
    assert refused == [True, "Keep at least one project ticked"], "a refused tick is put back"


def test_polls_take_turns_a_hidden_page_asks_nothing_and_a_late_answer_is_dropped(
    page: Page,
) -> None:
    log = page.api.controls.config.agent_log("pdf-toolkit")
    log.parent.mkdir(parents=True)
    log.write_text("from the pdf agent\n")
    page.open()
    turns = page.run("""
      const opened = [test.count(STATE), test.delays()];
      test.hold("/api/state");
      const plain = [poll(), poll()], forced = [poll(true), poll(true)];
      const shared = plain[0] === plain[1] && forced[0] === forced[1] && plain[0] !== forced[0];
      const asked = test.count(STATE);
      test.release();
      await forced[0];
      return { opened, shared, asked, after: test.count(STATE), delays: test.delays() };
    """)
    assert turns == {
        "opened": [1, [2000]], "shared": True, "asked": 2, "after": 3, "delays": [2000],
    }  # fmt: skip
    hidden = page.run("""
      let hidden = true;
      Object.defineProperty(document, "hidden", { get: () => hidden, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      const stopped = test.delays();
      await poll();
      const quiet = test.delays(), before = test.count(STATE);
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      await test.settle();
      const shown = [test.count(STATE) - before, test.delays()];
      const fired = test.fire(2000);
      await test.settle();
      return { stopped, quiet, shown, fired, next: [test.count(STATE) - before, test.delays()] };
    """)
    assert hidden == {
        "stopped": [], "quiet": [], "shown": [1, [2000]], "fired": 1, "next": [2, [2000]],
    }  # fmt: skip
    late = page.run("""
      open("pdf-toolkit");
      await test.settle();
      const own = el("output").textContent;
      test.hold("/api/projects/pdf-toolkit/output");
      const slow = refreshOutput();
      open("slides");
      await test.settle();
      test.release();
      await slow;
      return [own, el("output").textContent];
    """)
    assert late == ["from the pdf agent", "The agent has not written anything yet."]
    slow = page.run("""
      test.hold("/api/state");
      const waiting = poll();
      const allowed = test.timeouts.at(-1).after;
      test.timeouts.at(-1).pass();
      await waiting;
      test.release();
      return [allowed, el("offline").hidden, el("offline").textContent];
    """)
    assert slow == [10000, False, "The miner did not answer in time"]


def test_the_tasks_tab_follows_the_round_and_keeps_what_the_person_was_doing(
    page: Page, monkeypatch: pytest.MonkeyPatch
) -> None:
    activity = page.api.controls.miner.activity
    base, features = "b" * 40, load_spec(practice_root(), "pdf-toolkit").by_priority()
    one, two = features[0].id, features[1].id
    activity.round_opened("pdf-toolkit", 7, datetime.now(UTC) + timedelta(minutes=20), base)
    page.open()
    unknown = page.run("""
      open("pdf-toolkit");
      await click("tab-tasks");
      const hint = el("tasks-panel").textContent.includes("shows once its round's base results are known");
      await poll();
      await test.settle();
      const soon = test.count(TASKS);
      const now = Date.now;
      Date.now = () => now() + 31000;
      await poll();
      await test.settle();
      Date.now = now;
      return [hint, soon, test.count(TASKS)];
    """)
    assert unknown == [True, 1, 2], "asked again only now and then while the base is not known"
    page.client.base = base_of(base, {"pdf-toolkit": [features[0].criteria[0].id]})
    activity.pushed("pdf-toolkit", "d" * 40, 1.0)
    followed = page.run(f"""
      await click("pick-{one}");
      await click("pick-{two}");
      el("own-{two}").open = true;
      el("task-model-{one}").focus();
      el("task-model-{one}").value = "son";
      el("task-rows").scrollTop = 30;
      await poll();
      await test.settle();
      const followed = {{
        asked: test.count(TASKS), known: !el("tasks-panel").textContent.includes("shows once"),
        met: el("tasks-panel").textContent.includes("1 of {len(features[0].criteria)} criteria met"),
        picked: [...ui.drafts["pdf-toolkit"].tasks], own: {{ ...ui.drafts["pdf-toolkit"].task_settings }},
        open: el("own-{two}").open, typed: el("task-model-{one}").value,
        focus: document.activeElement.id, top: el("task-rows").scrollTop,
      }};
      el("up-{two}").focus();
      el("up-{two}").click();
      const moved = document.activeElement.id;
      el("remove-{two}").focus();
      el("remove-{two}").click();
      const removed = document.activeElement.id;
      el("settings-save").focus();
      await click("settings-save");
      const saved = [el("notice").textContent, el("settings-save").disabled, document.activeElement.id];
      await click("pick-{two}");
      el("settings-discard").focus();
      el("settings-discard").click();
      return {{ ...followed, moved, removed, saved, discarded: document.activeElement.id }};
    """)
    assert followed == {
        "asked": 3, "known": True, "met": True, "picked": [one, two],
        "own": {one: {"model": "son"}}, "open": True, "typed": "son",
        "focus": f"task-model-{one}", "top": 30, "moved": f"down-{two}", "removed": f"remove-{one}",
        "saved": ["pdf-toolkit: saved", True, "tab-tasks"], "discarded": "tab-tasks",
    }  # fmt: skip

    def unreadable(project: str) -> dict[str, Any]:
        raise ValueError(f"The spec of {project} cannot be read")

    monkeypatch.setattr(page.api.controls, "tasks", unreadable)
    page.open()
    failed = page.run("""
      open("pdf-toolkit");
      await click("tab-tasks");
      return el("tasks-panel").textContent;
    """)
    assert failed == "The spec of pdf-toolkit cannot be readTry again"
    monkeypatch.undo()
    again = page.run("""
      el("tasks-again").focus();
      await click("tasks-again");
      const listed = [el("task-rows").querySelectorAll(".task-row").length > 0, document.activeElement.id];
      open("slides");
      await test.settle();
      const priority = el("task-priority");
      priority.value = [...priority.options].at(-1).value;
      priority.dispatchEvent(new Event("change"));
      const chosen = priority.value;
      open("pdf-toolkit");
      const other = [el("task-priority").value, el("task-rows").querySelectorAll(".task-row").length > 0];
      open("slides");
      return { listed, chosen, other, back: el("task-priority").value };
    """)
    assert again == {
        "listed": [True, "tab-tasks"], "chosen": "3", "other": ["all", True], "back": "3",
    }  # fmt: skip


def test_a_restarted_miner_is_taken_up_without_a_reload_and_a_stopped_one_is_shown(
    page: Page, monkeypatch: pytest.MonkeyPatch
) -> None:
    control, interface = page.api.controls.miner.control, page.api.page
    page.open()
    interface.token = "the-restarted-miners-token"
    assert page.run("""
      await click("miner-pause");
      return [el("notice").textContent, test.count("GET /"), el("miner-pause").textContent];
    """) == ["", 1, "Resume the miner"]
    assert control.paused
    interface.token = "a-newer-miners-token"
    monkeypatch.setattr(page_module, "PAGE_VERSION", "a-newer-script")
    assert page.run("""
      await click("miner-pause");
      return [el("notice").textContent, test.count("GET /")];
    """) == ["This page is out of date. Reload it and try again.", 2]
    assert control.paused
    stopped = page.run("""
      const badges = () => [...el("header-status").querySelectorAll(".badge:not([hidden])")].map((b) => b.textContent);
      const posts = () => test.requests.filter((made) => made.startsWith("POST")).length;
      test.down = true;
      await poll();
      const down = badges(), before = posts();
      await click("miner-pause");
      const said = [el("notice").textContent, posts() - before];
      test.down = false;
      await poll();
      return { down, said, up: badges() };
    """)
    assert stopped == {
        "down": ["The miner is not running"],
        "said": [f"The miner is not running. {CARRIES_ON}", 0],
        "up": ["Paused"],
    }
    page.open(down=True)
    assert page.run("""
      const waiting = root.textContent;
      test.down = false;
      test.fire(2000);
      await test.settle();
      return [waiting, el("miner-pause").textContent, badge("error").className, badge("scored").className];
    """) == [
        f"The miner is not running. {CARRIES_ON}",
        "Resume the miner",
        "badge bad",
        "badge good",
    ]
