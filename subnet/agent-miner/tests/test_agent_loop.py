"""The API-mode loop against the stub endpoint, in the OpenAI-compatible and Anthropic shapes."""

import time
from pathlib import Path

import pytest
from agent_fixture import Step, StubModel

from suite_agent_miner.agents import provider
from suite_agent_miner.config import ApiSettings
from suite_agent_miner.loop import STOPPED, ApiAgent
from suite_agent_miner.providers.anthropic import FALLBACK_BETA
from suite_agent_miner.tools import RepoTools

MAIN = "tools/pdf-toolkit/src/main.tsx"


def agent(stub: StubModel, clone: Path, settings: ApiSettings, steps: int = 20) -> ApiAgent:
    checks: list[str] = []
    tools = RepoTools(
        clone, "tools/pdf-toolkit", lambda: checks.append("run") or "all passed", clone / "c.log"
    )
    return ApiAgent(provider(settings, tools.specs(), clone), tools, steps, sleep=lambda _s: None)


def test_openai_shape(stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUB_KEY", "key-1")
    settings = ApiSettings(
        provider="openai", model="m", key_env="STUB_KEY", base_url=f"{stub.url}/v1"
    )
    stub.script = [
        Step(
            calls=[
                ("read_file", {"path": MAIN}),
                ("write_file", {"path": "tools/pdf-toolkit/src/a.ts", "content": "x\n"}),
            ]
        ),
        Step(calls=[("run_checks", {})]),
        Step(calls=[("finish", {"summary": "Added a.ts"})]),
    ]
    run = agent(stub, clone, settings).work("Do the task", None, time.monotonic() + 60)
    assert (run.summary, run.note) == ("Added a.ts", "The agent finished")
    assert (clone / "tools/pdf-toolkit/src/a.ts").read_text() == "x\n"
    first, second, third = (seen.body for seen in stub.seen)
    assert stub.seen[0].path == "/v1/chat/completions"
    assert stub.seen[0].headers["authorization"] == "Bearer key-1"
    assert first["model"] == "m" and first["tool_choice"] == "auto"
    assert [m["role"] for m in first["messages"]] == ["system", "user"]
    assert {t["function"]["name"] for t in first["tools"]} >= {"read_file", "run_checks", "finish"}
    tool_messages = [m for m in second["messages"] if m["role"] == "tool"]
    assert [m["tool_call_id"] for m in tool_messages] == ["call_0_0", "call_0_1"]
    assert "const b = 2;" in tool_messages[0]["content"]
    assert third["messages"][-1] == {
        "role": "tool",
        "tool_call_id": "call_1_0",
        "content": "all passed",
    }


def test_anthropic_shape_keeps_thinking_and_continues(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key-2")
    settings = ApiSettings(base_url=stub.url, effort="xhigh")
    stub.script = [
        Step(
            thinking="plan",
            text="Editing",
            calls=[
                ("edit_file", {"path": MAIN, "old": "const b", "new": "const c"}),
                ("read_file", {"path": "../x"}),
            ],
        ),
        Step(calls=[("finish", {"summary": "Renamed b"})]),
        Step(text="Nothing left"),
    ]
    miner = agent(stub, clone, settings)
    run = miner.work("Do the task", None, time.monotonic() + 60)
    assert run.summary == "Renamed b"
    assert "const c = 2;" in (clone / MAIN).read_text()
    seen = stub.seen[0]
    assert seen.path == "/v1/messages" and seen.headers["authorization"] == "Bearer key-2"
    assert FALLBACK_BETA in seen.headers["anthropic-beta"]
    body = seen.body
    assert body["fallbacks"] == "default" and body["thinking"] == {"type": "adaptive"}
    assert body["output_config"] == {"effort": "xhigh"} and body["cache_control"] == {
        "type": "ephemeral"
    }
    assert body["model"] == "claude-opus-5-5" and body["stream"] is True
    assert all(t["eager_input_streaming"] for t in body["tools"])
    second = stub.seen[1].body["messages"]
    assert second[1]["content"][0] == {"type": "thinking", "thinking": "plan", "signature": "sig-0"}
    results = second[2]["content"]
    assert [r["tool_use_id"] for r in results] == ["toolu_0_0", "toolu_0_1"]
    assert [r["is_error"] for r in results] == [False, True]
    again = miner.work("Do the task", "The check failed: lint", time.monotonic() + 60)
    assert again.note == "The agent ended its turn" and again.summary == "Nothing left"
    third = stub.seen[2].body["messages"]
    assert third[:3] == second and len(third) == 5
    assert third[-1]["content"][0]["tool_use_id"] == "toolu_1_0"
    assert third[-1]["content"][-1] == {"type": "text", "text": "The check failed: lint"}


def test_refusal_ends_the_run_and_answers_its_calls_later(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    stub.script = [Step(calls=[("read_file", {"path": MAIN})], stop="refusal"), Step(text="ok")]
    miner = agent(stub, clone, ApiSettings(base_url=stub.url, fallbacks=False))
    run = miner.work("task", None, time.monotonic() + 60)
    assert run.note == "The model declined the request (cyber)"
    assert "anthropic-beta" not in stub.seen[0].headers and "fallbacks" not in stub.seen[0].body
    miner.work("task", "fix", time.monotonic() + 60)
    answer = stub.seen[1].body["messages"][-1]["content"]
    assert answer[0]["is_error"] is True and answer[0]["tool_use_id"] == "toolu_0_0"


def test_cut_off_calls_are_not_run(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    write = ("write_file", {"path": "tools/pdf-toolkit/src/b.ts", "content": "x"})
    stub.script = [Step(calls=[write], stop="max_tokens"), Step(text="ok")]
    agent(stub, clone, ApiSettings(base_url=stub.url)).work("task", None, time.monotonic() + 60)
    assert not (clone / "tools/pdf-toolkit/src/b.ts").exists()
    assert "output limit" in stub.seen[1].body["messages"][-1]["content"][0]["content"]


def test_model_errors_are_retried_then_reported(stub: StubModel, clone: Path) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [Step(status=500), Step(calls=[("finish", {"summary": "ok"})])]
    assert agent(stub, clone, settings).work("task", None, time.monotonic() + 60).summary == "ok"
    stub.seen.clear()
    stub.script = [Step(status=500)] * 3
    run = agent(stub, clone, settings).work("task", None, time.monotonic() + 60)
    assert run.note.startswith("Model error") and len(stub.seen) == 3


def test_turn_limit_and_deadline(stub: StubModel, clone: Path) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [Step(calls=[("list_files", {})])] * 5
    assert agent(stub, clone, settings, steps=2).work("t", None, time.monotonic() + 60).note == (
        "Stopped after 2 model turns"
    )
    assert (
        agent(stub, clone, settings).work("t", None, time.monotonic() - 1).note
        == "Stopped at the deadline"
    )


def test_a_stopped_api_agent_ends_its_run_and_goes_on_later(stub: StubModel, clone: Path) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [Step(text="done")]
    runner = agent(stub, clone, settings)
    runner.stop()
    assert runner.work("t", None, time.monotonic() + 60).note == STOPPED and not stub.seen
    assert runner.work("t", None, time.monotonic() + 60).note == "The agent ended its turn"
