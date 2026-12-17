"""The API-mode loop against the stub endpoint, in the OpenAI-compatible and Anthropic shapes."""

import time
from pathlib import Path
from typing import Any

import pytest

from harness.tests.model_stub import Step, StubModel
from openware_agent_miner.agents import provider
from openware_agent_miner.config import ApiSettings
from openware_agent_miner.loop import MODEL_RETRIES, RESTARTED, STOPPED, ApiAgent
from openware_agent_miner.providers.anthropic import FALLBACK_BETA
from openware_agent_miner.tools import RepoTools
from openware_agent_miner.turns import ModelError, ToolResult, ToolSpec

MAIN = "tools/pdf-toolkit/src/main.tsx"


def agent(
    stub: StubModel, clone: Path, settings: ApiSettings, steps: int = 20, **options: Any
) -> ApiAgent:
    checks: list[str] = []
    tools = RepoTools(
        clone, "tools/pdf-toolkit", lambda: checks.append("run") or "all passed", clone / "c.log"
    )
    options.setdefault("sleep", lambda _s: None)
    return ApiAgent(provider(settings, tools.specs(), clone), tools, steps, **options)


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
    assert run.note.startswith("Model error") and len(stub.seen) == 3, "no wait past the deadline"
    stub.seen.clear()
    stub.script = [Step(status=500)] * 9
    waits: list[float] = []
    run = agent(stub, clone, settings, sleep=waits.append).work("task", None, float("inf"))
    assert run.note.startswith("Model error") and waits == list(MODEL_RETRIES)
    assert len(stub.seen) == len(MODEL_RETRIES) + 1, "an agent without a deadline gives up too"


@pytest.mark.parametrize("shape", ["anthropic", "openai"])
def test_an_error_that_cannot_pass_is_not_tried_again(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch, shape: str
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    settings = (
        ApiSettings(base_url=stub.url)
        if shape == "anthropic"
        else ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    )
    stub.script = [Step(status=401, error="invalid x-api-key")]
    run = agent(stub, clone, settings).work("task", None, time.monotonic() + 3600)
    assert run.note.startswith("Model error") and "401" in run.note
    assert len(stub.seen) == 1


def test_a_reply_that_breaks_off_is_asked_for_again(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    stub.script = [Step(text="Half of a", cut=True), Step(calls=[("finish", {"summary": "ok"})])]
    log = clone / ".agent-miner/agent.log"
    runner = agent(stub, clone, ApiSettings(base_url=stub.url), transcript=log)
    run = runner.work("task", None, time.monotonic() + 3600)
    assert (run.summary, run.note) == ("ok", "The agent finished")
    assert len(stub.seen[1].body["messages"]) == 1, "the broken reply is not part of the history"
    assert "trying again in 5 s" in log.read_text()


def test_the_servers_own_wait_is_kept_up_to_a_limit(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    stub.script = [
        Step(status=429, headers={"retry-after": "45"}),
        Step(status=529, headers={"retry-after": "4000"}),
        Step(calls=[("finish", {"summary": "ok"})]),
    ]
    waits: list[float] = []
    runner = agent(stub, clone, ApiSettings(base_url=stub.url), sleep=waits.append)
    assert runner.work("task", None, float("inf")).summary == "ok"
    assert waits == [45.0, 300.0]


def test_a_stop_from_the_page_ends_the_wait_for_another_try(stub: StubModel, clone: Path) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [Step(status=500)] * 3
    runner = agent(stub, clone, settings, sleep=lambda _s: runner.stop())
    assert runner.work("task", None, float("inf")).note == STOPPED and len(stub.seen) == 1


def test_an_answer_that_is_no_chat_completion_is_a_model_error(
    stub: StubModel, clone: Path
) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    for body in ("<html>Bad gateway</html>", '{"choices": [{"message": "text"}]}'):
        stub.seen.clear()
        stub.script = [Step(body=body), Step(calls=[("finish", {"summary": "ok"})])]
        assert agent(stub, clone, settings).work("t", None, time.monotonic() + 60).summary == "ok"
    stub.script = [Step(body="<html>Bad gateway</html>")] * 9
    run = agent(stub, clone, settings).work("task", None, time.monotonic() + 60)
    assert run.note.startswith("Model error: The endpoint's answer cannot be read")


@pytest.mark.parametrize("shape", ["anthropic", "openai"])
def test_a_conversation_that_outgrew_the_model_starts_afresh_from_the_task(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch, shape: str
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    if shape == "anthropic":
        settings = ApiSettings(base_url=stub.url)
        too_long = "prompt is too long: 1000001 tokens > 1000000 maximum"
    else:
        settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
        too_long = "This model's maximum context length is 8192 tokens."
    stub.script = [
        Step(calls=[("list_files", {})]),
        Step(status=400, error=too_long),
        Step(calls=[("finish", {"summary": "ok"})]),
    ]
    run = agent(stub, clone, settings).work("The task", None, time.monotonic() + 3600)
    assert run.summary == "ok" and len(stub.seen) == 3
    opening = [m for m in stub.seen[2].body["messages"] if m["role"] != "system"]
    assert len(opening) == 1 and "The task" in str(opening) and RESTARTED in str(opening)
    stub.seen.clear()
    stub.script = [Step(status=400, error=too_long)]
    run = agent(stub, clone, settings).work("The task", None, time.monotonic() + 3600)
    assert run.note.startswith("Model error") and len(stub.seen) == 1, "a task that cannot fit"


def test_a_conversation_over_the_token_limit_starts_afresh_and_usage_is_logged(
    stub: StubModel, clone: Path
) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [
        Step(calls=[("list_files", {})], tokens=60),
        Step(calls=[("list_files", {})], tokens=120),
        Step(calls=[("list_files", {})], tokens=40),
        Step(calls=[("finish", {"summary": "ok"})], tokens=60),
    ]
    log = clone / ".agent-miner/agent.log"
    runner = agent(stub, clone, settings, transcript=log, max_context_tokens=100)
    assert runner.work("The task", "The findings", time.monotonic() + 60).summary == "ok"
    roles = [[m["role"] for m in seen.body["messages"]] for seen in stub.seen]
    grown = ["system", "user", "assistant", "tool"]
    assert roles == [["system", "user"], grown, ["system", "user"], grown], "125 is over 100"
    opening = stub.seen[2].body["messages"][1]["content"]
    assert opening == f"The task\n\nThe findings\n\n{RESTARTED}"
    assert "  tokens: 120 in, 5 out" in log.read_text().splitlines()


def test_a_task_that_is_over_the_token_limit_by_itself_is_not_started_afresh_in_a_circle(
    stub: StubModel, clone: Path
) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [
        Step(calls=[("list_files", {})], tokens=500),
        Step(calls=[("list_files", {})], tokens=600),
        Step(calls=[("finish", {"summary": "ok"})], tokens=700),
    ]
    runner = agent(stub, clone, settings, max_context_tokens=100)
    assert runner.work("The task", None, time.monotonic() + 60).summary == "ok"
    assert [len(seen.body["messages"]) for seen in stub.seen] == [2, 4, 6]


def test_the_prompt_cache_lasts_an_hour_when_the_check_takes_long(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    settings = ApiSettings(base_url=stub.url)
    for check_seconds, cache in ((600.0, {"type": "ephemeral", "ttl": "1h"}), (90.0, None)):
        stub.seen.clear()
        provider(settings, [], clone, check_seconds).send([], "hello", 30)
        assert stub.seen[0].body["cache_control"] == (cache or {"type": "ephemeral"})


def test_half_a_character_from_the_model_does_not_end_the_run(stub: StubModel, clone: Path) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    stub.script = [Step(text="half \ud83d of a pair")]
    log = clone / ".agent-miner/agent.log"
    run = agent(stub, clone, settings, transcript=log).work("t", None, time.monotonic() + 60)
    assert run.note == "The agent ended its turn" and "\\ud83d" in log.read_text()
    stub.seen.clear()
    stub.script = [
        Step(text="half \ud83d of a pair", calls=[("read_file", {"path": "../\ud83d"})]),
        Step(calls=[("finish", {"summary": "ok"})]),
    ]
    run = agent(stub, clone, settings).work("t", None, time.monotonic() + 60)
    assert run.note == "The agent finished" and len(stub.seen) == 2, run.note
    said, refusal = stub.seen[1].body["messages"][2:]
    assert said["content"] == "half ? of a pair", "the history goes out without the half"
    assert refusal["content"].startswith("Error: ../?: give a path inside the repository")


def test_half_a_character_goes_to_anthropic_without_the_half(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    stub.script = [
        Step(thinking="plan", text="half \ud83d of a pair", calls=[("read_file", {"path": MAIN})])
    ]
    model = provider(ApiSettings(base_url=stub.url), [], clone)
    turn = model.send([], "task \ud83d", 30)
    model.send([ToolResult(turn.calls[0].id, "read \udc00")], "go \ud83d on", 30)
    first, second = (seen.body["messages"] for seen in stub.seen)
    assert first[0]["content"] == [{"type": "text", "text": "task ?"}]
    assert second[0] == first[0]
    thinking, said, call = second[1]["content"]
    assert thinking == {"type": "thinking", "thinking": "plan", "signature": "sig-0"}
    assert said == {"type": "text", "text": "half ? of a pair"}
    assert call["id"] == "toolu_0_0" and call["input"] == {"path": MAIN}
    result, text = second[2]["content"]
    assert result["content"] == "read ?" and text == {"type": "text", "text": "go ? on"}


def test_a_request_that_cannot_be_encoded_is_not_tried_again(
    stub: StubModel, clone: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key")
    odd = ToolSpec("odd", "half \ud83d of a pair", {})
    with pytest.raises(ModelError, match="cannot be encoded") as raised:
        provider(ApiSettings(base_url=stub.url), [odd], clone).send([], "hello", 30)
    assert not raised.value.retryable and not stub.seen


def test_a_new_conversation_opens_with_the_task_and_the_findings_and_a_later_run_with_the_findings(
    stub: StubModel, clone: Path
) -> None:
    settings = ApiSettings(provider="openai", model="m", base_url=f"{stub.url}/v1")
    runner = agent(stub, clone, settings)
    runner.work("The task", "The findings", time.monotonic() + 60)
    runner.work("The task", "More findings", time.monotonic() + 60)
    first, second = (seen.body["messages"] for seen in stub.seen)
    assert first[1:] == [{"role": "user", "content": "The task\n\nThe findings"}]
    assert second[-1] == {"role": "user", "content": "More findings"}
    assert len(second) == 4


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
