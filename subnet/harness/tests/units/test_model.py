import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

from openware_harness.model import client as client_module
from openware_harness.model.client import ChatClient
from openware_harness.model.connect import FakeChat
from openware_harness.model.fake import FakeModel
from openware_shared.errors import ErrorCode, HarnessError

FINDINGS = {"findings": [{"severity": "low", "summary": "a note"}]}


def serve(status: int, body: dict[str, Any], seen: list[dict[str, Any]]) -> str:
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            seen.append(json.loads(self.rfile.read(length)))
            payload = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *_: object) -> None:
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/v1"


def test_the_fake_model_answers_with_its_audit_or_with_no_findings() -> None:
    chat = FakeChat(FakeModel({"audit": FINDINGS}))
    assert json.loads(chat.complete([{"role": "user", "content": "audit"}]).text) == FINDINGS
    empty = FakeChat(FakeModel({}))
    assert json.loads(empty.complete([]).text) == {"findings": []}


def test_the_client_sends_its_model_and_settings_and_reads_the_reply() -> None:
    seen: list[dict[str, Any]] = []
    url = serve(200, FakeModel({"audit": FINDINGS}).reply({}), seen)
    client = ChatClient(url, model="audit-model", extra={"temperature": 0})
    reply = client.complete([{"role": "user", "content": "hi"}])
    assert json.loads(reply.text) == FINDINGS and reply.usage["total_tokens"] == 1
    assert (seen[0]["model"], seen[0]["temperature"]) == ("audit-model", 0)


@pytest.mark.parametrize(
    ("status", "body", "code"),
    [
        (500, {"error": "overloaded"}, ErrorCode.VALIDATOR_MODEL),
        (429, {"error": "budget used up"}, ErrorCode.VALIDATOR_MODEL_BUDGET),
        (200, {"choices": []}, ErrorCode.VALIDATOR_MODEL),
    ],
)
def test_a_reply_the_client_cannot_use_is_a_model_error(
    monkeypatch: pytest.MonkeyPatch, status: int, body: dict[str, Any], code: ErrorCode
) -> None:
    monkeypatch.setattr(client_module, "RETRY_WAITS", (0, 0))
    seen: list[dict[str, Any]] = []
    client = ChatClient(serve(status, body, seen))
    with pytest.raises(HarnessError) as error:
        client.complete([{"role": "user", "content": "hi"}])
    assert error.value.code is code
    assert len(seen) == (3 if status == 500 else 1), "only what may pass is asked again"
