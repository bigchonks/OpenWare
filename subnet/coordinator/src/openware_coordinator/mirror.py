"""Pushes main to the public repository, which validators and miners read.

The coordinator's bare repository is the only place main changes: merges and reverts from the
coordinator, spec changes the owner pushes. The mirror only ever fast-forwards, so a public main
that moved on its own is reported instead of overwritten.
"""

import logging
import threading
from pathlib import Path

from openware_coordinator.repo import main_commit
from openware_coordinator.service import Coordinator
from openware_harness.git import GitError, clear_stale_locks, run_git

log = logging.getLogger("openware_coordinator.mirror")


class MirrorWorker:
    def __init__(self, coordinator: Coordinator, remote: str) -> None:
        self.coordinator = coordinator
        self.remote = remote
        self.pushed: str | None = None
        self.stopping = threading.Event()

    def step(self) -> bool:
        """Pushes main when it changed since the last push. Returns True when it pushed."""
        main = main_commit(self.coordinator.settings.repo)
        if main == self.pushed:
            return False
        # The public repository may be a folder of this server, where a restart can leave a lock.
        if Path(self.remote).is_dir():
            clear_stale_locks(Path(self.remote))
        run_git(
            self.coordinator.settings.repo,
            "push",
            "--quiet",
            self.remote,
            "refs/heads/main:refs/heads/main",
        )
        self.pushed = main
        log.info("Pushed main %s to the public repository", main[:9])
        return True

    def run(self, poll_seconds: float = 10.0) -> None:
        while not self.stopping.is_set():
            try:
                self.step()
            except GitError as error:
                # The remote usually carries an access token. GitError leaves credentials out of
                # its message; a traceback adds nothing to git's own output.
                log.warning("Pushing main to the public repository failed; retrying: %s", error)
            except Exception:
                log.exception("Pushing main to the public repository failed; retrying")
            self.stopping.wait(poll_seconds)
