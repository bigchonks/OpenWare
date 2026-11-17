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
    error: str = "stub"
    """The message of the error a status other than 200 answers with."""
    headers: dict[str, str] = field(default_factory=dict)
    cut: bool = False
    """The connection closes after half of the reply."""
    body: str | None = None
    """What the endpoint answers with in place of a model's reply, such as a proxy's own page."""
    tokens: int = 0
    """The input tokens the reply reports; 0 reports the least a reply can."""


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
    reply: dict[str, Any] = {"choices": [{"index": 0, "message": message, "finish_reason": finish}]}
    if step.tokens:
        reply["usage"] = {
            "prompt_tokens": step.tokens,
            "completion_tokens": 5,
            "total_tokens": step.tokens + 5,
        }
    return json.dumps(reply).encode()


def _event(kind: str, data: dict[str, Any]) -> str:
    return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"


def _anthropic(index: int, step: Step) -> bytes:
    usage = {"input_tokens": step.tokens or 1, "output_tokens": 0}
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
    def __init__(self) -> None:
        self.script: list[Step] = []
        self.seen: list[Seen] = []
        self.url = ""
        """Where the endpoint answers, once it is served."""

    def reply(
        self, path: str, headers: dict[str, str], body: dict[str, Any]
    ) -> tuple[Step, str, bytes]:
        index = len(self.seen)
        self.seen.append(Seen(path, headers, body))
        step = self.script[index] if index < len(self.script) else Step(text="done")
        if step.status != 200:
            error = {"type": "error", "error": {"type": "api_error", "message": step.error}}
            return step, "application/json", json.dumps(error).encode()
        if step.body is not None:
            return step, "text/html", step.body.encode()
        if path.endswith("/messages"):
            return step, "text/event-stream", _anthropic(index, step)
        return step, "application/json", _openai(index, step)


def handler(stub: StubModel) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            headers = {k.lower(): v for k, v in self.headers.items()}
            step, kind, data = stub.reply(self.path, headers, body)
            self.send_response(step.status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            for name, value in step.headers.items():
                self.send_header(name, value)
            self.end_headers()
            if step.cut:
                self.wfile.write(data[: len(data) // 2])
                self.close_connection = True
                return
            self.wfile.write(data)

        def log_message(self, *_args: Any) -> None:
            pass

    return Handler


def git(cwd: Path, *args: str) -> str:
    return subprocess.run([*GIT, *args], cwd=cwd, capture_output=True, text=True, check=True).stdout


@contextmanager
def serving(port: int = 0) -> Iterator[StubModel]:
    """The stub endpoint on `port`, or on one the system picks, so it runs beside anything else
    on the machine."""
    model = StubModel()
    server = ThreadingHTTPServer(("127.0.0.1", port), handler(model))
    model.url = f"http://127.0.0.1:{server.server_port}"
    thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
    thread.start()
    try:
        yield model
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=10)
