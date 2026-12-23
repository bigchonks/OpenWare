import subprocess
from pathlib import Path
from typing import Any

import pytest

from devsim.tests.sim_fixture import GIT
from devsim.tests.sim_fixture import git as local_git
from openware_devsim import gitrepo
from openware_devsim.direct import direct_ref
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.testnet import Gateway, follow_main
from openware_devsim.worker import Operations
from openware_miner.merge import MergeError

PDF = "pdf-toolkit"
FILE = "tools/pdf-toolkit/change.ts"


class Subnet:
    """The subnet's main and a coordinator that puts each owner merge on it, or refuses it."""

    def __init__(self, folder: Path, source: Path) -> None:
        self.main = folder / "main.git"
        subprocess.run([*GIT, "clone", "-q", "--bare", str(source), str(self.main)], check=True)
        local_git(self.main, "branch", "-m", "staging", "main")
        self.work = folder / "coordinator"
        self.rows: list[dict[str, Any]] = []
        self.refuse = ""
        self.failures: list[MergeError] = []
        self.lose_answer = False

    def head(self) -> str:
        return local_git(self.main, "rev-parse", "main")

    def commit(self, patch: str = "", path: str = "", text: str = "") -> str:
        subprocess.run(["rm", "-rf", str(self.work)], check=True)
        local_git(self.main.parent, "clone", "-q", "-b", "main", str(self.main), str(self.work))
        if patch:
            file = self.work.parent / "merge.patch"
            file.write_text(patch)
            local_git(self.work, "apply", "--index", str(file))
        else:
            (self.work / path).write_text(text)
            local_git(self.work, "add", "-A")
        local_git(self.work, "commit", "-qm", "merge")
        local_git(self.work, "push", "-q", "origin", "HEAD:main")
        return self.head()

    def request(self, method: str, path: str, data: Any = None) -> Any:
        if self.failures:
            raise self.failures.pop(0)
        if path == "/v1/dashboard":
            return {"owner_merges": self.rows}
        if method == "POST":
            row = {"id": len(self.rows) + 1, "reason": data["reason"], "message": self.refuse}
            row |= {"status": "refused"} if self.refuse else {"status": "merged"}
            row["commit"] = None if self.refuse else self.commit(data["patch"])
            self.rows.append(row)
            if self.lose_answer:
                self.lose_answer = False
                raise MergeError("502: Bad gateway", unreachable=True)
            return {"id": row["id"]}
        return self.rows[int(path.rsplit("/", 1)[1]) - 1]


class Setup:
    def __init__(self, settings: Settings, folder: Path) -> None:
        self.subnet = Subnet(folder, settings.repo)
        self.settings = Settings(data=folder / "gateway", release_api=None)
        follow_main(self.settings.repo, str(self.subnet.main))
        self.store = Store(self.settings.db)
        self.clone = folder / "miner"
        local_git(folder, "clone", "-q", "-b", "staging", str(self.settings.repo), "miner")
        self.gateway = self.start()

    def start(self) -> Gateway:
        ops = Operations(self.settings, self.store)
        gateway = Gateway(self.settings, self.store, ops.config, self.subnet, str(self.subnet.main))
        object.__setattr__(gateway.merger, "wait", lambda _: None)
        return gateway

    def push(self, path: str, text: str) -> dict[str, Any]:
        (self.clone / path).write_text(text)
        local_git(self.clone, "add", "-A")
        local_git(self.clone, "commit", "-qm", "work")
        local_git(self.clone, "push", "-qf", "origin", f"HEAD:{direct_ref('pc', PDF)}")
        self.store.add_direct("pc", PDF, local_git(self.clone, "rev-parse", "HEAD"))
        return self.last()

    def last(self) -> dict[str, Any]:
        return self.store.direct_merges(1)[0]

    def on_main(self, path: str = FILE) -> str:
        return local_git(self.subnet.main, "show", f"main:{path}")


@pytest.fixture
def setup(settings: Settings, tmp_path: Path) -> Setup:
    return Setup(settings, tmp_path)


def test_pushes_reach_main_and_later_ones_go_on_from_the_miners_own_commits(setup: Setup) -> None:
    setup.push(FILE, "one\n")
    assert setup.gateway.step()
    assert (setup.last()["status"], setup.on_main()) == ("merged", "one")
    assert setup.last()["staging_after"] == setup.subnet.head()
    assert gitrepo.head(setup.settings.repo, "staging") == setup.subnet.head()

    setup.subnet.commit(path="tools/pdf-toolkit/other.ts", text="other\n")
    setup.push(FILE, "one\ntwo\n")
    assert setup.gateway.step()
    assert setup.last()["status"] == "merged"
    assert setup.on_main() == "one\ntwo"
    assert setup.on_main("tools/pdf-toolkit/other.ts") == "other"
    assert not setup.gateway.step()


def test_a_push_outside_the_tool_directory_never_reaches_the_coordinator(setup: Setup) -> None:
    setup.push("product/projects.yaml", "projects: {}\n")
    setup.gateway.step()
    assert setup.last()["status"] == "refused" and "PROTECTED" in setup.last()["reason"]
    assert setup.subnet.rows == []


def test_the_coordinators_refusal_is_the_miners_answer(setup: Setup) -> None:
    setup.subnet.refuse = "MINER_BUILD: it does not build"
    setup.push(FILE, "one\n")
    setup.gateway.step()
    assert setup.last()["status"] == "refused"
    assert setup.last()["reason"] == "MINER_BUILD: it does not build"


def test_a_push_waits_while_the_coordinator_is_away_and_merges_once(setup: Setup) -> None:
    setup.subnet.failures = [MergeError("Cannot reach it", unreachable=True)] * 3
    setup.subnet.lose_answer = True
    setup.push(FILE, "one\n")
    setup.gateway.step()
    assert setup.last()["status"] == "merged" and len(setup.subnet.rows) == 1


def test_a_restarted_gateway_takes_up_the_merge_it_had_queued(setup: Setup) -> None:
    row = setup.push(FILE, "one\n")
    setup.gateway.step()
    setup.store.update_direct(row["id"], status="running", staging_after=None)
    assert setup.start().step()
    assert setup.last()["status"] == "merged" and len(setup.subnet.rows) == 1


def test_a_stopped_gateway_keeps_the_push_queued(setup: Setup) -> None:
    setup.subnet.failures = [MergeError("Cannot reach it", unreachable=True)]
    setup.push(FILE, "one\n")
    setup.gateway.stopping.set()
    setup.gateway.step()
    assert setup.last()["status"] == "queued"
