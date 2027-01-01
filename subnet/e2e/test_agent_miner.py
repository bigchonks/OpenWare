"""The default miner on a local chain: set up from the variables a miner fills in, then a checked
commit submitted, scored and merged. The agent and the check are left out; tests of the agent miner
cover them.

Run with `OPENWARE_E2E_ROUND_SECONDS=60 uv run pytest -m e2e e2e/test_agent_miner.py`. It takes about
five minutes.
"""

import subprocess
from collections.abc import Iterator
from functools import partial
from pathlib import Path

import pytest

from e2e import waiting
from e2e.scenario import CLAIM, GIT, change
from e2e.stack import CHAIN_URL, COORDINATOR_URL, Stack, running
from openware_agent_miner import cli, subnet
from openware_agent_miner.config import load_config
from openware_agent_miner.repo import GitError, RefusedError, git, head
from openware_agent_miner.subnet import SubnetClient
from openware_chain.keys import dev_keys

pytestmark = pytest.mark.e2e
PDF = "pdf-toolkit"
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]

wait_for = partial(waiting.wait_for, retry_on=(GitError, subnet.SimError))


@pytest.fixture(scope="module")
def stack(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Stack]:
    with running(tmp_path_factory.mktemp("agent")) as found:
        yield found


def test_the_default_miner_submits_and_is_scored(
    stack: Stack, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The rounds here are a minute long.
    monkeypatch.setattr(subnet, "SUBMIT_SECONDS", 25.0)
    clone, settings = tmp_path / "clone", tmp_path / "config.yaml"
    [bare] = (stack.scenario / "repo").glob("*.git")
    git(tmp_path, "clone", "-q", str(bare), str(clone))
    (clone / "subnet").mkdir(exist_ok=True)
    (clone / "subnet/.env.local").write_text(
        f"OPENWARE_COORDINATOR_URL={COORDINATOR_URL}\nOPENWARE_CHAIN_URL={CHAIN_URL}\n"
        f"OPENWARE_NETUID={stack.subnet.netuid}\n"
    )
    setup = ["--config", str(settings), "init", "--repo", str(clone), "--skip-install"]
    monkeypatch.setenv(subnet.DEV_URI_ENV, "//Nobody")
    assert cli.main(setup) == 2, "a key without a place on the subnet cannot mine"
    monkeypatch.setenv(subnet.DEV_URI_ENV, "//M1")
    assert cli.main(setup) == 0
    client = SubnetClient(load_config(settings))

    base = client.current_round()["projects"][PDF]["base_commit"]
    git(clone, "checkout", "-q", "--detach", base)
    patch, _ = change(PDF, "split", SPLIT, "agent", base)
    subprocess.run(["git", "apply", "-"], cwd=clone, input=patch.encode(), check=True)
    git(clone, "add", "-A", "tools")
    subprocess.run([*GIT, "commit", "-qm", "work"], cwd=clone, check=True)
    work = head(clone)

    def sent() -> bool:
        try:
            client.send(clone, PDF, base, work, CLAIM)
        except RefusedError:
            return False
        return True

    wait_for(sent, 180, "a round to take the work")
    [push] = client.me()["pushes"]
    assert push["commit"] == work
    row = wait_for(
        lambda: next((s for s in client.me()["submissions"] if s["merged"]), None),
        300,
        "the submission to merge",
        every=5,
    )
    assert row["round"] == push["round"] and row["value"] > 0
    me = client.me()
    assert me["weight"] == 1.0 and me["hotkey"] == dev_keys("//M1").hotkey_ss58
    assert client.current_round()["projects"][PDF]["base_commit"] != base
