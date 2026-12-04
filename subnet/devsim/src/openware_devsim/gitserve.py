"""Git smart HTTP through `git http-backend`, run as CGI for each request."""

import asyncio
import logging
import os
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from pathlib import Path

from fastapi import Request
from fastapi.responses import Response, StreamingResponse
from starlette.types import Receive, Scope, Send

from openware_devsim.body import read_body
from openware_devsim.gitrepo import DIRECT_REFS
from openware_harness.git import run_git
from openware_harness.local.run import kill_group, new_group

log = logging.getLogger("openware_devsim.git")

MAX_BODY = 64 * 1024 * 1024
"""The most a git request may send when the repository sets no limit on a push."""
COMMANDS_BYTES = 64 * 1024
"""Room for what a push sends before its pack: the refs it updates."""
GIT_REQUESTS = 8
"""How many git requests are served at once; more wait their turn. Each is a git process, and a
clone packs the repository, so this is kept above the miners that clone at once and no higher."""
GIT_SECONDS = 3600
"""How long one git request may take before its process is ended."""
CHUNK = 64 * 1024
CLIENT_GONE = 499
"""The status of an answer nobody is left to read, as nginx names it."""


@dataclass(frozen=True, slots=True)
class GitLimits:
    body: int
    """The most bytes a git request may send."""
    slots: asyncio.Semaphore


def git_limits(repo: Path) -> GitLimits:
    """The limits of one server. A request is held in memory before git reads it, so it may be no
    longer than git accepts: the repository's receive.maxInputSize, written when it was made."""
    largest = ""
    if repo.is_dir():
        asked = ("config", "--type=int", "--get", "receive.maxInputSize")
        largest = run_git(repo, *asked, check=False).strip()
    limit = int(largest) + COMMANDS_BYTES if largest.isdigit() and int(largest) > 0 else MAX_BODY
    return GitLimits(limit, asyncio.Semaphore(GIT_REQUESTS))


def request_config(miner: str, direct: bool = False) -> dict[str, str]:
    """Git settings for one request, given through the environment so that the server's own git
    work in the repository keeps its settings. Files are served through the smart protocol only,
    whose answers leave hidden refs out, and a push sees and updates no ref but the miner's own:
    git reads the entries last first, so the miner's own refs are named after the rest. Direct
    refs are hidden from fetches here as well, for a repository made before there were any."""
    settings = [
        ("http.getanyfile", "false"),
        ("uploadpack.hideRefs", DIRECT_REFS),
        ("receive.hideRefs", "refs/devsim"),
        ("receive.hideRefs", "refs/heads/miners"),
        ("receive.hideRefs", DIRECT_REFS),
    ]
    if miner:
        settings.append(("receive.hideRefs", f"!refs/heads/miners/{miner}/"))
    if miner and direct:
        settings.append(("receive.hideRefs", f"!{DIRECT_REFS}/{miner}/"))
    env = {"GIT_CONFIG_COUNT": str(len(settings))}
    for index, (key, value) in enumerate(settings):
        env[f"GIT_CONFIG_KEY_{index}"] = key
        env[f"GIT_CONFIG_VALUE_{index}"] = value
    return env


def cgi_env(
    request: Request, root: Path, path: str, body: bytes, extra: dict[str, str]
) -> dict[str, str]:
    """The environment of git http-backend for one request. The client's Git-Protocol header is
    not passed on: protocol version 2 hands out any commit asked for by its hash, hidden or not,
    and without the header git answers in the first version, which refuses those."""
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "GIT_PROJECT_ROOT": str(root),
        "GIT_HTTP_EXPORT_ALL": "1",
        "PATH_INFO": f"/{path}",
        "REQUEST_METHOD": request.method,
        "QUERY_STRING": request.url.query,
        "CONTENT_TYPE": request.headers.get("content-type", ""),
        "CONTENT_LENGTH": str(len(body)),
        "HTTP_CONTENT_ENCODING": request.headers.get("content-encoding", ""),
        "REMOTE_ADDR": request.client.host if request.client else "127.0.0.1",
        **extra,
    }


def _headers(raw: bytes) -> tuple[int, dict[str, str]]:
    status, headers = 200, {}
    for line in raw.decode("latin-1").splitlines():
        name, _, value = line.partition(":")
        if name.lower() == "status":
            status = int(value.strip().split()[0])
        elif name:
            headers[name.strip()] = value.strip()
    return status, headers


async def _read_headers(stdout: asyncio.StreamReader) -> tuple[bytes, bytes]:
    buffer = b""
    while True:
        for separator in (b"\r\n\r\n", b"\n\n"):
            if separator in buffer:
                head, _, rest = buffer.partition(separator)
                return head, rest
        chunk = await stdout.read(CHUNK)
        if not chunk:
            return buffer, b""
        buffer += chunk


async def feed(stdin: asyncio.StreamWriter, body: bytes) -> None:
    """Writes the request body to git. git may exit without reading it, as on every GET, and then
    its answer is still complete, so a closed pipe is not an error."""
    try:
        if body:
            stdin.write(body)
            await stdin.drain()
    except (BrokenPipeError, ConnectionResetError):
        pass
    finally:
        stdin.close()


_seeing_out: set[asyncio.Task[None]] = set()


def _end(process: asyncio.subprocess.Process) -> None:
    """Ends git with everything it started: http-backend hands its output pipe to the service it
    runs, and a service left behind would go on writing the answer."""
    if process.returncode is None:
        kill_group(process.pid)


async def _see_out(
    process: asyncio.subprocess.Process,
    body: bytes,
    after: Callable[[], None] | None,
    slots: asyncio.Semaphore,
    unread: asyncio.Event,
) -> None:
    """Sees one git process to its end and then gives its slot back, however the response ends:
    a client that goes away leaves nobody else to wait for the process. `unread` is set once
    nobody will read the rest of git's answer."""
    assert process.stdin is not None and process.stdout is not None and process.stderr is not None
    feeding = asyncio.create_task(feed(process.stdin, body))
    errors = asyncio.create_task(process.stderr.read())
    exited = asyncio.create_task(process.wait())
    dropped = asyncio.create_task(unread.wait())
    try:
        first = asyncio.FIRST_COMPLETED
        done, _ = await asyncio.wait((exited, dropped), timeout=GIT_SECONDS, return_when=first)
        if not done:
            log.warning("git http-backend was ended after %s seconds", GIT_SECONDS)
            _end(process)
            done, _ = await asyncio.wait((exited, dropped), return_when=first)
        if exited not in done:
            _end(process)
            # git's exit is seen only once its pipes are read to their end, and a full pipe
            # that nobody reads is never read that far.
            while await process.stdout.read(CHUNK):
                pass
        await exited
        await feeding
        if after is not None:
            await asyncio.to_thread(after)
        message = (await errors).decode(errors="replace").strip()
        if message:
            log.info("git http-backend: %s", message[-2000:])
    finally:
        exited.cancel()
        dropped.cancel()
        _end(process)
        slots.release()


class GitAnswer(StreamingResponse):
    """git's answer, sent on as git writes it. It sets `unread` when it ends before all of the
    answer was read, whether or not any of it was: a response can be dropped before the server
    starts on its body, and then nothing of the body runs, its own ending included."""

    def __init__(
        self,
        stdout: asyncio.StreamReader,
        ended: asyncio.Task[None],
        unread: asyncio.Event,
        rest: bytes,
        status: int,
        headers: dict[str, str],
    ) -> None:
        self.stdout = stdout
        self.ended = ended
        self.unread = unread
        self.read = False
        media = headers.pop("Content-Type", None)
        super().__init__(self._chunks(rest), status_code=status, headers=headers, media_type=media)

    async def _chunks(self, rest: bytes) -> AsyncIterator[bytes]:
        try:
            if rest:
                yield rest
            while chunk := await self.stdout.read(CHUNK):
                yield chunk
            self.read = True
            # Shielded: this response being dropped must not drop git's own ending.
            await asyncio.shield(self.ended)
        finally:
            self._close()

    def _close(self) -> None:
        if not self.read:
            self.unread.set()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self._close()


async def serve_git(
    request: Request,
    root: Path,
    path: str,
    extra: dict[str, str],
    limits: GitLimits,
    after: Callable[[], None] | None = None,
) -> Response:
    """Runs git http-backend for one request and streams its answer back. `after` runs once git
    has finished, for example to record the time of a push.

    The body is read before the request takes one of the server's git slots, so slow uploads do
    not keep clones and pushes waiting. A client that gave up while it waited for its slot gets
    no git process."""
    body = await read_body(request, limits.body, "The push is too large")
    await limits.slots.acquire()
    try:
        if await request.is_disconnected():
            limits.slots.release()
            return Response(status_code=CLIENT_GONE)
        # In a process group of its own, so that the service it runs is ended with it.
        process = await asyncio.create_subprocess_exec(
            "git", "http-backend",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE, env=cgi_env(request, root, path, body, extra),
            **new_group(),
        )  # fmt: skip
    except BaseException:
        limits.slots.release()
        raise
    unread = asyncio.Event()
    ended = asyncio.create_task(_see_out(process, body, after, limits.slots, unread))
    # Held here until it is done: a response that is dropped holds it no longer, and the event
    # loop alone does not keep a task.
    _seeing_out.add(ended)
    ended.add_done_callback(_seeing_out.discard)
    assert process.stdout is not None
    try:
        head, rest = await _read_headers(process.stdout)
    except BaseException:
        unread.set()
        raise
    status, headers = _headers(head)
    return GitAnswer(process.stdout, ended, unread, rest, status, headers)
