"""What one sender may ask of the public API: how large and how slow a request body may be, and how
many requests may run at once and per second. Nothing here knows who the sender is, so it holds for
requests nobody signed."""

import asyncio
import ipaddress
import time
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

BODY_SECONDS = 60.0
"""How long a whole request body may take to arrive: a full upload over a slow connection does."""
AT_ONCE = 32
"""Requests of one sender that may run at the same time. A validator uses a few."""
PER_SECOND = 20.0
BURST = 200.0
"""Requests a sender may make at once after a quiet time; it regains PER_SECOND of them a second."""
SENDERS_KEPT = 50_000


class BodyLimit:
    """Refuses a request whose body is larger than its path allows, with 413, or takes longer than
    BODY_SECONDS to arrive, with 408.

    The body is counted as it arrives, so a request is refused before it is held in memory or
    its sender is known, whether or not it declares its length.
    """

    def __init__(self, app: ASGIApp, limit_of: Callable[[str], int]) -> None:
        self.app = app
        self.limit_of = limit_of

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD", "OPTIONS"):
            await self.app(scope, receive, send)
            return
        # Off the event loop: the limit of an upload is read from the owner's files.
        limit = await run_in_threadpool(self.limit_of, scope["path"])
        refusal = f"The request body must be at most {limit} bytes"
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > limit:
            await JSONResponse({"detail": refusal}, 413)(scope, receive, send)
            return
        received = 0
        whole = False
        until = time.monotonic() + BODY_SECONDS

        async def counted() -> Message:
            nonlocal received, whole
            if whole:
                return await receive()
            try:
                message = await asyncio.wait_for(receive(), max(0.0, until - time.monotonic()))
            except TimeoutError:
                raise HTTPException(408, "The request body took too long to arrive") from None
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                whole = not message.get("more_body", False)
                if received > limit:
                    raise HTTPException(413, refusal)
            return message

        await self.app(scope, counted, send)


def sender_of(scope: Scope) -> str | None:
    """The address a request came from, or None for one from this machine or its network.

    Cloudflare names the sender in CF-Connecting-IP; another proxy adds it last to
    X-Forwarded-For. The coordinator listens on 127.0.0.1 only, so both come from the proxy. An
    IPv6 sender is its /64 network, which one customer has whole.
    """
    headers = Headers(scope=scope)
    named = headers.get("cf-connecting-ip") or headers.get("x-forwarded-for", "").split(",")[-1]
    client = scope.get("client")
    try:
        address = ipaddress.ip_address(named.strip() or (client[0] if client else ""))
    except ValueError:
        return None
    if address.is_private or address.is_loopback:
        return None
    if address.version == 6:
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)


@dataclass
class _Sender:
    at: float
    left: float = BURST
    running: int = 0


class SenderLimit:
    """Answers 429 to a sender with too many requests. Validators and miners take that as a reason
    to try again later, never as an answer to what they sent."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.senders: dict[str, _Sender] = {}

    def _take(self, name: str) -> _Sender | None:
        """The sender with one more request running, or None when it has too many."""
        now = time.monotonic()
        if len(self.senders) >= SENDERS_KEPT:
            quiet = now - BURST / PER_SECOND
            self.senders = {n: s for n, s in self.senders.items() if s.running or s.at > quiet}
        sender = self.senders.setdefault(name, _Sender(now))
        sender.left = min(BURST, sender.left + (now - sender.at) * PER_SECOND)
        sender.at = now
        if sender.left < 1 or sender.running >= AT_ONCE:
            return None
        sender.left -= 1
        sender.running += 1
        return sender

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        name = sender_of(scope) if scope["type"] == "http" else None
        if name is None:
            await self.app(scope, receive, send)
            return
        sender = self._take(name)
        if sender is None:
            refusal = JSONResponse(
                {"detail": "Too many requests; try again in a few seconds"},
                429,
                headers={"Retry-After": "5"},
            )
            await refusal(scope, receive, send)
            return
        try:
            await self.app(scope, receive, send)
        finally:
            sender.running -= 1
