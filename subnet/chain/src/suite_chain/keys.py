"""Signing keys from a wallet on disk or, for local chains, a development URI such as //Bob."""

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from bittensor import Wallet, sp_core


@dataclass(frozen=True, slots=True)
class Keys:
    """A coldkey and hotkey pair in the shape the SDK accepts as a wallet. The coldkey may be
    its public half only, which is enough for everything the hotkey signs."""

    coldkey: Any
    hotkey: Any

    @property
    def coldkeypub(self) -> Any:
        return self.coldkey

    @property
    def hotkey_ss58(self) -> str:
        return str(self.hotkey.ss58_address)

    @property
    def coldkey_ss58(self) -> str:
        return str(self.coldkey.ss58_address)

    def sign(self, message: bytes) -> bytes:
        return bytes(self.hotkey.sign(message))


def dev_keys(uri: str) -> Keys:
    """`//Name` gives coldkey `//Name` and hotkey `//Name//hot`."""
    return Keys(
        sp_core.Keypair.create_from_uri(uri), sp_core.Keypair.create_from_uri(f"{uri}//hot")
    )


def wallet_keys(name: str, hotkey: str, path: Path | None = None, coldkey: bool = False) -> Keys:
    """The wallet's hotkey with the public half of its coldkey, read from coldkeypub.txt.

    Everything signed with the hotkey needs no more: reports, the ledger, weights, commitments
    and image releases. `coldkey` also reads the coldkey itself, asking for its password when it
    is encrypted; only calls the coldkey signs need it, such as a burn or registering a subnet.
    """
    wallet = Wallet(name=name, hotkey=hotkey, path=str(path)) if path else Wallet(name, hotkey)
    if coldkey:
        return Keys(wallet.coldkey, wallet.hotkey)
    try:
        public = wallet.coldkeypub
    except FileNotFoundError as error:
        raise RuntimeError(
            f"Wallet {name} has no coldkeypub.txt ({error}). Copy that file from the machine "
            "that holds the coldkey; the coldkey itself is not needed here"
        ) from error
    return Keys(public, wallet.hotkey)


def keys_from_env(prefix: str, coldkey: bool = False) -> Keys:
    """`<prefix>_DEV_URI`, or `<prefix>_WALLET_NAME`, `<prefix>_WALLET_HOTKEY` and `<prefix>_WALLET_PATH`.

    `coldkey` is as in `wallet_keys`.
    """
    uri = os.environ.get(f"{prefix}_DEV_URI")
    if uri:
        return dev_keys(uri)
    name = os.environ.get(f"{prefix}_WALLET_NAME")
    if not name:
        raise RuntimeError(f"Set {prefix}_DEV_URI or {prefix}_WALLET_NAME")
    path = os.environ.get(f"{prefix}_WALLET_PATH")
    return wallet_keys(
        name,
        os.environ.get(f"{prefix}_WALLET_HOTKEY", "default"),
        Path(path) if path else None,
        coldkey,
    )


def verify(ss58: str, message: bytes, signature: bytes) -> bool:
    try:
        return bool(sp_core.verify(message, signature, ss58))
    except Exception:
        return False
