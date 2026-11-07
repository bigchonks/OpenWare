"""Git smart HTTP through `git http-backend`, run as CGI for each request."""

import asyncio
import logging
import os
from collections.abc import AsyncIterator, Callable
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import Response, StreamingResponse

log = logging.getLogger("suite_devsim.git")

MAX_BODY = 64 * 1024 * 1024
CHUNK = 64 * 1024


async def _body(request: Request) -> bytes:
    chunks, size = [], 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_BODY:
            raise HTTPException(413, "The push is too large")
        chunks.append(chunk)
    return b"".join(chunks)


def cgi_env(
    request: Request, root: Path, path: str, body: bytes, extra: dict[str, str]
) -> dict[str, str]:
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
        "GIT_PROTOCOL": request.headers.get("git-protocol", ""),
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


async def serve_git(
    request: Request,
    root: Path,
    path: str,
    extra: dict[str, str],
    after: Callable[[], None] | None = None,
) -> Response:
    """Runs git http-backend for one request and streams its answer back. `after` runs once git
    has finished, for example to record the time of a push."""
    body = await _body(request)
    process = await asyncio.create_subprocess_exec(
        "git", "http-backend",
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        env=cgi_env(request, root, path, body, extra),
    )  # fmt: skip
    assert process.stdin is not None and process.stdout is not None and process.stderr is not None
    stdout, stderr = process.stdout, process.stderr
    feeding = asyncio.create_task(feed(process.stdin, body))
    errors = asyncio.create_task(stderr.read())
    head, rest = await _read_headers(stdout)
    status, headers = _headers(head)

    async def stream() -> AsyncIterator[bytes]:
        try:
            if rest:
                yield rest
            while chunk := await stdout.read(CHUNK):
                yield chunk
        finally:
            await feeding
            await process.wait()
            if after is not None:
                await asyncio.to_thread(after)
            message = (await errors).decode(errors="replace").strip()
            if message:
                log.info("git http-backend: %s", message[-2000:])

    media = headers.pop("Content-Type", None)
    return StreamingResponse(stream(), status_code=status, headers=headers, media_type=media)
