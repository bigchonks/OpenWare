"""The chain calls the subnet makes, on top of the bittensor SDK."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

import bittensor as bt
from bittensor import timelock

from openware_chain.keys import Keys

RAO_PER_ALPHA = 1_000_000_000


class ChainCallError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Neuron:
    uid: int
    hotkey: str
    coldkey: str
    stake: float
    validator_permit: bool


@dataclass(frozen=True, slots=True)
class ChainEvent:
    block: int
    index: int
    module: str
    name: str
    attributes: Any


def as_bytes(value: Any) -> bytes:
    """Revealed commitment data arrives as bytes, a `0x` hex string, or text when it is valid UTF-8."""
    if isinstance(value, bytes | bytearray):
        return bytes(value)
    if isinstance(value, list | tuple):
        return bytes(value)
    text = str(value)
    if text.startswith("0x"):
        try:
            return bytes.fromhex(text[2:])
        except ValueError:
            pass
    return text.encode()


TRANSIENT = ("signature does not match", "priority is too low", "Transaction is outdated", "stale")


def _checked(result: Any, action: str) -> str:
    if not result.success:
        raise ChainCallError(f"{action} failed: {result.message}")
    return str(result.extrinsic_id or "")


class Chain:
    def __init__(self, url: str, netuid: int) -> None:
        self.url = url
        self.netuid = netuid
        self.client = bt.Subtensor(url)

    def _submit(self, call: Any, keys: Keys, action: str, **options: Any) -> str:
        """Submits once more, freshly signed, when the pool rejects for a transient reason."""
        result = self.client.submit_call(call, keys, **options)
        if not result.success and any(s.lower() in str(result.message).lower() for s in TRANSIENT):
            result = self.client.submit_call(call, keys, **options)
        return _checked(result, action)

    def block(self) -> int:
        return int(self.client.block)

    def finalized_block(self) -> int:
        return int(self.client.finalized_block)

    def timestamp(self, block: int) -> datetime:
        moment: datetime = self.client.timestamp(block)
        return moment

    def events(self, block: int) -> list[ChainEvent]:
        records = self.client.query(bt.storage.System.Events, [], block=block) or []
        events = []
        for index, record in enumerate(records):
            event = record.get("event", record)
            events.append(
                ChainEvent(
                    block,
                    index,
                    str(record.get("module_id") or event.get("module_id")),
                    str(record.get("event_id") or event.get("event_id")),
                    record.get("attributes", event.get("attributes")),
                )
            )
        return events

    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]:
        """Up to the last 10 revealed fields of a hotkey's commitments, with their reveal blocks.

        Nodes keep the state of recent blocks only. When `block` is older than that, the current
        list is read instead; it still holds each field with its reveal block until 10 newer ones
        replace it.
        """
        item = bt.storage.Commitments.RevealedCommitments
        try:
            stored = self.client.query(item, [self.netuid, hotkey], block=block) or []
        except bt.ChainError as error:
            if block is None or "State discarded" not in str(error):
                raise
            stored = self.client.query(item, [self.netuid, hotkey]) or []
        return [(as_bytes(data), int(at)) for data, at in stored]

    def pending_reveal_round(self, hotkey: str) -> int | None:
        """The drand round of a hotkey's commitment that has not been revealed yet, if any."""
        record = self.client.query(bt.storage.Commitments.CommitmentOf, [self.netuid, hotkey])
        fields = ((record or {}).get("info") or {}).get("fields") or []
        rounds = [
            int(value["reveal_round"])
            for field in fields
            for variant, value in (field.items() if isinstance(field, dict) else [])
            if variant == "TimelockEncrypted"
        ]
        return max(rounds) if rounds else None

    def commit(self, keys: Keys, plaintexts: list[bytes], reveal_round: int) -> str:
        """One `set_commitment` with a timelocked field per plaintext, all opening at `reveal_round`."""
        fields = []
        for plaintext in plaintexts:
            sealed = timelock.encrypt(plaintext, reveal_round=reveal_round)
            fields.append(
                {
                    "TimelockEncrypted": {
                        "encrypted": sealed.encrypted,
                        "reveal_round": sealed.reveal_round,
                    }
                }
            )
        call = bt.calls.Commitments.set_commitment(netuid=self.netuid, info={"fields": [fields]})
        return self._submit(call, keys, "set_commitment", signer="hotkey")

    def metagraph(self, block: int | None = None) -> Any:
        return self.client.subnets.metagraph(self.netuid, block)

    def neurons(self, block: int | None = None) -> list[Neuron]:
        return [
            Neuron(
                uid=int(n.uid),
                hotkey=str(n.hotkey),
                coldkey=str(n.coldkey),
                stake=float(n.alpha_stake.rao) / RAO_PER_ALPHA,
                validator_permit=bool(n.validator_permit),
            )
            for n in self.metagraph(block).neurons
        ]

    def owner_hotkey(self) -> str:
        return str(self.client.query(bt.storage.SubtensorModule.SubnetOwnerHotkey, [self.netuid]))

    def coldkey_of(self, hotkey: str, block: int | None = None) -> str:
        return str(self.client.query(bt.storage.SubtensorModule.Owner, [hotkey], block=block))

    def burn_alpha(self, keys: Keys, amount_rao: int) -> str:
        call = bt.calls.SubtensorModule.burn_alpha(
            hotkey=keys.hotkey_ss58, amount=amount_rao, netuid=self.netuid
        )
        return self._submit(call, keys, "burn_alpha")

    def set_weights(self, keys: Keys, weights: dict[int, float], version_key: int) -> str:
        intent = bt.SetWeights(
            netuid=self.netuid,
            uids=list(weights),
            weights=list(weights.values()),
            version_key=version_key,
        )
        return _checked(self.client.execute(intent, keys), "set_weights")

    def weights_of(self, uid: int) -> dict[int, int]:
        """The weights a validator UID last set in plain text, as raw u16 values by target UID."""
        rows = self.client.query(bt.storage.SubtensorModule.Weights, [self.netuid, uid]) or []
        return {int(target): int(value) for target, value in rows}
