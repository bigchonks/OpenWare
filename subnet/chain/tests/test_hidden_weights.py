"""Hidden weights open in the order they were sent."""

import asyncio
from types import SimpleNamespace
from typing import Any

import bittensor as bt
import pytest

from openware_chain import chain as chain_module
from openware_chain.chain import OPENING_TRIES, Chain, ChainCallError
from openware_chain.keys import dev_keys

KEYS = dev_keys("//Validator")
OTHER = dev_keys("//Other").hotkey_ss58


class FakeClient:
    """A chain that holds hidden weights, sent as `waiting` says."""

    def __init__(self, waiting: list[tuple[str, int]]) -> None:
        self.waiting = waiting
        self.sent: list[Any] = []

    def query_map(self, _: Any, params: list[int]) -> list[tuple[int, list[Any]]]:
        assert params == [7]
        return [(880, [(who, 100, b"sealed", opens) for who, opens in self.waiting])]

    def execute(self, intent: Any, keys: Any) -> Any:
        self.sent.append(asyncio.run(intent.build(None, keys)))
        return SimpleNamespace(success=True, extrinsic_id="1-1", message="")


def sent(
    monkeypatch: pytest.MonkeyPatch, waiting: list[tuple[str, int]], opens: list[int | None]
) -> list[Any]:
    """What is sent when each sealing of the new weights opens at the next of `opens`."""

    async def build(*_: Any) -> Any:
        at = opens.pop(0)
        return SimpleNamespace(at=at, extras={} if at is None else {"reveal_round": at})

    async def at_once(_: float) -> None:
        return None

    client = FakeClient(waiting)
    monkeypatch.setattr(bt, "Subtensor", lambda _: client)
    monkeypatch.setattr(bt.SetWeights, "build", build)
    monkeypatch.setattr(chain_module.asyncio, "sleep", at_once)
    Chain("ws://chain", 7).set_weights(KEYS, {2: 0.4, 4: 0.6}, 4)
    return [built.at for built in client.sent]


@pytest.mark.parametrize(
    ("waiting", "opens", "used"),
    [
        ([], [50], 50),
        ([(KEYS.hotkey_ss58, 52)], [50, 51, 52], 52),
        ([(KEYS.hotkey_ss58, 52)], [60], 60),
        ([(OTHER, 90)], [50], 50),
        ([], [None], None),
    ],
    ids=["none wait", "sealed again", "opens later anyway", "another validator's", "not hidden"],
)
def test_new_weights_never_open_before_older_ones(
    monkeypatch: pytest.MonkeyPatch,
    waiting: list[tuple[str, int]],
    opens: list[int | None],
    used: int | None,
) -> None:
    assert sent(monkeypatch, waiting, opens) == [used]


def test_weights_that_would_open_too_early_are_not_sent(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ChainCallError, match="before older ones"):
        sent(monkeypatch, [(KEYS.hotkey_ss58, 99)], [50] * OPENING_TRIES)
