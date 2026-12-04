"""Registers the subnet and keeps it on the owner's settings. Each step reads the chain first, so a
second run only does what is missing, and no paid step starts without the balance to finish it."""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import bittensor as bt
from bittensor.hyperparams import STORAGE_ITEMS

from openware_chain.chain import ChainCallError
from openware_chain.keys import Keys
from openware_shared.chain_settings import Hyperparameters

FEE_RESERVE_TAO = 0.005
"""Kept back from every paid step for transaction fees and the existential deposit."""


class SetupError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Drift:
    name: str
    current: int | bool | None
    wanted: int | bool

    def __str__(self) -> str:
        return f"{self.name}: chain has {self.current}, product/chain.yaml wants {self.wanted}"


def _raw(value: int | bool | None) -> int | None:
    return None if value is None else int(value)


def drift(current: Mapping[str, int | bool | None], wanted: Hyperparameters) -> list[Drift]:
    return [
        Drift(name, current.get(name), value)
        for name, value in wanted.items()
        if _raw(current.get(name)) != _raw(value)
    ]


def check_affordable(balance_tao: float, cost_tao: float, action: str) -> None:
    if balance_tao < cost_tao + FEE_RESERVE_TAO:
        raise SetupError(
            f"{action} costs τ{cost_tao:.4f} plus up to τ{FEE_RESERVE_TAO} in fees; "
            f"the coldkey holds τ{balance_tao:.4f}"
        )


def _ok(result: Any, action: str) -> Any:
    if not result.success:
        raise ChainCallError(f"{action} failed: {result.message}")
    return result


def _netuid(key: Any) -> int:
    while isinstance(key, list | tuple):
        key = key[0]
    return int(key)


class SubnetOwner:
    """The owner coldkey's view of the chain: what it owns, what it can afford, what is set."""

    def __init__(self, client: Any, owner: Keys) -> None:
        self.client = client
        self.owner = owner

    def balance(self) -> float:
        return float(self.client.balances.balance(self.owner.coldkey_ss58).tao)

    def registration_cost(self) -> float:
        return float(self.client.subnets.subnet_registration_cost().tao)

    def owned_subnets(self) -> list[int]:
        rows = self.client.query_map(bt.storage.SubtensorModule.SubnetOwner)
        return sorted(_netuid(k) for k, owner in rows if str(owner) == self.owner.coldkey_ss58)

    def register(self, max_cost_tao: float) -> int:
        cost = self.registration_cost()
        if cost > max_cost_tao:
            raise SetupError(f"Registering a subnet costs τ{cost:.4f}, above τ{max_cost_tao}")
        check_affordable(self.balance(), cost, "Registering a subnet")
        intent = bt.RegisterSubnet(hotkey_ss58=self.owner.hotkey_ss58)
        return int(_ok(self.client.execute(intent, self.owner), "register subnet").data["netuid"])

    def started(self, netuid: int) -> bool:
        first = self.client.query(bt.storage.SubtensorModule.FirstEmissionBlockNumber, [netuid])
        return first is not None

    def start(self, netuid: int) -> None:
        _ok(self.client.execute(bt.StartCall(netuid=netuid), self.owner), "start call")

    def hyperparameters(self, netuid: int, names: list[str]) -> dict[str, int | bool | None]:
        return {name: self.client.query(STORAGE_ITEMS[name], [netuid]) for name in names}

    def wait_outside_freeze_window(self, netuid: int) -> None:
        """Owner changes are refused in the last blocks of each tempo. Two more blocks allow for
        the time a call takes to be included."""
        window = int(self.client.query(bt.storage.SubtensorModule.AdminFreezeWindow) or 0) + 2
        tempo = int(self.client.query(bt.storage.SubtensorModule.Tempo, [netuid]) or 0)
        if tempo and tempo <= window:
            raise SetupError(
                f"The admin freeze window covers the whole tempo ({tempo} blocks), so owner "
                "changes are never accepted on this chain"
            )
        for _ in range(3):
            left = self.client.epochs.blocks_until_next_epoch(netuid)
            if left is None or left > window:
                return
            self.client.wait_for_block(int(self.client.block) + left + 1)

    def apply(self, netuid: int, wanted: Hyperparameters) -> list[str]:
        """Sets every hyperparameter that differs. Returns the ones the chain refused."""
        refused = []
        for item in drift(self.hyperparameters(netuid, list(wanted)), wanted):
            self.wait_outside_freeze_window(netuid)
            intent = bt.SetHyperparameter(netuid=netuid, name=item.name, value=int(item.wanted))
            result = self.client.execute(intent, self.owner)
            if not result.success:
                refused.append(f"{item.name}: {result.message}")
        return refused

    def uid_of(self, netuid: int, hotkey_ss58: str) -> int | None:
        uid = self.client.query(bt.storage.SubtensorModule.Uids, [netuid, hotkey_ss58])
        return None if uid is None else int(uid)

    def hotkey_cost(self, netuid: int) -> float:
        """What registering a hotkey on the subnet costs now, in TAO. The price moves with demand."""
        return float(self.client.subnets.burn(netuid).tao)

    def register_hotkey(self, netuid: int, hotkey_ss58: str) -> int:
        check_affordable(self.balance(), self.hotkey_cost(netuid), "Registering a hotkey")
        call = bt.calls.SubtensorModule.burned_register(netuid=netuid, hotkey=hotkey_ss58)
        _ok(self.client.submit_call(call, self.owner), "register hotkey")
        uid = self.uid_of(netuid, hotkey_ss58)
        if uid is None:
            raise ChainCallError(f"{hotkey_ss58} is not registered after the registration call")
        return uid

    def stake_of(self, netuid: int, hotkey_ss58: str) -> int:
        """Alpha the owner coldkey has staked to the hotkey, in rao."""
        stake = self.client.staking.get(self.owner.coldkey_ss58, hotkey_ss58, netuid)
        return int(stake.rao)

    def stake(self, netuid: int, hotkey_ss58: str, amount_tao: float) -> None:
        check_affordable(self.balance(), amount_tao, "Staking")
        intent = bt.AddStake(
            hotkey_ss58=hotkey_ss58,
            netuid=netuid,
            amount_tao=bt.tao(amount_tao),
            slippage_protection=False,
        )
        _ok(self.client.execute(intent, self.owner), "stake")


def find_subnet(owner: SubnetOwner, netuid: int | None) -> int | None:
    """The subnet this coldkey owns: `netuid` when given, otherwise its only one."""
    owned = owner.owned_subnets()
    if netuid is not None:
        if netuid not in owned:
            raise SetupError(f"Subnet {netuid} is not owned by {owner.owner.coldkey_ss58}")
        return netuid
    if len(owned) > 1:
        raise SetupError(f"This coldkey owns subnets {owned}; pass --netuid")
    return owned[0] if owned else None


@dataclass(frozen=True, slots=True)
class Validator:
    hotkey_ss58: str
    stake_tao: float
    max_cost_tao: float = 0.1
    """The most TAO to spend on registering the hotkey."""


def setup(
    owner: SubnetOwner,
    wanted: Hyperparameters,
    max_cost_tao: float,
    netuid: int | None = None,
    validator: Validator | None = None,
) -> tuple[int, list[str]]:
    """Brings the subnet to the owner's settings. Returns the netuid and what each step did."""
    done: list[str] = []
    found = find_subnet(owner, netuid)
    if found is None:
        found = owner.register(max_cost_tao)
        done.append(f"registered subnet {found}")
    else:
        done.append(f"subnet {found} already owned")
    if not owner.started(found):
        owner.start(found)
        done.append("activated the subnet")
    refused = owner.apply(found, wanted)
    left = drift(owner.hyperparameters(found, list(wanted)), wanted)
    if not left:
        done.append("hyperparameters match product/chain.yaml")
    if validator is not None:
        uid = owner.uid_of(found, validator.hotkey_ss58)
        if uid is None:
            # The hotkey's price is checked before it is paid, with the stake that follows, so a
            # hotkey is never bought at a price nobody agreed to or left without its stake.
            cost = owner.hotkey_cost(found)
            if cost > validator.max_cost_tao:
                raise SetupError(
                    f"Registering the validator hotkey on subnet {found} costs τ{cost:.4f}, above "
                    f"τ{validator.max_cost_tao}; pass --max-validator-cost to allow it"
                )
            check_affordable(
                owner.balance(),
                cost + validator.stake_tao,
                "Registering the validator hotkey and staking to it",
            )
            uid = owner.register_hotkey(found, validator.hotkey_ss58)
            done.append(f"registered the validator hotkey as UID {uid}")
        if owner.stake_of(found, validator.hotkey_ss58) == 0:
            owner.stake(found, validator.hotkey_ss58, validator.stake_tao)
            done.append(f"staked τ{validator.stake_tao} to the validator hotkey")
    if left:
        details = refused or [str(item) for item in left]
        raise SetupError(
            "Some hyperparameters are not set yet; owner changes are rate limited, so run setup "
            "again after two tempos:\n  " + "\n  ".join(details)
        )
    return found, [line for line in done if line]


def status(owner: SubnetOwner, wanted: Hyperparameters, netuid: int | None = None) -> list[str]:
    lines = [
        f"coldkey {owner.owner.coldkey_ss58}: τ{owner.balance():.4f}",
        f"subnet registration costs τ{owner.registration_cost():.4f}",
    ]
    found = find_subnet(owner, netuid)
    if found is None:
        return [*lines, "this coldkey owns no subnet"]
    lines.append(f"subnet {found}: {'active' if owner.started(found) else 'not activated'}")
    lines.append(f"registering a hotkey on it costs τ{owner.hotkey_cost(found):.4f}")
    left = drift(owner.hyperparameters(found, list(wanted)), wanted)
    lines += [str(item) for item in left] or ["hyperparameters match product/chain.yaml"]
    return lines
