"""The only network path out of the agent sandbox: forwards chat requests to the pinned model."""

import argparse
import json
import os
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import httpx

from suite_harness.model.fake import FakeModel


@dataclass
class Budget:
    max_requests: int
    max_tokens: int
    requests: int = 0
    tokens: int = 0
    lock: threading.Lock = field(default_factory=threading.Lock)

    def take(self) -> bool:
        with self.lock:
            if self.requests >= self.max_requests or self.tokens >= self.max_tokens:
                return False
            self.requests += 1
            return True

    def spend(self, usage: dict[str, Any] | None) -> None:
        with self.lock:
            self.tokens += int((usage or {}).get("total_tokens", 0))


@dataclass
class Upstream:
    """The pinned model: its endpoint, name and the settings every request is forced to use."""

    url: str
    model: str
    api_key: str
    settings: dict[str, Any]
    fake: FakeModel | None = None

    def forward(self, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        request: dict[str, Any] = {
            k: body[k] for k in ("messages", "tools", "tool_choice") if k in body
        }
        request |= self.settings | {"model": self.model}
        if self.fake is not None:
            return 200, self.fake.reply(request)
        response = httpx.post(
            f"{self.url.rstrip('/')}/chat/completions",
            json=request,
            headers={"Authorization": f"Bearer {self.api_key}"},
            timeout=180,
        )
        try:
            return response.status_code, response.json()
        except ValueError:
            return 502, {"error": response.text[:500]}


def handler(upstream: Upstream, budget: Budget) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path == "/health":
                self._send(200, {"requests": budget.requests, "tokens": budget.tokens})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self) -> None:
            if self.path.rstrip("/") not in ("/v1/chat/completions", "/chat/completions"):
                self._send(404, {"error": "only chat completions are allowed"})
                return
            if not budget.take():
                self._send(429, {"error": "model budget exhausted for this evaluation"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            try:
                body = json.loads(self.rfile.read(min(length, 20_000_000)))
                status, data = upstream.forward(body)
            except (ValueError, httpx.HTTPError) as error:
                self._send(502, {"error": f"upstream failed: {error}"})
                return
            budget.spend(data.get("usage"))
            self._send(status, data)

        def _send(self, status: int, data: dict[str, Any]) -> None:
            payload = json.dumps(data).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *_: object) -> None:
            return

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--max-requests", type=int, default=2000)
    parser.add_argument("--max-tokens", type=int, default=20_000_000)
    args = parser.parse_args()
    fake_script = os.environ.get("SUITE_MODEL_FAKE")
    upstream = Upstream(
        url=os.environ.get("SUITE_MODEL_URL", ""),
        model=os.environ.get("SUITE_MODEL", ""),
        api_key=os.environ.get("SUITE_MODEL_API_KEY", ""),
        settings=json.loads(os.environ.get("SUITE_MODEL_SETTINGS", "{}")),
        fake=FakeModel.load(Path(fake_script)) if fake_script else None,
    )
    budget = Budget(args.max_requests, args.max_tokens)
    ThreadingHTTPServer(("0.0.0.0", args.port), handler(upstream, budget)).serve_forever()  # noqa: S104


if __name__ == "__main__":
    main()
