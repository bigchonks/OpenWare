"""openware-subnet against a local chain: the same command the owner runs on testnet and mainnet."""

import subprocess
import time
from collections.abc import Iterator
from typing import Any

import bittensor as bt
import httpx
import pytest

from openware_chain.keys import Keys, dev_keys
from openware_chain.localnet import SUDO_URI, _ok, _sudo
from openware_chain.subnet_cli import main
from openware_chain.subnet_setup import SubnetOwner, drift
from openware_shared.chain_settings import load_hyperparameters
from openware_shared.repo import find_root

pytestmark = pytest.mark.chain

IMAGE = (
    "ghcr.io/raofoundation/subtensor-localnet"
    "@sha256:64f56c4b5485c2bf1f299ce792423517217acd7e763549dab311c74e784bee2b"
)
PORT = 9955
URL = f"ws://127.0.0.1:{PORT}"
OWNER, POOR, VALIDATOR = "//SubnetOwner", "//PoorOwner", "//SubnetValidator"


def _ready() -> bool:
    body = {"id": 1, "jsonrpc": "2.0", "method": "system_health"}
    try:
        return httpx.post(f"http://127.0.0.1:{PORT}", json=body, timeout=2).status_code == 200
    except httpx.HTTPError:
        return False


@pytest.fixture(scope="module")
def client() -> Iterator[Any]:
    name = f"openware-subnet-setup-{PORT}"
    subprocess.run(["docker", "rm", "-f", name], capture_output=True, check=False)
    subprocess.run(
        ["docker", "run", "-d", "--rm", "--name", name, "-p", f"127.0.0.1:{PORT}:9944", IMAGE, "True"],
        check=True, capture_output=True,
    )  # fmt: skip
    try:
        deadline = time.monotonic() + 180
        while not _ready():
            assert time.monotonic() < deadline, "the local chain did not start"
            time.sleep(1)
        client: Any = bt.Subtensor(URL)
        sudo = Keys(dev_keys(SUDO_URI).coldkey, dev_keys(SUDO_URI).coldkey)
        calls = bt.calls.AdminUtils
        _sudo(client, sudo, calls.sudo_set_start_call_delay(delay=0), "start call delay")
        _sudo(client, sudo, calls.sudo_set_admin_freeze_window(window=3), "freeze window")
        for uri, amount in [(OWNER, 20_000), (POOR, 1)]:
            transfer = bt.Transfer(dest_ss58=dev_keys(uri).coldkey_ss58, amount_tao=bt.tao(amount))
            _ok(client.execute(transfer, sudo), "fund")
        yield client
    finally:
        subprocess.run(["docker", "rm", "-f", name], capture_output=True, check=False)


def run(*args: str) -> int:
    return main(["setup", "--network", URL, *args])


def test_setup_registers_configures_and_is_safe_to_rerun(
    client: Any, capsys: pytest.CaptureFixture[str]
) -> None:
    validator = dev_keys(VALIDATOR).hotkey_ss58
    args = ["--dev-uri", OWNER, "--max-cost", "100000", "--validator-ss58", validator]
    assert run(*args) == 0, capsys.readouterr().err
    first = capsys.readouterr().out
    assert "registered subnet" in first and "staked τ0.1 to the validator hotkey" in first

    owner = SubnetOwner(client, dev_keys(OWNER))
    (netuid,) = owner.owned_subnets()
    wanted = load_hyperparameters(find_root())
    assert drift(owner.hyperparameters(netuid, list(wanted)), wanted) == []
    assert owner.started(netuid)
    assert owner.uid_of(netuid, validator) is not None and owner.stake_of(netuid, validator) > 0

    balance = owner.balance()
    assert run(*args) == 0, capsys.readouterr().err
    assert capsys.readouterr().out.splitlines() == [
        f"subnet {netuid} already owned",
        "hyperparameters match product/chain.yaml",
        f"OPENWARE_NETUID={netuid}",
    ]
    assert owner.owned_subnets() == [netuid] and owner.balance() == pytest.approx(balance)


def test_setup_refuses_a_registration_the_coldkey_cannot_pay_for(
    client: Any, capsys: pytest.CaptureFixture[str]
) -> None:
    assert run("--dev-uri", POOR, "--max-cost", "100000") == 1
    assert "Registering a subnet costs" in capsys.readouterr().err
    assert SubnetOwner(client, dev_keys(POOR)).owned_subnets() == []
