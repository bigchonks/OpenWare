"""The background worker: one thread runs every heavy job in order, so builds, test runs and the
winner check never compete for the host's CPUs or the serve ports."""

import json
import logging
import queue
import shutil
import threading
import time
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.changes import ChangeLog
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
    PackageSettings,
    affected,
    built_tree,
    drop_base,
    drop_tree,
    forget_package,
    load_base,
    package_affected,
    package_native,
    package_outcome,
    package_settings,
    prepare_project,
    reuse_package,
    reuse_project,
)
from suite_harness.local.run import stop_running
from suite_releaser.client import ReleaseApi, ReleaseApiError
from suite_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("suite_devsim.worker")
CONFIGS_KEPT = 50
PACKAGES_BACK = 50
"""How many staging commits back a native tool's downloads are looked for before building them."""
PRUNE_SECONDS = 60
RETAIN_DAYS = 30
"""How long a commit's results and settings stay in the cache after its built tree is gone."""


def _entries(folder: Path) -> list[Path]:
    return sorted(path for path in folder.iterdir() if path.is_dir()) if folder.is_dir() else []


def _packaged(outcome: str) -> bool:
    """Whether packaging gave a download for every system."""
    return all(": packaged " in line for line in outcome.splitlines())


class Operations:
    """The round machine's heavy work, against the real repository, cache and release service."""

    def __init__(self, settings: Settings, store: Store) -> None:
        self.settings = settings
        self.store = store
        self.evaluator = Evaluator(settings, self.prepare)
        api = None
        if settings.release_api and settings.release_token_file.is_file():
            api = ReleaseApi(settings.release_api, settings.release_token_file.read_text().strip())
        # Both read the staging head's settings: an old commit's files may no longer parse.
        changes = ChangeLog(settings.repo, store, lambda project: self.config().specs[project])
        self.publisher = Publisher(
            settings.repo,
            store,
            self.projects,
            self.built_tree,
            api,
            changes,
            lambda project: self.config().known[project].native,
        )
        self.retire: set[str] = set()
        """Browser tests the next owner update deletes."""
        self.reset: set[str] = set()
        """Tool directories the next owner update puts back to the owner's copy."""
        self.update_problem = ""
        """Why the last owner update was refused, until one is accepted."""
        self.stopping = threading.Event()
        """Set when the sim is being stopped, which ends the commands of the work in progress."""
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
            fresh = True
            try:
                prepare_project(self.settings.repo, commit, cache, name, self.settings.jobs)
            except HarnessError as error:
                if error.code == ErrorCode.VALIDATOR_BASE_BROKEN and not self.stopping.is_set():
                    failed.parent.mkdir(parents=True, exist_ok=True)
                    failed.write_text(error.message[-8000:])
                raise
        found = load_base(cache, commit)
        assert found is not None
        if not build and not fresh:
            return found
        return BaseTree(commit, built_tree(self.settings.repo, commit, cache, names), found.results)

    def update_sites(self) -> tuple[tuple[str, str], ...]:
        """Where desktop apps look for updates: the platform's production shell as the stable
        channel and its staging shell as the preview channel, from its environments file."""
        listed = self.settings.environments_file
        if not listed.is_file():
            return ()
        origins = {e["name"]: e["shell_origin"] for e in json.loads(listed.read_text())}
        channels = (("stable", "production"), ("preview", "staging"))
        return tuple((channel, origins[name]) for channel, name in channels if name in origins)

    def package_settings(self, head: str, project: str, tool_dir: str) -> PackageSettings:
        """What packaging compiles in. A sim that publishes nowhere gives its downloads a version
        only: no site to update from and no signature."""
        version = self.publisher.version(head, project, tool_dir)
        if self.publisher.api is None:
            return PackageSettings(version)
        key = self.settings.update_key_file
        return PackageSettings(version, self.update_sites(), key if key.is_file() else None)

    def _earlier_package(self, head: str, project: str, tool_dir: str, wanted: str) -> str | None:
        """The newest earlier staging commit whose downloads of the project still hold on `head`:
        nothing they are built from changed since, and they have the update settings `wanted`."""
        repo, cache = self.settings.repo, self.settings.cache
        earlier = run_git(repo, "rev-list", "--first-parent", f"--max-count={PACKAGES_BACK}", head)
        for older in earlier.split()[1:]:
            if package_affected(tool_dir, gitrepo.changed_paths(repo, older, head)):
                return None
            if package_outcome(cache, older, project) is not None:
                return older if package_settings(cache, older, project) == wanted else None
        return None

    def package(self) -> bool:
        """Packages one native project of the staging head for download, once its tree is built:
        the downloads of an earlier commit when nothing they are built from changed since, else a
        new build. True when a project was packaged, so staging has builds to publish."""
        head = self.staging_head()
        if self.built_tree(head) is None:
            return False
        cache, config = self.settings.cache, self.config(head)
        for name in config.devsim.projects:
            if not config.known[name].native:
                continue
            tool_dir = config.known[name].tool_dir
            settings = self.package_settings(head, name, tool_dir)
            if package_outcome(cache, head, name) is not None:
                if package_settings(cache, head, name) == settings.fingerprint:
                    continue
                log.info("%s: the update settings changed, so %s is packaged again", name, head[:9])
                forget_package(cache, head, name)
            older = self._earlier_package(head, name, tool_dir, settings.fingerprint)
            if older is not None and reuse_package(cache, name, tool_dir, older, head):
                log.info("%s: the downloads of %s stand for %s", name, older[:9], head[:9])
            else:
                systems = config.devsim.download_systems
                outcome = package_native(cache, head, name, systems, settings)
                if self.stopping.is_set():
                    forget_package(cache, head, name)
                    return False
                log.log(
                    logging.INFO if _packaged(outcome) else logging.WARNING,
                    "%s: downloads on %s: %s",
                    name,
                    head[:9],
                    "; ".join(outcome.splitlines()),
                )
            return True
        return False

    def package_problems(self) -> list[str]:
        """The staging head's native projects that some system could not be packaged for."""
        head = self.staging_head()
        config = self.config(head)
        found = []
        for name in config.devsim.projects:
            outcome = package_outcome(self.settings.cache, head, name)
            if config.known[name].native and outcome is not None and not _packaged(outcome):
                systems = "; ".join(outcome.splitlines())
                found.append(f"Downloads of {name} on {head[:9]} are incomplete: {systems}")
        return found

    def needed_trees(self) -> set[str]:
        """The commits whose built tree a later step reads: staging, which every check and
        download builds on, production, which is published again after a platform restart, and
        the commit the staging head's downloads are still to be copied from."""
        head = self.staging_head()
        needed = {head, gitrepo.head(self.settings.repo, "production")}
        config = self.config(head)
        for name in config.devsim.projects:
            project = config.known[name]
            if not project.native or package_outcome(self.settings.cache, head, name) is not None:
                continue
            wanted = self.package_settings(head, name, project.tool_dir).fingerprint
            older = self._earlier_package(head, name, project.tool_dir, wanted)
            if older is not None:
                needed.add(older)
        return needed

    def prune(self) -> list[str]:
        """Frees the disk of what no later step reads. The built tree of every commit but
        `needed_trees` goes at once: each takes gigabytes, and its results stay for later commits
        to take over. After RETAIN_DAYS the rest kept for a commit goes too, unless a round builds
        on it. Returns the commits whose tree was removed."""
        cache, needed = self.settings.cache, self.needed_trees()
        removed: list[str] = []
        for entry in _entries(cache / "bases"):
            if self.stopping.is_set():
                return removed
            if entry.name not in needed and drop_tree(cache, entry.name):
                removed.append(entry.name)
                log.info("Removed the built tree of %s", entry.name[:9])
        rounds = {row["base_commit"] for row in self.store.unfinished_rounds()}
        kept = needed | rounds | {self.store.last_base(name) for name in self.projects()}
        cutoff = time.time() - RETAIN_DAYS * 86400
        for folder in ("bases", "config"):
            for entry in _entries(cache / folder):
                if entry.name in kept or entry.stat().st_mtime >= cutoff:
                    continue
                if folder == "bases":
                    drop_base(cache, entry.name)
                else:
                    shutil.rmtree(entry, ignore_errors=True)
        return removed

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

    def freeze(self, round_id: int, project: str | None) -> list[gitrepo.MinerRef]:
        return gitrepo.freeze(self.settings.repo, round_id, project)

    def evaluate(self, submission: dict[str, Any]) -> Outcome:
        return self.evaluator.evaluate(submission)

    def recheck(self, submission: dict[str, Any], head: str) -> Outcome:
        return self.evaluator.evaluate(submission, onto=head, label="recheck")

    def merge(self, round_id: int, project: str, ranked: list[dict[str, Any]]) -> int | None:
        merger = Merger(
            self.settings.repo, self.settings.cache, self.recheck, self.unaffected,
            self.evaluator.winner, self.stopping.is_set,
        )  # fmt: skip
        return merger.merge(self.store, round_id, project, ranked)

    def after_round(self, round_id: int, merged: bool) -> None:
        """Builds and publishes a new staging head. The round machine prepares the next base."""
        if merged:
            head = self.staging_head()
            try:
                built_tree(self.settings.repo, head, self.settings.cache, ())
                self.reconcile()
            except HarnessError as error:
                log.warning("Staging %s did not build: %s", head[:9], error.message[-2000:])
        for row in self.store.submissions(round_id):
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
        self.stopping = ops.stopping
        self.machine = RoundMachine(store, ops, ops.round_minutes, stopping=self.stopping.is_set)
        self.promoter = Promoter(settings, store, ops.prepare, ops.publisher)
        self.jobs: queue.Queue[tuple[str, int]] = queue.Queue()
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
        pruned = float("-inf")
        while not self.stopping.is_set():
            busy = False
            try:
                busy = self._job()
                busy = self.machine.work() or busy
                # Downloads are built when no round needs the worker.
                if not busy and self.ops.package():
                    self.ops.reconcile()
                    busy = True
                # Old trees go once the staging head has its downloads, which may come from one.
                if not busy and time.monotonic() - pruned >= PRUNE_SECONDS:
                    pruned = time.monotonic()
                    self.ops.prune()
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
