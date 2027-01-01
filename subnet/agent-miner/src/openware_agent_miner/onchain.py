"""What the miner does with its wallet and the chain. Only `subnet.py` imports this, when it is
needed: the chain's library has no build for Windows."""

from collections.abc import Callable
from pathlib import Path

import httpx

from openware_agent_miner.config import Config, ConfigError
from openware_agent_miner.repo import GitError, RefusedError
from openware_chain.chain import Chain
from openware_chain.coordinator_client import CoordinatorClient, CoordinatorError
from openware_chain.keys import Keys, dev_keys, wallet_keys
from openware_miner.submit import MinerChain, SubmitError, submit
from openware_shared.sealing import Bundle

RETRIED = (408, 429)
"""Answers of the coordinator below 500 that another try can change."""


def open_chain(config: Config) -> MinerChain:
    return Chain(config.chain, config.netuid)


def registered(config: Config, hotkey: str) -> bool:
    """Whether the hotkey holds a place on the subnet."""
    return any(n.hotkey == hotkey for n in Chain(config.chain, config.netuid).neurons())


def read_keys(config: Config, dev_uri: str) -> Keys:
    """The wallet's hotkey with the public half of its coldkey. The coldkey itself is not read."""
    if dev_uri:
        return dev_keys(dev_uri)
    if not config.wallet_name:
        raise ConfigError("No wallet is set: name it in OPENWARE_MINER_WALLET_NAME")
    path = Path(config.wallet_path).expanduser() if config.wallet_path else None
    try:
        return wallet_keys(config.wallet_name, config.wallet_hotkey, path)
    except Exception as error:
        raise ConfigError(
            f"The hotkey {config.wallet_hotkey} of wallet {config.wallet_name} cannot be read: "
            f"{error}"
        ) from error


def send_bundle(
    server: str,
    http: httpx.Client,
    keys: Keys,
    chain: Callable[[], MinerChain],
    bundles: list[Bundle],
    wait: Callable[[float], None],
) -> int:
    """Seals, uploads and commits the bundles as `miner submit` does, in place of all the miner sent
    this round. Returns the round it is in.
    Raises RefusedError when this round will not take it, and GitError when another try can help."""
    client = CoordinatorClient(server, keys)
    client.http = http
    try:
        return int(submit(client, chain(), keys, bundles, wait=wait)["round"])
    except GitError:
        raise
    except SubmitError as error:
        raise RefusedError(str(error)) from error
    except CoordinatorError as error:
        refused = 400 <= error.status < 500 and error.status not in RETRIED
        raise (RefusedError if refused else GitError)(str(error)) from error
    except Exception as error:
        # The chain's library has errors of many kinds. After any of them nothing is committed.
        raise GitError(f"Not committed to the chain: {type(error).__name__}: {error}") from error
