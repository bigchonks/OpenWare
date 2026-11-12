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
from suite_devsim.merge import Merger
from suite_devsim.promote import Promoter
from suite_devsim.publish import Publisher
from suite_devsim.rounds import Outcome, RoundMachine
from suite_devsim.settings import Settings
from suite_devsim.snapshot import PENDING, owner_update
from suite_devsim.store import Store
from suite_harness.git import run_git
from suite_harness.local.base import (
    BaseTree,
    ProjectRun,
    affected,
    built_tree,
    load_base,
    load_seed,
    prepare_project,
    reuse_project,
    seed_file,
)
from suite_harness.local.run import stop_running
from suite_releaser.client import ReleaseApi, ReleaseApiError
from suite_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("suite_devsim.worker")
CONFIGS_KEPT = 50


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
        self._configs: dict[str, OwnerConfig] = {}
        self._config_lock = threading.Lock()

    def config(self, commit: str | None = None) -> OwnerConfig:
        """The owner's settings at a commit, read once: the round clock asks every second."""
        commit = commit or self.staging_head()
        with self._config_lock:
            found = self._configs.get(commit)
        if found is None:
            found = config_at(self.settings.repo, commit, self.settings.cache)
            with self._config_lock:
                self._configs[commit] = found
                while len(self._configs) > CONFIGS_KEPT:
                    del self._configs[next(iter(self._configs))]
        return found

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

    def _has(self, commit: str, project: str) -> bool:
        found = load_base(self.settings.cache, commit)
        return found is not None and project in found.results.projects

    def unaffected(self, old: str, new: str, project: str) -> bool:
        """Whether the change from `old` to `new` leaves the project's base results as they were."""
        if old == new:
            return True
        paths = gitrepo.changed_paths(self.settings.repo, old, new)
        return not affected(self.config(new).known, project, paths)

    def _earlier(self, commit: str, project: str) -> list[str]:
        """The staging commits before `commit`, newest first, back to the project's last base."""
        return gitrepo.history(self.settings.repo, commit, self.store.last_base(project))[1:]

    def base_ready(self, commit: str, project: str) -> bool:
        """Whether the project's results on `commit` are there. The newest earlier base with its
        results is copied over when the change since touches none of the project's files and
        nothing shared."""
        if self._has(commit, project):
            return True
        for older in self._earlier(commit, project):
            if not self._has(older, project):
                continue
            if not self.unaffected(older, commit, project):
                return False
            tool = self.config(commit).known[project].tool_dir.removeprefix("tools/")
            if not reuse_project(self.settings.cache, project, tool, older, commit):
                return False
            log.info("%s: the results on %s stand for %s", project, older[:9], commit[:9])
            return True
        return False

    def _previous(self, commit: str, project: str) -> ProjectRun | None:
        """The project's results on its last base, which say what was met before `commit`."""
        last = self.store.last_base(project)
        found = load_base(self.settings.cache, last) if last and last != commit else None
        return found.results.projects.get(project) if found else None

    def _seed(self, commit: str, project: str) -> Path | None:
        """The first run of the check that merged the project's code as it is on `commit`."""
        for older in [commit, *self._earlier(commit, project)]:
            path = seed_file(self.settings.cache, older, project)
            if path.is_file():
                return path if self.unaffected(older, commit, project) else None
            if self._has(older, project):
                return None
        return None

    def prepare(self, commit: str, project: str | None = None, build: bool = True) -> BaseTree:
        """The built base of a staging commit with the project's results, or every sim
        project's. A base that fails a project's checks is not tried again for it. With `build`
        False, a base whose results all stand from an earlier one is not built: nothing any check
        reads has changed, so the build would be the same."""
        cache = self.settings.cache
        names = (project,) if project else self.config(commit).devsim.projects
        fresh = False
        for name in names:
            failed = cache / "bases" / commit / f"failed-{name}.txt"
            if failed.is_file():
                raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, failed.read_text())
            if self.base_ready(commit, name):
                continue
            seed, fresh = self._seed(commit, name), True
            try:
                prepare_project(
                    self.settings.repo, commit, cache, self.settings.serve_ports, name,
                    self.settings.jobs, self._previous(commit, name),
                    load_seed(seed) if seed else None,
                )  # fmt: skip
            except HarnessError as error:
                if error.code == ErrorCode.VALIDATOR_BASE_BROKEN:
                    failed.parent.mkdir(parents=True, exist_ok=True)
                    failed.write_text(error.message[-8000:])
                raise
        found = load_base(cache, commit)
        assert found is not None
        if not build and not fresh:
            return found
        return BaseTree(commit, built_tree(self.settings.repo, commit, cache, names), found.results)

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
            self.prepare(commit, build=False)
        except HarnessError as error:
            self.update_problem = f"Owner update {commit[:9]} refused: {error.message}"[:6000]
            log.warning(self.update_problem)
            return
        finally:
            run_git(repo, "update-ref", "-d", PENDING)
        gitrepo.move_ref(repo, "refs/heads/staging", commit, before)
        self.update_problem = ""
        log.info("Owner update: staging is now %s", commit[:9])

    def freeze(self, number: int, project: str | None) -> list[gitrepo.MinerRef]:
        return gitrepo.freeze(self.settings.repo, number, project)

    def evaluate(self, submission: dict[str, Any]) -> Outcome:
        return self.evaluator.evaluate(submission)

    def recheck(self, submission: dict[str, Any], head: str) -> Outcome:
        return self.evaluator.evaluate(submission, onto=head, label="recheck")

    def merge(self, number: int, project: str, ranked: list[dict[str, Any]]) -> int | None:
        merger = Merger(self.settings.repo, self.settings.cache, self.recheck, self.unaffected)
        return merger.merge(self.store, number, project, ranked)

    def after_round(self, number: int, merged: bool) -> None:
        """Builds and publishes a new staging head. The round machine prepares the next base."""
        if merged:
            head = self.staging_head()
            try:
                built_tree(self.settings.repo, head, self.settings.cache, ())
                self.reconcile()
            except HarnessError as error:
                log.warning("Staging %s did not build: %s", head[:9], error.message[-2000:])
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
        self.machine = RoundMachine(store, ops, ops.round_minutes)
        self.promoter = Promoter(settings, store, ops.prepare, ops.publisher)
        self.jobs: queue.Queue[tuple[str, int]] = queue.Queue()
        self.stopping = threading.Event()
        self.wake = threading.Event()
        self.ticks = threading.Event()
        self.last_error = ""
        self.clock_error = ""
        self.thread = threading.Thread(target=self.run, name="devsim-worker", daemon=True)
        self.clock = threading.Thread(target=self.run_clock, name="devsim-clock", daemon=True)

    def submit(self, kind: str, argument: int = 0) -> None:
        self.jobs.put((kind, argument))
        self.wake.set()

    def close_now(self, project: str | None = None) -> list[str]:
        closed = self.machine.close_now(project)
        self.ticks.set()
        return closed

    def start(self) -> None:
        self.store.requeue_running()
        for promotion in self.store.interrupted_promotions():
            self.submit("promote", promotion)
        self.submit("republish")
        self.thread.start()
        self.clock.start()

    def stop(self) -> None:
        """Stops the job in progress too: its server and browsers run in process groups of their
        own, which the signal that stops the sim does not reach."""
        self.stopping.set()
        self.wake.set()
        self.ticks.set()
        stop_running()
        self.thread.join(timeout=10)
        self.clock.join(timeout=10)

    def run_clock(self) -> None:
        """Opens and closes rounds on time, apart from the heavy work."""
        while not self.stopping.is_set():
            busy = False
            try:
                busy = self.machine.tick()
                self.clock_error = ""
            except Exception as error:
                self.clock_error = f"{type(error).__name__}: {error}"[:2000]
                log.exception("The round clock failed")
                self.stopping.wait(30)
            if busy:
                self.wake.set()
            else:
                self.ticks.wait(1)
                self.ticks.clear()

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
            self.close_now()
        return True

    def run(self) -> None:
        reconciled = time.monotonic()
        while not self.stopping.is_set():
            busy = False
            try:
                busy = self._job()
                busy = self.machine.work() or busy
                self.last_error = ""
            except Exception as error:
                self.last_error = f"{type(error).__name__}: {error}"[:2000]
                log.exception("The worker step failed")
                self.wake.wait(30)
            if time.monotonic() - reconciled >= self.settings.reconcile_seconds:
                self.ops.reconcile()
                reconciled = time.monotonic()
            if busy:
                self.ticks.set()
            else:
                self.wake.wait(1)
                self.wake.clear()
