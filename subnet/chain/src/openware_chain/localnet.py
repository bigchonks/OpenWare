"""Sets up a subnet on a local development chain, where //Alice holds sudo and funds."""

import json
from dataclasses import asdict, dataclass
from typing import Any

import bittensor as bt

from openware_chain.chain import Chain, ChainCallError
from openware_chain.keys import Keys, dev_keys

SUDO_URI = "//Alice"


@dataclass(frozen=True, slots=True)
class LocalSubnet:
    url: str
    netuid: int
    owner: str
    validators: list[str]
    miners: list[str]

    def to_json(self) -> str:
        return json.dumps(asdict(self))


def _ok(result: Any, action: str) -> Any:
    if not result.success:
        raise ChainCallError(f"{action}: {result.message}")
    return result


FAST = {"wait_for_finalization": False}


def _sudo(client: Any, sudo: Keys, call: Any, action: str) -> None:
    sudo_call = bt.calls.Sudo.sudo(call=client.compose(call))
    _ok(client.submit_call(sudo_call, sudo, **FAST), action)


def bootstrap(
    url: str,
    owner_uri: str,
    validator_uris: list[str],
    miner_uris: list[str],
    validator_stake_tao: float = 1000.0,
    miner_stake_tao: float = 10.0,
) -> LocalSubnet:
    """Registers a subnet with fast settings, then funds, registers and stakes every key."""
    sudo = Keys(dev_keys(SUDO_URI).coldkey, dev_keys(SUDO_URI).coldkey)
    owner = dev_keys(owner_uri)
    client = bt.Subtensor(url)
    calls = bt.calls.AdminUtils
    _sudo(client, sudo, calls.sudo_set_start_call_delay(delay=0), "start call delay")
    _sudo(client, sudo, calls.sudo_set_admin_freeze_window(window=0), "admin freeze window")
    for keys in [owner, *map(dev_keys, validator_uris + miner_uris)]:
        if keys.coldkey_ss58 != sudo.coldkey_ss58:
            _ok(
                client.execute(
                    bt.Transfer(dest_ss58=keys.coldkey_ss58, amount_tao=bt.tao(20_000)),
                    sudo,
                    **FAST,
                ),
                "fund",
            )
    registered = _ok(client.execute(bt.RegisterSubnet(), owner), "register subnet")
    netuid = int(registered.data["netuid"])
    _ok(client.execute(bt.StartCall(netuid=netuid), owner), "start call")
    for call, action in [
        (calls.sudo_set_weights_set_rate_limit(netuid=netuid, weights_set_rate_limit=0), "rate"),
        (calls.sudo_set_commit_reveal_weights_enabled(netuid=netuid, enabled=False), "cr off"),
        (calls.sudo_set_tempo(netuid=netuid, tempo=20), "tempo"),
        (
            calls.sudo_set_max_registrations_per_block(
                netuid=netuid, max_registrations_per_block=64
            ),
            "regs",
        ),
        (
            calls.sudo_set_target_registrations_per_interval(
                netuid=netuid, target_registrations_per_interval=64
            ),
            "target",
        ),
    ]:
        _sudo(client, sudo, call, action)
    for uri, stake in [(u, validator_stake_tao) for u in validator_uris] + [
        (u, miner_stake_tao) for u in miner_uris
    ]:
        keys = dev_keys(uri)
        register = bt.calls.SubtensorModule.burned_register(netuid=netuid, hotkey=keys.hotkey_ss58)
        _ok(client.submit_call(register, keys, **FAST), f"register {uri}")
        _ok(
            client.execute(
                bt.AddStake(
                    hotkey_ss58=keys.hotkey_ss58,
                    netuid=netuid,
                    amount_tao=bt.tao(stake),
                    slippage_protection=False,
                ),
                keys,
                **FAST,
            ),
            f"stake {uri}",
        )
    return LocalSubnet(
        url,
        netuid,
        owner.hotkey_ss58,
        [dev_keys(u).hotkey_ss58 for u in validator_uris],
        [dev_keys(u).hotkey_ss58 for u in miner_uris],
    )


def wait_for_permits(chain: Chain, hotkeys: list[str], timeout_blocks: int = 400) -> None:
    """Validator permits are assigned at the next epoch."""
    start = chain.block()
    while chain.block() - start < timeout_blocks:
        permits = {n.hotkey for n in chain.neurons() if n.validator_permit}
        if set(hotkeys) <= permits:
            return
        chain.client.wait_for_block(chain.block() + 4)
    raise ChainCallError(f"No validator permit for {sorted(set(hotkeys) - permits)}")
