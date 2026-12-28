"""What strangers may do to the public API, against a small app behind the real middleware."""

import asyncio
from typing import Any

import pytest

from openware_coordinator import limits
from openware_coordinator.limits import AT_ONCE, BURST, BodyLimit, SenderLimit, sender_of

PUBLIC = ("9.9.9.9", 5000)


def scope(method: str = "GET", client: Any = PUBLIC, **headers: str) -> dict[str, Any]:
    named = [(k.replace("_", "-").encode(), v.encode()) for k, v in headers.items()]
    return {
        "type": "http",
        "method": method,
        "path": "/v1/info",
        "headers": named,
        "client": client,
    }


async def ask(app: Any, request: dict[str, Any], receive: Any = None) -> int:
    """The status the app answers the request with."""
    status = 0

    async def send(message: dict[str, Any]) -> None:
        nonlocal status
        if message["type"] == "http.response.start":
            status = message["status"]

    async def nothing() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    await app(request, receive or nothing, send)
    return status


async def answers(_scope: Any, _receive: Any, send: Any) -> None:
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b""})


@pytest.mark.parametrize(
    ("client", "headers", "sender"),
    [
        (PUBLIC, {}, "9.9.9.9"),
        (("172.18.0.1", 1), {"cf_connecting_ip": "8.8.4.4"}, "8.8.4.4"),
        (("127.0.0.1", 1), {"x_forwarded_for": "10.0.0.1, 8.8.4.4"}, "8.8.4.4"),
        (("172.18.0.1", 1), {"cf_connecting_ip": "2001:db8:1:2:3::4"}, None),
        (("172.18.0.1", 1), {"cf_connecting_ip": "2a01:4f8:1:2:3::4"}, "2a01:4f8:1:2::/64"),
        (("127.0.0.1", 1), {}, None),
        (("testclient", 1), {}, None),
        (None, {}, None),
    ],
)
def test_the_sender_is_who_the_proxy_names(client: Any, headers: Any, sender: str | None) -> None:
    assert sender_of(scope(client=client, **headers)) == sender


def test_a_sender_with_too_many_requests_is_told_to_wait_and_others_are_not(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock = [1000.0]
    monkeypatch.setattr(limits.time, "monotonic", lambda: clock[0])

    async def run() -> None:
        app = SenderLimit(answers)
        flood = [await ask(app, scope()) for _ in range(int(BURST) + 5)]
        assert flood.count(200) == BURST and flood[-1] == 429
        assert await ask(app, scope(client=("9.9.9.10", 1))) == 200
        assert await ask(app, scope(client=("127.0.0.1", 1))) == 200
        clock[0] += 1
        assert await ask(app, scope()) == 200, "it regains requests with time"

    asyncio.run(run())


def test_a_sender_may_hold_only_so_many_requests_open() -> None:
    async def run() -> None:
        done = asyncio.Event()

        async def waits(request: Any, receive: Any, send: Any) -> None:
            await done.wait()
            await answers(request, receive, send)

        app = SenderLimit(waits)
        held = [asyncio.create_task(ask(app, scope())) for _ in range(AT_ONCE)]
        await asyncio.sleep(0)
        assert await ask(app, scope()) == 429
        done.set()
        assert set(await asyncio.gather(*held)) == {200}
        assert await ask(app, scope()) == 200

    asyncio.run(run())


def test_a_body_that_stalls_is_given_up(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limits, "BODY_SECONDS", 0.1)
    sent = [{"type": "http.request", "body": b"x", "more_body": True}]

    async def stalls() -> dict[str, Any]:
        if sent:
            return sent.pop()
        await asyncio.sleep(60)
        raise AssertionError("it was waited for")

    async def reads(_scope: Any, receive: Any, _send: Any) -> None:
        while (await receive()).get("more_body"):
            pass

    async def run() -> None:
        with pytest.raises(limits.HTTPException) as error:
            await ask(BodyLimit(reads, lambda _path: 100), scope("POST"), stalls)
        assert error.value.status_code == 408

    asyncio.run(asyncio.wait_for(run(), 10))


def test_waiting_for_the_sender_to_leave_has_no_time_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(limits, "BODY_SECONDS", 0.05)
    messages = [
        {"type": "http.request", "body": b"x", "more_body": False},
        {"type": "http.disconnect"},
    ]

    async def receive() -> dict[str, Any]:
        if len(messages) == 1:
            await asyncio.sleep(0.2)
        return messages.pop(0)

    async def reads(request: Any, take: Any, send: Any) -> None:
        await take()
        assert (await take())["type"] == "http.disconnect"
        await answers(request, take, send)

    app = BodyLimit(reads, lambda _path: 100)
    assert asyncio.run(ask(app, scope("POST"), receive)) == 200
