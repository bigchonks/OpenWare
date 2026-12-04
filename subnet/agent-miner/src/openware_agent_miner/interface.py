"""The miner's page while `agent-miner run` or `round` runs, and the JSON API behind it. Only
requests addressed to this computer are answered, so another website cannot reach it through a
name that points here. A change needs the token that only the page holds, sent in a header that
another website's form or link cannot add."""

import hmac
import json
import re
import secrets
import threading
import traceback
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from openware_agent_miner.controls import MinerControls
from openware_agent_miner.page import page_html
from openware_shared.errors import HarnessError

LOCAL_NAMES = frozenset({"localhost", "127.0.0.1", "::1"})
BODY_LIMIT = 256 * 1024
TOKEN_HEADER = "X-Miner-Token"  # noqa: S105 - the header's name, not a token
PROJECT = r"(?P<project>[A-Za-z0-9][A-Za-z0-9._-]*)"

Read = Callable[[dict[str, str]], Any]
Write = Callable[[dict[str, str], dict[str, Any]], None]


@dataclass(frozen=True, slots=True)
class Response:
    status: int
    body: str = ""
    kind: str = "application/json"
    nonce: str = ""


def _json(status: int, data: Any) -> Response:
    return Response(status, json.dumps(data))


def _error(status: int, message: str) -> Response:
    return _json(status, {"error": message})


def _route(path: str) -> re.Pattern[str]:
    return re.compile(path.replace("{project}", PROJECT))


class Interface:
    def __init__(self, controls: MinerControls, *, title: str, repo: Path) -> None:
        self.controls, self.title, self.repo = controls, title, repo
        self.token = secrets.token_urlsafe(24)
        self._server: ThreadingHTTPServer | None = None
        c = controls
        self.reads: list[tuple[re.Pattern[str], Read]] = [
            (_route("/api/state"), lambda _: c.state()),
            (_route("/api/projects/{project}/tasks"), lambda m: c.tasks(m["project"])),
            (_route("/api/projects/{project}/output"), lambda m: {"text": c.output(m["project"])}),
            (_route("/api/projects/{project}/check"), lambda m: c.last_check(m["project"])),
            (
                _route("/api/projects/{project}/records/(?P<number>[0-9]{1,6})"),
                lambda m: c.record(m["project"], int(m["number"])),
            ),
        ]
        self.writes: list[tuple[re.Pattern[str], Write]] = [
            (_route("/api/miner"), lambda _, body: c.set_miner(body)),
            (_route("/api/projects/{project}"), lambda m, body: c.set_project(m["project"], body)),
            (
                _route("/api/projects/{project}/action"),
                lambda m, body: c.act(m["project"], str(body.get("action", ""))),
            ),
        ]

    def start(self, host: str, port: int) -> str:
        """Serves the page in the background and returns its address. Raises OSError when the port
        is taken."""
        server = ThreadingHTTPServer((host, port), _handler(self))
        server.daemon_threads = True
        self._server = server
        threading.Thread(target=server.serve_forever, name="miner-page", daemon=True).start()
        shown = "localhost" if host in ("0.0.0.0", "::", "") else host  # noqa: S104
        return f"http://{shown}:{server.server_address[1]}"

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()

    def page(self) -> Response:
        nonce = secrets.token_urlsafe(16)
        html = page_html(title=self.title, repo=self.repo, token=self.token, nonce=nonce)
        return Response(200, html, "text/html; charset=utf-8", nonce)

    def get(self, path: str) -> Response:
        if path == "/":
            return self.page()
        for pattern, read in self.reads:
            if found := pattern.fullmatch(path):
                return self._call(read, found.groupdict())
        return _error(404, "Not found")

    def post(self, path: str, token: str, kind: str, body: bytes) -> Response:
        if not hmac.compare_digest(token, self.token):
            return _error(403, "This page is out of date. Reload it and try again.")
        if kind.partition(";")[0].strip() != "application/json":
            return _error(415, "Send JSON")
        try:
            data = json.loads(body or b"{}")
        except ValueError:
            return _error(400, "The request is not valid JSON")
        if not isinstance(data, dict):
            return _error(400, "Send a JSON object")
        for pattern, write in self.writes:
            if found := pattern.fullmatch(path):
                return self._call(_saving(write, data), found.groupdict())
        return _error(404, "Not found")

    @staticmethod
    def _call(action: Read, groups: dict[str, str]) -> Response:
        try:
            return _json(200, action(groups))
        except LookupError as problem:
            return _error(404, str(problem).strip("'\""))
        except ValueError as problem:
            return _error(400, str(problem))
        except HarnessError as problem:
            return _error(500, problem.message)
        except Exception as problem:
            # The page gets an answer it can show, and the terminal the fault's trace.
            traceback.print_exc()
            return _error(500, f"The miner hit a fault: {problem or type(problem).__name__}")


def _saving(write: Write, data: dict[str, Any]) -> Read:
    def run(groups: dict[str, str]) -> Any:
        write(groups, data)
        return {"ok": True}

    return run


def local(host_header: str) -> bool:
    return (urlsplit(f"//{host_header}").hostname or "") in LOCAL_NAMES


def _handler(interface: Interface) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def _send(self, response: Response) -> None:
            data = response.body.encode("utf-8")
            script = f"'nonce-{response.nonce}'" if response.nonce else "'none'"
            self.send_response(response.status)
            self.send_header("Content-Type", response.kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                f"default-src 'none'; style-src 'unsafe-inline'; script-src {script}; "
                "connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
            )
            self.end_headers()
            with suppress(ConnectionError):
                self.wfile.write(data)

        def _local(self) -> bool:
            if local(self.headers.get("Host", "")):
                return True
            self._send(_error(421, "Open the page at http://localhost or http://127.0.0.1."))
            return False

        def do_GET(self) -> None:
            if self._local():
                self._send(interface.get(urlsplit(self.path).path))

        def do_POST(self) -> None:
            if not self._local():
                return
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = -1
            if not 0 <= length <= BODY_LIMIT:
                self._send(_error(413, "The request is too large"))
                return
            body = self.rfile.read(length)
            token = self.headers.get(TOKEN_HEADER, "")
            kind = self.headers.get("Content-Type", "")
            self._send(interface.post(urlsplit(self.path).path, token, kind, body))

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002 - the base's name
            """Quiet: the miner's terminal shows its own messages, not page requests."""

    return Handler
