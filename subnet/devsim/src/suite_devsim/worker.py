"""The background worker: one thread runs every heavy job in order, so builds and browser runs
never compete for the host's CPUs or the serve ports."""

import logging
import queue
import shutil
import threading
import time
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.config import OwnerConfig, config_at
from suite_devsim.evaluate import Evaluator
from suite_devsim.merge import merge_project
from suite_devsim.promote import Promoter
from suite_devsim.publish import Publisher
from suite_devsim.rounds import Outcome, RoundMachine
from suite_devsim.settings import Settings
from suite_devsim.snapshot import PENDING, owner_update
from suite_devsim.store import Store
from suite_harness.git import run_git
from suite_harness.local.base import BaseResults, BaseTree, built_tree, load_base, prepare_base
from suite_harness.local.run import stop_running
from suite_releaser.client import ReleaseApi, ReleaseApiError
from suite_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("suite_devsim.worker")


class Operations:
    """The round machine's heavy work, against the real repository, cache and release service."""

    def __init__(self, settings: Settings, store: Store) -> None:
        self.settings = settings
        self.store = store
        self.evaluator = Evaluator(settings, self.prepare)
        api = None
        if settings.release_api and settings.release_token_file.is_file():
            api = ReleaseApi(settings.release_api, settings.release_token_file.read_text().strip())
        self.publisher = Publisher(settings.repo, store, self.projects, self.built_tree, api)
        self.retire: set[str] = set()
        """Browser tests the next owner update deletes."""
        self.reset: set[str] = set()
        """Tool directories the next owner update puts back to the owner's copy."""
        self.update_problem = ""
        """Why the last owner update was refused, until one is accepted."""

    def config(self, commit: str | None = None) -> OwnerConfig:
        return config_at(self.settings.repo, commit or self.staging_head(), self.settings.cache)

    def projects(self) -> tuple[str, ...]:
        return self.config().devsim.projects

    def round_minutes(self) -> float:
        return self.settings.round_minutes or self.config().devsim.round_minutes

    def built_tree(self, commit: str) -> Path | None:
        directory = self.settings.cache / "bases" / commit
        return directory / "repo" if (directory / "built").is_file() else None

    def staging_head(self) -> str:
        return gitrepo.head(self.settings.repo, "staging")

    def tree_of(self, commit: str) -> str:
        return gitrepo.tree_of(self.settings.repo, commit)

    def previous(self, commit: str) -> BaseResults | None:
        """The results of the last round's base, which say what was met before `commit`."""
        current = self.store.current_round()
        if current is None or current["base_commit"] == commit:
            return None
        base = load_base(self.settings.cache, current["base_commit"])
        return base.results if base else None

    def prepare(self, commit: str) -> BaseTree:
        """The built base of a staging commit. A base that does not build is not retried."""
        failed = self.settings.cache / "bases" / commit / "failed.txt"
        if failed.is_file():
            raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, failed.read_text())
        try:
            return prepare_base(
                self.settings.repo,
                commit,
                self.settings.cache,
                self.settings.serve_ports,
                self.config(commit).devsim.projects,
                self.settings.jobs,
                self.previous(commit),
            )
        except HarnessError as error:
            if error.code == ErrorCode.VALIDATOR_BASE_BROKEN:
                failed.write_text(error.message[-8000:])
            raise

    def owner_update(self) -> None:
        """Commits the owner's files, then moves staging to that commit only if it builds and
        passes the check's static steps, so a broken update never fails every submission."""
        retire, self.retire = tuple(sorted(self.retire)), set()
        reset, self.reset = tuple(sorted(self.reset)), set()
        repo, before = self.settings.repo, self.staging_head()
        commit = owner_update(
            self.settings.source,
            repo,
            self.settings.cache / "owner-update",
            self.config().tool_dirs,
            retire,
            reset,
        )
        if commit is None:
            log.info("Owner update: no changes")
            return
        try:
            self.prepare(commit)
        except HarnessError as error:
            self.update_problem = f"Owner update {commit[:9]} refused: {error.message}"[:6000]
            log.warning(self.update_problem)
            return
        finally:
            run_git(repo, "update-ref", "-d", PENDING)
        gitrepo.move_ref(repo, "refs/heads/staging", commit, before)
        self.update_problem = ""
        log.info("Owner update: staging is now %s", commit[:9])

    def freeze(self, number: int) -> list[gitrepo.MinerRef]:
        return gitrepo.freeze(self.settings.repo, number)

    def evaluate(self, submission: dict[str, Any]) -> Outcome:
        return self.evaluator.evaluate(submission)

    def recheck(self, submission: dict[str, Any], head: str) -> Outcome:
        return self.evaluator.evaluate(submission, onto=head, label="recheck")

    def merge(self, number: int, project: str, ranked: list[dict[str, Any]]) -> int | None:
        return merge_project(self.settings.repo, self.store, self.recheck, number, project, ranked)

    def after_round(self, number: int, merged: bool) -> None:
        """Builds and publishes the new staging head first, then prepares it as the next base."""
        if merged:
            head = self.staging_head()
            try:
                built_tree(self.settings.repo, head, self.settings.cache)
                self.reconcile()
            except HarnessError as error:
                log.warning("Staging %s did not build: %s", head[:9], error.message[-2000:])
            self.prepare(head)
        for row in self.store.submissions(number):
            shutil.rmtree(self.settings.cache / "work" / str(row["id"]), ignore_errors=True)
            shutil.rmtree(self.settings.cache / "work" / f"{row['id']}-recheck", ignore_errors=True)

    def reconcile(self) -> list[str]:
        try:
            return self.publisher.reconcile()
        except (ReleaseApiError, RuntimeError) as error:
            log.warning("Release reconciliation failed, retrying at the next check: %s", error)
            return []


class Worker:
    def __init__(self, settings: Settings, store: Store, ops: Operations) -> None:
        self.settings = settings
        self.store = store
        self.ops = ops
        self.machine = RoundMachine(store, ops, ops.projects(), ops.round_minutes)
        self.promoter = Promoter(settings, store, ops.prepare, ops.publisher)
        self.jobs: queue.Queue[tuple[str, int]] = queue.Queue()
        self.stopping = threading.Event()
        self.wake = threading.Event()
        self.last_error = ""
        self.thread = threading.Thread(target=self.run, name="devsim-worker", daemon=True)

    def submit(self, kind: str, argument: int = 0) -> None:
        self.jobs.put((kind, argument))
        self.wake.set()

    def start(self) -> None:
        self.store.requeue_running()
        for promotion in self.store.interrupted_promotions():
            self.submit("promote", promotion)
        self.submit("republish")
        self.thread.start()

    def stop(self) -> None:
        """Stops the job in progress too: its server and browsers run in process groups of their
        own, which the signal that stops the sim does not reach."""
        self.stopping.set()
        self.wake.set()
        stop_running()
        self.thread.join(timeout=10)

    def _job(self) -> bool:
        try:
            kind, argument = self.jobs.get_nowait()
        except queue.Empty:
            return False
        if kind == "promote":
            self.promoter.run(argument)
        elif kind == "republish":
            self.ops.reconcile()
        elif kind == "update":
            self.machine.update_pending = True
        elif kind == "close":
            self.machine.close_now()
        return True

    def run(self) -> None:
        reconciled = time.monotonic()
        while not self.stopping.is_set():
            busy = False
            try:
                busy = self._job()
                busy = self.machine.step() or busy
                self.last_error = ""
            except Exception as error:
                self.last_error = f"{type(error).__name__}: {error}"[:2000]
                log.exception("The worker step failed")
                self.wake.wait(30)
            if time.monotonic() - reconciled >= self.settings.reconcile_seconds:
                self.ops.reconcile()
                reconciled = time.monotonic()
            if not busy:
                self.wake.wait(1)
                self.wake.clear()
