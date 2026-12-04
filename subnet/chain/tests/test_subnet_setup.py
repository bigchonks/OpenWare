from typing import Any

import pytest

from openware_chain.keys import dev_keys
from openware_chain.subnet_setup import (
    FEE_RESERVE_TAO,
    SetupError,
    SubnetOwner,
    Validator,
    check_affordable,
    drift,
    setup,
    status,
)

WANTED: dict[str, int | bool] = {"tempo": 360, "yuma3_enabled": True, "weights_version": 1}
VALIDATOR = dev_keys("//Validator").hotkey_ss58


class FakeOwner(SubnetOwner):
    """The chain as a few fields, recording every paid step."""

    def __init__(self, balance: float = 2.0, cost: float = 1.0, owned: list[int] | None = None):
        super().__init__(client=None, owner=dev_keys("//Owner"))
        self.funds, self.cost, self.owned = balance, cost, owned or []
        self.active: set[int] = set()
        self.params: dict[str, int | bool | None] = {"tempo": 99, "yuma3_enabled": False}
        self.refuse: set[str] = set()
        self.uids: dict[str, int] = {}
        self.hotkey_price = 0.05
        self.stakes: dict[str, int] = {}
        self.paid: list[str] = []

    def balance(self) -> float:
        return self.funds

    def registration_cost(self) -> float:
        return self.cost

    def owned_subnets(self) -> list[int]:
        return self.owned

    def register(self, max_cost_tao: float) -> int:
        if self.cost > max_cost_tao:
            raise SetupError("above max cost")
        check_affordable(self.funds, self.cost, "Registering a subnet")
        self.funds -= self.cost
        self.owned.append(7)
        self.paid.append("register")
        return 7

    def started(self, netuid: int) -> bool:
        return netuid in self.active

    def start(self, netuid: int) -> None:
        self.active.add(netuid)

    def hyperparameters(self, netuid: int, names: list[str]) -> dict[str, Any]:
        return {name: self.params.get(name) for name in names}

    def apply(self, netuid: int, wanted: dict[str, int | bool]) -> list[str]:
        refused = []
        for item in drift(self.hyperparameters(netuid, list(wanted)), wanted):
            if item.name in self.refuse:
                refused.append(f"{item.name}: rate limited")
            else:
                self.params[item.name] = item.wanted
        return refused

    def uid_of(self, netuid: int, hotkey_ss58: str) -> int | None:
        return self.uids.get(hotkey_ss58)

    def hotkey_cost(self, netuid: int) -> float:
        return self.hotkey_price

    def register_hotkey(self, netuid: int, hotkey_ss58: str) -> int:
        self.funds -= self.hotkey_price
        self.uids[hotkey_ss58] = len(self.uids) + 1
        self.paid.append("register hotkey")
        return self.uids[hotkey_ss58]

    def stake_of(self, netuid: int, hotkey_ss58: str) -> int:
        return self.stakes.get(hotkey_ss58, 0)

    def stake(self, netuid: int, hotkey_ss58: str, amount_tao: float) -> None:
        self.stakes[hotkey_ss58] = int(amount_tao * 1e9)
        self.paid.append("stake")


def test_drift_lists_only_differences_and_treats_booleans_as_integers() -> None:
    current = {"tempo": 360, "yuma3_enabled": 1, "weights_version": 0}
    assert [d.name for d in drift(current, WANTED)] == ["weights_version"]
    assert [d.name for d in drift({}, WANTED)] == ["tempo", "yuma3_enabled", "weights_version"]


def test_a_paid_step_keeps_a_reserve_for_fees() -> None:
    check_affordable(1.0 + FEE_RESERVE_TAO, 1.0, "Registering a subnet")
    with pytest.raises(SetupError, match=r"holds τ1\.0000"):
        check_affordable(1.0, 1.0, "Registering a subnet")


def test_setup_registers_once_and_a_second_run_pays_for_nothing() -> None:
    owner = FakeOwner()
    netuid, done = setup(owner, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1))
    assert netuid == 7 and done[0] == "registered subnet 7"
    assert owner.paid == ["register", "register hotkey", "stake"]
    assert owner.started(7) and not drift(owner.hyperparameters(7, list(WANTED)), WANTED)

    again, done = setup(owner, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1))
    assert again == 7 and done == [
        "subnet 7 already owned",
        "hyperparameters match product/chain.yaml",
    ]
    assert owner.paid == ["register", "register hotkey", "stake"]


def test_setup_refuses_a_registration_it_cannot_afford_or_above_the_cap() -> None:
    with pytest.raises(SetupError, match=r"holds τ1\.0000"):
        setup(FakeOwner(balance=1.0), WANTED, max_cost_tao=1.5)
    with pytest.raises(SetupError, match="above max cost"):
        setup(FakeOwner(cost=3.0, balance=10.0), WANTED, max_cost_tao=1.5)


def test_setup_adopts_the_owned_subnet_and_needs_a_netuid_when_there_are_several() -> None:
    owner = FakeOwner(owned=[12])
    assert setup(owner, WANTED, max_cost_tao=1.5)[0] == 12 and owner.paid == []
    with pytest.raises(SetupError, match="pass --netuid"):
        setup(FakeOwner(owned=[12, 13]), WANTED, max_cost_tao=1.5)
    with pytest.raises(SetupError, match="not owned"):
        setup(FakeOwner(owned=[12]), WANTED, max_cost_tao=1.5, netuid=40)


def test_setup_finishes_the_other_steps_then_reports_a_refused_change() -> None:
    owner = FakeOwner(owned=[12])
    owner.refuse = {"tempo"}
    with pytest.raises(SetupError, match="tempo: rate limited"):
        setup(owner, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1))
    assert owner.params["yuma3_enabled"] is True and owner.paid == ["register hotkey", "stake"]


def test_setup_does_not_buy_a_validator_hotkey_above_its_cap_or_without_room_for_its_stake() -> (
    None
):
    dear = FakeOwner(owned=[7])
    dear.hotkey_price = 0.98
    with pytest.raises(SetupError, match=r"costs τ0\.9800, above τ0\.1; pass --max-validator-cost"):
        setup(dear, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1))
    assert dear.paid == []

    short = FakeOwner(owned=[7], balance=0.12)
    with pytest.raises(SetupError, match="Registering the validator hotkey and staking to it"):
        setup(short, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1))
    assert short.paid == []

    allowed = FakeOwner(owned=[7])
    allowed.hotkey_price = 0.98
    setup(allowed, WANTED, max_cost_tao=1.5, validator=Validator(VALIDATOR, 0.1, max_cost_tao=1.0))
    assert allowed.paid == ["register hotkey", "stake"]


def test_status_reports_balance_cost_and_drift() -> None:
    lines = status(FakeOwner(owned=[12]), WANTED)
    assert lines[0].endswith("τ2.0000") and "subnet 12: not activated" in lines
    assert "tempo: chain has 99, product/chain.yaml wants 360" in lines
    assert "registering a hotkey on it costs τ0.0500" in lines
    assert status(FakeOwner(), WANTED)[-1] == "this coldkey owns no subnet"
