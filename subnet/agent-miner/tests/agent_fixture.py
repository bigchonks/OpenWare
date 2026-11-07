"""Helpers for the agent miner tests: a stub model endpoint that answers in the OpenAI-compatible and
Anthropic shapes, and git with a fixed identity."""

import json
import subprocess
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

STUB_PORT = 4179
GIT = [
    "git",
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@localhost",
    "-c",
    "commit.gpgsign=false",
]


@dataclass
class Step:
    """One scripted model reply."""

    text: str = ""
    calls: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    thinking: str = ""
    stop: str = ""
    status: int = 200


@dataclass
class Seen:
    path: str
    headers: dict[str, str]
    body: dict[str, Any]


def _openai(index: int, step: Step) -> bytes:
    calls = [
        {"id": f"call_{index}_{n}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
        for n, (name, args) in enumerate(step.calls)
    ]  # fmt: skip
    message = {
        "role": "assistant",
        "content": step.text or None,
        **({"tool_calls": calls} if calls else {}),
    }
    finish = "tool_calls" if calls else "stop"
    return json.dumps(
        {"choices": [{"index": 0, "message": message, "finish_reason": finish}]}
    ).encode()


def _event(kind: str, data: dict[str, Any]) -> str:
    return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"


def _anthropic(index: int, step: Step) -> bytes:
    usage = {"input_tokens": 1, "output_tokens": 0}
    start = {"id": f"msg_{index}", "type": "message", "role": "assistant", "model": "stub",
             "content": [], "stop_reason": None, "stop_sequence": None, "usage": usage}  # fmt: skip
    events = [_event("message_start", {"message": start})]
    blocks: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    if step.thinking:
        blocks.append(({"type": "thinking", "thinking": "", "signature": ""}, [
            {"type": "thinking_delta", "thinking": step.thinking},
            {"type": "signature_delta", "signature": f"sig-{index}"},
        ]))  # fmt: skip
    if step.text:
        blocks.append(({"type": "text", "text": ""}, [{"type": "text_delta", "text": step.text}]))
    for n, (name, args) in enumerate(step.calls):
        block = {"type": "tool_use", "id": f"toolu_{index}_{n}", "name": name, "input": {}}
        blocks.append((block, [{"type": "input_json_delta", "partial_json": json.dumps(args)}]))
    for position, (block, deltas) in enumerate(blocks):
        events.append(_event("content_block_start", {"index": position, "content_block": block}))
        events += [_event("content_block_delta", {"index": position, "delta": d}) for d in deltas]
        events.append(_event("content_block_stop", {"index": position}))
    stop = step.stop or ("tool_use" if step.calls else "end_turn")
    details = (
        {"type": "refusal", "category": "cyber", "explanation": "stub"}
        if stop == "refusal"
        else None
    )
    delta = {"stop_reason": stop, "stop_sequence": None, "stop_details": details}
    events += [
        _event("message_delta", {"delta": delta, "usage": {"output_tokens": 5}}),
        _event("message_stop", {}),
    ]
    return "".join(events).encode()


class StubModel:
    def __init__(self, port: int = STUB_PORT) -> None:
        self.script: list[Step] = []
        self.seen: list[Seen] = []
        self.url = f"http://127.0.0.1:{port}"

    def reply(
        self, path: str, headers: dict[str, str], body: dict[str, Any]
    ) -> tuple[int, str, bytes]:
        index = len(self.seen)
        self.seen.append(Seen(path, headers, body))
        step = self.script[index] if index < len(self.script) else Step(text="done")
        if step.status != 200:
            return (
                step.status,
                "application/json",
                b'{"error": {"type": "api_error", "message": "stub"}}',
            )
        if path.endswith("/messages"):
            return 200, "text/event-stream", _anthropic(index, step)
        return 200, "application/json", _openai(index, step)


def handler(stub: StubModel) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            headers = {k.lower(): v for k, v in self.headers.items()}
            status, kind, data = stub.reply(self.path, headers, body)
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *_args: Any) -> None:
            pass

    return Handler


def git(cwd: Path, *args: str) -> str:
    return subprocess.run([*GIT, *args], cwd=cwd, capture_output=True, text=True, check=True).stdout


@contextmanager
def serving(port: int) -> Iterator[StubModel]:
    model = StubModel(port)
    server = ThreadingHTTPServer(("127.0.0.1", port), handler(model))
    thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
    thread.start()
    try:
        yield model
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=10)
