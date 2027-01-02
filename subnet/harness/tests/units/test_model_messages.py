import pytest

from harness.tests.model_stub import Step, serving
from openware_harness.model import client as client_module
from openware_harness.model.config import ModelConfig
from openware_harness.model.connect import direct_client
from openware_shared.errors import ErrorCode, HarnessError

AUDIT = [
    {"role": "system", "content": "Be brief."},
    {"role": "user", "content": "Audit this."},
]


def anthropic(url: str, **changes: object) -> ModelConfig:
    values: dict[str, object] = {
        "api": "anthropic",
        "url": url,
        "name": "claude-test",
        "api_key": "key-1",
    }
    return ModelConfig(**(values | changes))  # type: ignore[arg-type]


def test_an_anthropic_style_endpoint_gets_the_request_and_its_reply_is_read() -> None:
    with serving() as stub:
        stub.script = [Step(text='{"findings": []}', thinking="checking")]
        reply = direct_client(anthropic(stub.url)).complete(AUDIT)
    assert reply.text == '{"findings": []}'
    assert reply.usage["output_tokens"] == 5
    [seen] = stub.seen
    assert seen.path == "/v1/messages"
    assert seen.headers["authorization"] == "Bearer key-1"
    assert seen.body["model"] == "claude-test" and seen.body["stream"] is True
    assert seen.body["system"] == "Be brief."
    assert seen.body["messages"] == [{"role": "user", "content": "Audit this."}]
    assert seen.body["max_tokens"] == 32000
    assert seen.body["thinking"] == {"type": "adaptive"}


def test_request_settings_are_merged_and_a_null_removes_a_default() -> None:
    settings = {"thinking": None, "max_tokens": 4000, "output_config": {"effort": "low"}}
    with serving() as stub:
        direct_client(anthropic(stub.url, settings=settings)).complete(AUDIT)
    [seen] = stub.seen
    assert "thinking" not in seen.body
    assert (seen.body["max_tokens"], seen.body["output_config"]) == (4000, {"effort": "low"})


def test_failures_read_like_the_chat_clients_so_the_audit_retries_the_same_ones() -> None:
    with serving() as stub:
        stub.script = [Step(status=529, error="Overloaded"), Step(status=400, error="bad model")]
        client = direct_client(anthropic(stub.url), quick=True)
        with pytest.raises(HarnessError) as overloaded:
            client.complete(AUDIT)
        with pytest.raises(HarnessError) as refused:
            client.complete(AUDIT)
        closed = stub.url
    assert overloaded.value.message.startswith("Model returned 529")
    assert refused.value.message.startswith("Model returned 400") and len(stub.seen) == 2
    with pytest.raises(HarnessError) as unreachable:
        direct_client(anthropic(closed), quick=True).complete(AUDIT)
    assert unreachable.value.message.startswith("Model request failed")


@pytest.mark.parametrize("api", ["anthropic", "openai"])
def test_an_endpoint_that_is_away_for_minutes_is_asked_again(
    monkeypatch: pytest.MonkeyPatch, api: str
) -> None:
    waited: list[float] = []
    monkeypatch.setattr(client_module.time, "sleep", waited.append)
    with serving() as stub:
        stub.script = [Step(status=503, error="Unavailable") for _ in client_module.RETRY_WAITS]
        config = anthropic(f"{stub.url}/v1" if api == "openai" else stub.url, api=api)
        assert direct_client(config).complete(AUDIT).text == "done"
    assert waited == list(client_module.RETRY_WAITS) and sum(waited) > 300


def test_an_anthropic_style_endpoint_without_a_key_is_a_configuration_problem() -> None:
    with serving() as stub, pytest.raises(HarnessError) as missing:
        direct_client(anthropic(stub.url, api_key=""), quick=True).complete(AUDIT)
    assert missing.value.code == ErrorCode.VALIDATOR_CONFIG and stub.seen == []


def test_an_openai_style_endpoint_is_sent_its_key_only_when_there_is_one() -> None:
    with serving() as stub:
        for key in ("key-2", ""):
            config = ModelConfig(api="openai", url=f"{stub.url}/v1", name="m", api_key=key)
            assert direct_client(config).complete(AUDIT).text == "done"
    keyed, keyless = stub.seen
    assert keyed.path == "/v1/chat/completions"
    assert keyed.headers["authorization"] == "Bearer key-2"
    assert "authorization" not in keyless.headers


def test_only_the_anthropic_style_may_leave_the_url_to_its_default() -> None:
    assert ModelConfig(api="anthropic", name="claude-test").configured
    assert not ModelConfig(api="openai", name="m").configured
    assert not ModelConfig(api="anthropic").configured
