"""The default miner on the public subnet: a real coordinator on SQLite and the real submit, with
the chain replaced by one that records commitments."""

import os
import subprocess
import sys
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from test_agent_round import ScriptedChecker

from coordinator.tests.loop_fixture import Loop
from openware_agent_miner import cli, onchain, subnet
from openware_agent_miner.cli_agent import CliAgent
from openware_agent_miner.client import SimError, not_merged
from openware_agent_miner.config import ConfigError, load_config, save_config
from openware_agent_miner.repo import GitError, RefusedError, configure_public, git, head, source
from openware_agent_miner.subnet import SubnetClient
from openware_agent_miner.workflow import Miner, open_rounds
from openware_chain.keys import Keys, dev_keys
from openware_coordinator.models import Upload
from openware_indexer.models import CommitmentRow
from openware_shared.rounds import UploadSettings

pytestmark = pytest.mark.loop

PDF = "pdf-toolkit"
SPLIT = ["pdf.split.extract", "pdf.split.every-page"]
MERGE = ["pdf.merge.add", "pdf.merge.bookmarks", "pdf.merge.invalid"]


@dataclass
class RecordingChain:
    loop: Loop
    fault: Exception | None = None
    unrevealed: int | None = None
    committed: list[int] = field(default_factory=list)

    def pending_reveal_round(self, hotkey: str) -> int | None:
        return self.unrevealed

    def commit(self, keys: Keys, plaintexts: list[bytes], reveal_round: int) -> str:
        if self.fault is not None:
            raise self.fault
        self.loop.chain.block_number += 1
        with self.loop.coordinator.sessions.begin() as session:
            session.add(
                CommitmentRow(
                    block=self.loop.chain.block_number, event_index=0, hotkey=keys.hotkey_ss58,
                    reveal_round=reveal_round, timestamp=self.loop.clock.now,
                )
            )  # fmt: skip
        self.loop.pending = [
            p for p in getattr(self.loop, "pending", []) if p[0] != keys.hotkey_ss58
        ]
        self.loop.pending.append((keys.hotkey_ss58, plaintexts))
        self.committed.append(reveal_round)
        return "1-1"


@dataclass
class Subnet:
    loop: Loop
    chain: RecordingChain
    clone: Path
    client: SubnetClient
    claims: dict[str, float] = field(default_factory=dict)
    """The score of each commit, as its check gave it."""

    def round(self) -> dict[str, Any]:
        found: dict[str, Any] = self.client.current_round()["projects"]
        return found

    def commit(self, feature: str, meets: list[str], seed: str = "a", project: str = PDF) -> str:
        """Work the miner's agent might have done, committed in the clone on the round's base."""
        base = self.round()[project]["base_commit"]
        git(self.clone, "checkout", "-q", "--detach", base)
        bundle = self.loop.bundle("Alice", project, feature, meets, seed=seed, base=base)
        subprocess.run(
            ["git", "apply", "-"], cwd=self.clone, input=bundle.patch.encode(), check=True
        )
        git(self.clone, "add", "-A")
        git(self.clone, "-c", "user.name=m", "-c", "user.email=m@test", "commit", "-qm", "work")
        self.claims[head(self.clone)] = float(bundle.manifest["score"])
        return head(self.clone)

    def send(self, commit: str, project: str = PDF) -> None:
        base = self.round()[project]["base_commit"]
        self.client.send(self.clone, project, base, commit, self.claims[commit])

    def limit(self, monkeypatch: pytest.MonkeyPatch, per_miner: int, per_project: int) -> None:
        settings = replace(
            self.loop.coordinator.rounds(), uploads=UploadSettings(1024, per_miner, per_project)
        )
        monkeypatch.setattr(self.loop.coordinator, "rounds", lambda commit=None: settings)


@pytest.fixture
def net(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Subnet:
    loop = Loop(tmp_path / "subnet", ["Alice", "Bob"])
    settings = replace(
        loop.coordinator.rounds(),
        length_seconds=3600, uploads=UploadSettings(1024, 1, 30),
    )  # fmt: skip
    monkeypatch.setattr(loop.coordinator, "rounds", lambda commit=None: settings)
    loop.clock.now = datetime.now(UTC)
    loop.worker.tick()
    clone = tmp_path / "clone"
    git(tmp_path, "clone", "-q", str(loop.bare), str(clone))
    configure_public(clone, str(loop.bare))
    monkeypatch.setenv(subnet.DEV_URI_ENV, "//Alice")
    config = cli.Config(
        server="http://testserver", name="alice", repo=clone, network="subnet", chain="ws://none",
        netuid=1, cache=tmp_path / "cache",
    )  # fmt: skip
    chain = RecordingChain(loop)
    client = SubnetClient(
        config, http=loop.http, open_chain=lambda: chain, beside=lambda work: None
    )
    return Subnet(loop, chain, clone, client)


def close(net: Subnet) -> int:
    number = net.loop.close_round()
    # The API tells the time by the computer's clock, the round loop by the test's.
    net.loop.worker.tick()
    return number


def test_every_project_has_the_subnets_round_on_mains_newest_commit(net: Subnet) -> None:
    found = net.round()
    assert source(net.clone) == ("openware", "main")
    assert {p: (r["status"], r["base_commit"]) for p, r in found.items()} == {
        p: ("open", net.loop.main()) for p in net.loop.coordinator.projects()
    }
    rounds = open_rounds(net.client.current_round(), 100.0)
    assert rounds[PDF].number == 1 and 100 < rounds[PDF].deadline < 3710


def test_a_checked_commit_is_submitted_scored_and_merged(net: Subnet) -> None:
    sent = net.commit("merge", MERGE)
    net.send(sent)
    assert len(net.chain.committed) == 1
    assert net.client.me()["pushes"] == [{"project": PDF, "commit": sent, "round": 1}]
    close(net)
    me = net.client.me()
    assert [(s["round"], s["status"], s["merged"]) for s in me["submissions"]] == [
        (1, "merged", True)
    ]
    assert me["pushes"] == [] and me["worth"] > 0 and me["weight"] == 1.0
    assert not_merged(net.client, PDF) == ()
    row = net.round()
    assert row[PDF]["base_commit"] == net.loop.main() != git(net.clone, "rev-parse", f"{sent}~1")


def test_a_merge_of_another_project_leaves_a_projects_base(net: Subnet) -> None:
    before = net.round()
    net.send(net.commit("merge", MERGE))
    close(net)
    after = net.round()
    assert after[PDF]["base_commit"] == net.loop.main()
    assert after["example"]["base_commit"] == before["example"]["base_commit"]


def test_a_new_submission_replaces_the_last_one_in_the_round(net: Subnet) -> None:
    net.send(net.commit("split", SPLIT, "first"))
    second = net.commit("split", SPLIT, "second")
    net.send(second)
    number = close(net)
    rows = net.client.me()["submissions"]
    assert [row["round"] for row in rows] == [number], "one submission, not two"
    assert len(net.chain.committed) == 2


def test_a_submission_takes_the_miners_one_project_of_the_round(net: Subnet) -> None:
    net.send(net.commit("split", SPLIT))
    found = net.round()
    assert found[PDF]["status"] == "open", "better work may still replace it"
    assert found["example"]["status"] == "waiting"
    assert found["example"]["waiting"] == "This round's submission is for pdf-toolkit"
    again = SubnetClient(net.client.config, http=net.loop.http)
    assert again.current_round()["projects"]["example"]["status"] == "waiting", "after a restart"
    with pytest.raises(RefusedError, match=r"1 project\(s\) a round"):
        net.client.send(net.clone, "example", found["example"]["base_commit"], head(net.clone), 0.5)
    close(net)
    assert net.round()["example"]["status"] == "open"


def test_a_second_project_of_the_round_keeps_the_first(
    net: Subnet, monkeypatch: pytest.MonkeyPatch
) -> None:
    net.limit(monkeypatch, 3, 30)
    net.send(net.commit("split", SPLIT))
    net.client = SubnetClient(
        net.client.config, http=net.loop.http, open_chain=lambda: net.chain
    )  # a restart in between
    other = net.commit("convert", ["example.convert.basic"], project="example")
    net.send(other, "example")
    number = close(net)
    rows = {r["project"]: r for r in net.client.me()["submissions"]}
    assert set(rows) == {PDF, "example"} and {r["round"] for r in rows.values()} == {number}
    assert all(r["status"] != "invalid" for r in rows.values())


def test_work_that_was_not_tested_is_submitted_again_in_the_next_round(
    net: Subnet, monkeypatch: pytest.MonkeyPatch
) -> None:
    work = net.commit("split", SPLIT)
    net.send(work)
    again: list[dict[str, Any]] = []
    # The API tells the time by the computer's clock, so it takes nothing for the test's next round.
    monkeypatch.setattr(net.client, "_send", lambda repo, works: again.append(works))
    assert net.client.send_again() == [], "its own round still runs"
    net.loop.reveal_round()
    net.loop.worker.tick()
    assert net.client.send_again() == [], "nobody knows yet what became of it"
    # No validator reports in time, so the work ends untested.
    net.loop.clock.advance(net.loop.coordinator.rounds().report_seconds + 1)
    net.loop.worker.tick()
    assert [r["status"] for r in net.client.me()["submissions"]] == ["untested"]
    base = net.round()[PDF]["base_commit"]
    assert net.client.send_again() == [PDF]
    assert again == [{PDF: {"base": base, "commit": work, "claim": net.claims[work]}}]


def test_work_that_merged_is_not_submitted_again(net: Subnet) -> None:
    net.send(net.commit("split", SPLIT))
    close(net)
    assert [r["status"] for r in net.client.me()["submissions"]] == ["merged"]
    net.round()
    assert net.client.send_again() == []


def test_work_on_code_that_changed_is_first_moved_and_checked(net: Subnet) -> None:
    work = net.commit("split", SPLIT)
    net.claims[work] = 0.5
    net.send(work)
    net.loop.submit("Bob", [net.loop.bundle("Bob", PDF, "merge", MERGE)])
    close(net)
    assert [r["status"] for r in net.client.me()["submissions"]] == ["untested"]
    net.round()
    assert net.client.send_again() == []


def test_a_full_project_waits_unless_the_miner_has_a_place(
    net: Subnet, monkeypatch: pytest.MonkeyPatch
) -> None:
    net.limit(monkeypatch, 1, 1)
    work = net.commit("split", SPLIT)
    net.loop.submit("Bob", [net.loop.bundle("Bob", PDF, "split", SPLIT)])
    assert net.round()[PDF]["waiting"] == "Full this round: it takes 1 miners"
    with pytest.raises(RefusedError, match="another project"):
        net.send(work)
    assert net.chain.committed == []


def test_a_paused_project_waits(net: Subnet) -> None:
    pause = {"target": PDF, "reason": "test"}
    admin = {"Authorization": "Bearer secret"}
    assert net.loop.http.post("/v1/admin/controls/pause", json=pause, headers=admin).is_success
    assert net.round()[PDF]["waiting"] == "The owner paused it"


def test_what_the_chain_or_the_coordinator_fails_at_is_tried_again(
    net: Subnet, monkeypatch: pytest.MonkeyPatch
) -> None:
    work = net.commit("split", SPLIT)
    net.chain.fault = ConnectionError("the endpoint went away")
    with pytest.raises(GitError, match="Not committed to the chain") as failed:
        net.send(work)
    assert not isinstance(failed.value, RefusedError)
    net.chain.fault = None
    net.chain.unrevealed = 1
    monkeypatch.setattr(subnet, "CHAIN_WAIT_SECONDS", 1.0)
    with pytest.raises(GitError, match="not revealed the last round"):
        net.send(work)
    net.chain.unrevealed = None
    net.send(work)
    close(net)
    assert [s["status"] for s in net.client.me()["submissions"]] == ["merged"]


def test_a_round_about_to_close_takes_nothing(net: Subnet, monkeypatch: pytest.MonkeyPatch) -> None:
    work = net.commit("split", SPLIT)
    monkeypatch.setattr(subnet, "SUBMIT_SECONDS", 4000.0)
    with pytest.raises(RefusedError, match="closes too soon"):
        net.send(work)
    with net.loop.coordinator.sessions() as session:
        assert session.query(Upload).count() == 0, "the place stays free"


def test_a_repository_behind_the_coordinator_is_said(net: Subnet) -> None:
    git(net.clone, "remote", "set-url", "openware", str(net.clone.parent / "gone"))
    net.client._main = ""
    net.loop.http = net.client.http
    monkey = net.client._get

    def ahead(path: str, **kwargs: Any) -> Any:
        found = monkey(path, **kwargs)
        return found | {"main_commit": "f" * 40} if path == "/v1/info" else found

    net.client._get = ahead  # type: ignore[method-assign]
    with pytest.raises(SimError, match="public repository"):
        net.client.current_round()


def test_a_failed_winner_check_reaches_the_agent() -> None:
    class Failed(SubnetClient):
        def __init__(self) -> None:
            pass

        def me(self, timeout: float | None = None) -> dict[str, Any]:
            row = {"id": 1, "project": PDF, "winner_status": "failed", "message": "Undo is dead"}
            return {"submissions": [row]}

    assert not_merged(Failed(), PDF) == ("winner check: Undo is dead",)


FAKE_AGENT = """
import pathlib, sys
prompt = sys.stdin.read()
src = pathlib.Path("tools/pdf-toolkit/src")
src.mkdir(parents=True, exist_ok=True)
name = "next" if "## Next" in prompt else "fixed" if "Check result" in prompt else "feature"
(src / f"{name}.ts").write_text(f"export const {name} = 1;\\n")
"""


def test_the_miner_works_through_a_round_and_submits_each_improvement(
    net: Subnet, tmp_path: Path
) -> None:
    script = tmp_path / "agent.py"
    script.write_text(FAKE_AGENT)
    said: list[str] = []
    miner = Miner(
        repo=net.clone, name="alice", projects=(PDF,), push_margin=5, max_fix_rounds=2,
        time_budget=None, checker=ScriptedChecker(), check_hint="run the check", say=said.append,
        make_agent=lambda job: CliAgent(
            (sys.executable, str(script)), job.tree.path, tmp_path / "agent.log",
            dict(os.environ), echo=False,
        ),
        send=net.client.send, branches="mining",
    )  # fmt: skip
    [outcome] = miner.mine(net.client.current_round, once=True)
    assert outcome.pushed == head(net.clone) and outcome.value == 7.5, said
    assert git(net.clone, "symbolic-ref", "--short", "HEAD").strip() == "mining/pdf-toolkit"
    assert f"{PDF}: Pushed value 7.50 in round 1" in said
    assert len(net.chain.committed) == 2, "the first passing work, and the better one"
    assert net.client.me()["pushes"] == [{"project": PDF, "commit": outcome.pushed, "round": 1}]
    close(net)
    [row] = net.client.me()["submissions"]
    assert row["round"] == 1 and row["project"] == PDF


# Setting up


@pytest.fixture
def clone(net: Subnet, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(cli, "_client", lambda config: net.client)
    monkeypatch.setattr(onchain, "registered", lambda config, hotkey: True)
    monkeypatch.setattr(cli, "registered", subnet.registered)
    (net.clone / "subnet").mkdir(exist_ok=True)
    (net.clone / "subnet/.env.local").write_text(
        "OPENWARE_COORDINATOR_URL=https://coordinator.test\nOPENWARE_NETUID=7\n"
        "OPENWARE_CHAIN_URL=wss://chain.test\nOPENWARE_MINER_WALLET_NAME=mine\n"
    )
    for name in ("OPENWARE_COORDINATOR_URL", "OPENWARE_NETUID", "OPENWARE_CHAIN_URL",
                 "OPENWARE_DEVSIM_SERVER", "OPENWARE_DEVSIM_TOKEN"):  # fmt: skip
        monkeypatch.delenv(name, raising=False)
    return net.clone


def init(clone: Path, *more: str) -> int:
    path = clone.parent / "config.yaml"
    return cli.main(["--config", str(path), "init", "--repo", str(clone), "--skip-install", *more])


def test_init_reads_what_the_miner_command_reads(clone: Path, net: Subnet) -> None:
    assert init(clone) == 0
    config = load_config(clone.parent / "config.yaml")
    assert (config.network, config.server, config.netuid) == (
        "subnet", "https://coordinator.test", 7,
    )  # fmt: skip
    assert config.name == dev_keys("//Alice").hotkey_ss58[:8] and config.wallet_name == "mine"
    assert config.repository == str(net.loop.bare), "the clone's own origin"
    browser = {p.id for p in net.loop.coordinator.projects().values() if not p.native}
    assert set(config.projects) == browser, "a desktop app needs more than every miner has"

    # A second init keeps what the miner's page or its owner changed since.
    save_config(replace(config, projects=(PDF,), parallel=2), clone.parent / "config.yaml")
    assert init(clone, "--agent", "anthropic") == 0
    config = load_config(clone.parent / "config.yaml")
    assert (config.projects, config.parallel, config.agent.mode) == ((PDF,), 2, "api")


def test_init_says_what_is_missing(
    clone: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(onchain, "registered", lambda config, hotkey: False)
    assert init(clone) == 2
    assert "is not registered on subnet 7" in capsys.readouterr().err
    monkeypatch.setenv("OPENWARE_DEVSIM_SERVER", "https://sim.test")
    assert init(clone) == 2
    assert "pass --network" in capsys.readouterr().err
    monkeypatch.delenv("OPENWARE_DEVSIM_SERVER")
    (clone / "subnet/.env.local").write_text("OPENWARE_COORDINATOR_URL=https://c.test\n")
    assert init(clone) == 2
    assert "OPENWARE_NETUID" in capsys.readouterr().err


def test_a_wallet_that_cannot_be_read_stops_the_miner_before_it_works(
    clone: Path, net: Subnet, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert init(clone) == 0
    monkeypatch.delenv(subnet.DEV_URI_ENV)
    net.client._keys = None
    net.client.config = replace(net.client.config, wallet_name="gone", wallet_path=str(clone))
    assert cli.main(["--config", str(clone.parent / "config.yaml"), "round"]) == 2
    assert "of wallet gone cannot be read" in capsys.readouterr().err


def test_status_and_direct_on_the_subnet(clone: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert init(clone) == 0
    path = str(clone.parent / "config.yaml")
    assert cli.main(["--config", path, "status"]) == 0
    assert "on subnet 7: 0.00% of the weight" in capsys.readouterr().out
    assert cli.main(["--config", path, "direct", "on"]) == 2


def test_windows_is_told_where_to_mine(net: Subnet, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(subnet.sys, "platform", "win32")
    with pytest.raises(ConfigError, match="Docker or in WSL 2"):
        subnet.subnet_keys(net.client.config)
