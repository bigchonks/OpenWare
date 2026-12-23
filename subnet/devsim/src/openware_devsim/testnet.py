"""The gateway between the owner's own agent miner and the public subnet.

It is a sim without rounds whose staging follows the subnet's main. A direct push becomes an owner
merge at the coordinator, which builds it and puts it on main. The gateway alone holds the admin
token: the miner, whose agent runs any command it likes, holds only a token for its own direct refs.
"""

import logging
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.direct import DirectMerger, Refused
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_harness.git import run_git
from openware_miner.merge import Admin, MergeError
from openware_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("openware_devsim.testnet")
POLL_SECONDS = 15.0
SSH = "ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4"


def follow_main(repo: Path, source: str) -> None:
    """Brings staging to the subnet's main, in a repository made here the first time."""
    if not repo.is_dir():
        repo.parent.mkdir(parents=True, exist_ok=True)
        run_git(repo.parent, "init", "--quiet", "--bare", "--initial-branch=staging", repo.name)
    gitrepo.configure(repo, gitrepo.MAX_PUSH_KB)
    gitrepo.install_hook(repo)
    fetch_main(repo, source)


def fetch_main(repo: Path, source: str) -> None:
    refs = "refs/heads/main:refs/heads/staging"
    run_git(repo, "-c", f"core.sshCommand={SSH}", "fetch", "--quiet", "--no-tags", source, refs)


@dataclass(frozen=True, slots=True, kw_only=True)
class OwnerMerger(DirectMerger):
    admin: Admin
    source: str
    wait: Callable[[float], object]

    def _ask(self, call: Callable[[], Any]) -> Any:
        """The coordinator's answer. While it cannot be reached the push waits: that says nothing
        about the push."""
        while True:
            try:
                return call()
            except MergeError as error:
                if not error.unreachable:
                    raise Refused(f"The coordinator refused the merge: {error}") from error
                log.warning("%s; trying again", error)
            self._pause()

    def _pause(self) -> None:
        self.wait(POLL_SECONDS)
        if self.stopping():
            raise HarnessError(ErrorCode.VALIDATOR_REPO, "The gateway is stopping")

    def _known(self, reason: str) -> int | None:
        """The owner merge an earlier try made of this push, so that a restart or an answer lost
        on the way never merges it twice."""
        rows = self.admin.request("GET", "/v1/dashboard")["owner_merges"]
        return next(
            (int(r["id"]) for r in rows if r["reason"] == reason and r["status"] != "refused"), None
        )

    def _merge(self, row: dict[str, Any], head: str, work: Path) -> str:
        reason = f"Direct push {row['commit_sha']} from {row['miner']}"
        merge_id = self._ask(lambda: self._known(reason))
        if merge_id is None:
            body = {
                "project": row["project"],
                "base_commit": head,
                "patch": self._checked(row, head, work).diff,
                "reason": reason,
            }

            def queue() -> int:
                known = self._known(reason)
                if known is not None:
                    return known
                return int(self.admin.request("POST", "/v1/admin/merges", body)["id"])

            merge_id = self._ask(queue)
        return self._landed(merge_id)

    def _landed(self, merge_id: int) -> str:
        """Waits for the coordinator and returns the commit the push became on main."""
        while True:
            state = self._ask(lambda: self.admin.request("GET", f"/v1/admin/merges/{merge_id}"))
            if state["status"] == "refused":
                raise Refused(str(state["message"]))
            if state["status"] == "merged":
                fetch_main(self.repo, self.source)
                return str(state["commit"])
            self._pause()


class Gateway:
    """Follows main and merges the queued pushes, one at a time, until it is stopped."""

    def __init__(
        self,
        settings: Settings,
        store: Store,
        config: Callable[..., Any],
        admin: Admin,
        source: str,
    ) -> None:
        self.stopping = threading.Event()
        self.store = store
        self.merger = OwnerMerger(
            settings.repo, settings.cache, store, config, self.stopping.is_set,
            admin=admin, source=source, wait=self.stopping.wait,
        )  # fmt: skip

    def step(self) -> bool:
        """Merges or refuses the oldest queued push. False when none is queued."""
        fetch_main(self.merger.repo, self.merger.source)
        row = self.store.next_direct()
        if row is None:
            return False
        self.merger.run(row)
        return True

    def run(self) -> None:
        while not self.stopping.is_set():
            try:
                if self.step():
                    continue
            except Exception:
                log.exception("The gateway's step failed; trying again")
            self.stopping.wait(POLL_SECONDS)
