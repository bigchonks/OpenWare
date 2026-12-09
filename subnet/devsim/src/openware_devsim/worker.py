"""The background worker: one thread runs every heavy job in order, so builds, test runs and the
winner check never compete for the host's CPUs or the serve ports."""

import json
import logging
import queue
import shutil
import threading
import time
from collections import Counter
from collections.abc import Iterable
from dataclasses import replace
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.changes import ChangeLog
from openware_devsim.config import OwnerConfig, config_at
from openware_devsim.direct import DirectMerger
from openware_devsim.evaluate import Evaluator
from openware_devsim.merge import Merger
from openware_devsim.promote import Promoter
from openware_devsim.publish import Publisher
from openware_devsim.rounds import Outcome, RoundMachine
from openware_devsim.settings import Settings
from openware_devsim.snapshot import PENDING, owner_update
from openware_devsim.store import Store, now
from openware_harness.git import run_git
from openware_harness.local.base import (
    PACKAGE_INPUTS,
    WINDOW_INPUTS,
    BaseTree,
    PackageSettings,
    Signer,
    affected,
    build_runtime,
    built_tree,
    drop_base,
    drop_runtimes,
    drop_tree,
    forget_package,
    has_downloads,
    has_runtime,
    load_base,
    package_affected,
    package_native,
    package_outcome,
    package_settings,
    package_window,
    prepare_project,
    reuse_package,
    reuse_project,
    reuse_window_package,
    runtime_folder,
    runtime_outcome,
    unpackaged,
    window_inputs,
    window_key,
)
from openware_harness.local.run import stop_running
from openware_harness.local.winner import InterfaceRun, kept_run, load_run
from openware_releaser.client import ReleaseApi, ReleaseApiError
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.files import write_atomic

log = logging.getLogger("openware_devsim.worker")
CONFIGS_KEPT = 50
PACKAGES_BACK = 50
"""How many staging commits back a tool's downloads are looked for before building them."""
PACKAGE_RETRY_SECONDS = 60
SIGNING_KEY_SECONDS = 300
"""How long the release service's public key is kept before it is read again."""
"""How long packaging that this machine cut short waits before it runs again."""
RUNS_BACK = 50
"""How many staging commits back a project's interface run is looked for before making it."""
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
        self.stopping = threading.Event()
        """Set when the sim is being stopped, which ends the commands of the work in progress."""
        self.evaluator = Evaluator(
            settings, self.prepare, self.earlier_interface, self.stopping.is_set
        )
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
            lambda commit, project: has_downloads(package_outcome(settings.cache, commit, project)),
        )
        self.retire: set[str] = set()
        """Browser tests the next owner update deletes."""
        self.reset: set[str] = set()
        """Tool directories the next owner update puts back to the owner's copy."""
        self.update_problem = ""
        """Why the last owner update was not applied, until one is."""
        self.release_problem = ""
        """Why the last check of the release service failed, until one succeeds."""
        self._update_lock = threading.Lock()
        self._updates_queued = 0
        """Counts the owner updates queued, so one queued while another is applied is seen."""
        self._configs: dict[str, OwnerConfig] = {}
        self._config_lock = threading.Lock()
        self._window_keys: dict[tuple[str, str], str | None] = {}
        """The desktop window of each commit and update settings asked about, read from git once."""
        self._package_retry: dict[tuple[str, str], float] = {}
        """When packaging a project of the staging head that was cut short runs again, by (head,
        project). The project "" is building the head for its downloads, and a desktop window's
        key is building that window."""
        self._downloads_held: tuple[str, str] | None = None
        """The unbuilt staging head and update settings whose downloads all hold from earlier
        commits, so the check is not made every second."""
        self._signing_key: tuple[str, float] | None = None
        """The release service's public key and when it was read."""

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

    def projects(self, commit: str | None = None) -> tuple[str, ...]:
        return self.config(commit).devsim.projects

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

    def earlier_interface(self, commit: str, project: str) -> InterfaceRun | None:
        """The interface run kept for the newest earlier staging commit that has one, when the
        change since leaves the project's results as they were: the winner check's run on
        `commit` would be the same."""
        repo, cache = self.settings.repo, self.settings.cache
        earlier = run_git(repo, "rev-list", "--first-parent", f"--max-count={RUNS_BACK}", commit)
        for older in earlier.split()[1:]:
            if not self.unaffected(older, commit, project):
                return None
            found = load_run(kept_run(cache, older, project))
            if found is not None:
                return found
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

    def update_settings(self) -> PackageSettings:
        """Where downloads look for updates and the public half of the key the release service
        signs them with, which no commit decides. A sim that publishes nowhere gives its downloads
        neither."""
        if self.publisher.api is None:
            return PackageSettings()
        return PackageSettings("", self.update_sites(), self.signing_key())

    def signing_key(self) -> str:
        """The release service's public key, read again every SIGNING_KEY_SECONDS: empty when it
        holds none. While the service cannot be reached the key read last stands."""
        api = self.publisher.api
        if api is None:
            return ""
        read = self._signing_key
        if read is None or time.monotonic() - read[1] > SIGNING_KEY_SECONDS:
            try:
                key = api.signing_key() or ""
            except ReleaseApiError as error:
                log.warning("The release service's signing key could not be read: %s", error)
                key = read[0] if read is not None else ""
            self._signing_key = (key, time.monotonic())
        return self._signing_key[0] if self._signing_key else ""

    def signer(self) -> Signer | None:
        """Has the release service sign downloads, when it holds a key."""
        api = self.publisher.api
        return api.sign if api is not None and self.signing_key() else None

    def package_settings(self, head: str, project: str, tool_dir: str) -> PackageSettings:
        """What packaging compiles in: the update settings and the tool's version on `head`."""
        version = self.publisher.version(head, project, tool_dir)
        return replace(self.update_settings(), version=version)

    def window_key(self, head: str, update: PackageSettings) -> str | None:
        """Names the desktop window that browser projects on `head` are packaged in, or None
        when the commit has none, so its browser projects have no desktop version."""
        asked = (head, update.fingerprint)
        if asked not in self._window_keys:
            if len(self._window_keys) > CONFIGS_KEPT:
                self._window_keys.clear()
            systems = self.config(head).devsim.download_systems
            self._window_keys[asked] = window_key(self.settings.repo, head, systems, update)
        return self._window_keys[asked]

    def _earlier_outcome(
        self,
        head: str,
        project: str,
        tool_dir: str,
        wanted: str,
        inputs: tuple[str, ...] = PACKAGE_INPUTS,
    ) -> str | None:
        """The newest earlier staging commit whose packaging of the project still holds on
        `head`, whether it gave downloads or failed: nothing it is built from changed since, and
        it had the update settings `wanted`."""
        repo, cache = self.settings.repo, self.settings.cache
        earlier = run_git(repo, "rev-list", "--first-parent", f"--max-count={PACKAGES_BACK}", head)
        for older in earlier.split()[1:]:
            if package_affected(tool_dir, gitrepo.changed_paths(repo, older, head), inputs):
                return None
            if package_outcome(cache, older, project) is not None:
                return older if package_settings(cache, older, project) == wanted else None
        return None

    def _earlier_package(
        self,
        head: str,
        project: str,
        tool_dir: str,
        wanted: str,
        inputs: tuple[str, ...] = PACKAGE_INPUTS,
    ) -> str | None:
        """The newest earlier staging commit whose downloads of the project still hold on `head`.
        None when that commit's packaging failed, which left no downloads to take."""
        older = self._earlier_outcome(head, project, tool_dir, wanted, inputs)
        outcome = None if older is None else package_outcome(self.settings.cache, older, project)
        return older if has_downloads(outcome) else None

    def _build_for_downloads(self, head: str, update: PackageSettings) -> bool:
        """Builds the unbuilt staging head when a project's packaging on it would not be the
        same as on an earlier commit: an owner update whose results all stood moved staging to
        it without a build, and the packaging before it was cut short or had other update
        settings. True when the head is built now."""
        asked = (head, update.fingerprint)
        if asked == self._downloads_held or self._retry_waits(head, ""):
            return False
        config = self.config(head)
        missing = []
        for name in config.devsim.projects:
            project = config.known[name]
            if not project.native and self.window_key(head, update) is None:
                continue
            inputs = PACKAGE_INPUTS if project.native else WINDOW_INPUTS
            wanted = update.fingerprint
            if self._earlier_outcome(head, name, project.tool_dir, wanted, inputs) is None:
                missing.append(name)
        if not missing:
            self._downloads_held = asked
            return False
        log.info("Building staging %s for the downloads of %s", head[:9], ", ".join(missing))
        try:
            built_tree(self.settings.repo, head, self.settings.cache, ())
        except HarnessError as error:
            if not self.stopping.is_set():
                log.warning("Staging %s did not build: %s", head[:9], error.message[-2000:])
                self._retry_later(head, "")
            return False
        return not self.stopping.is_set()

    def _retry_waits(self, head: str, project: str) -> bool:
        return self._package_retry.get((head, project), 0.0) > time.monotonic()

    def _retry_later(self, head: str, project: str) -> None:
        kept = {key: at for key, at in self._package_retry.items() if key[0] == head}
        self._package_retry = {**kept, (head, project): time.monotonic() + PACKAGE_RETRY_SECONDS}

    def package(self) -> bool:
        """Packages one project of the staging head for download, once its tree is built: a
        native project's programs, or a browser project's desktop version. It takes the downloads
        of an earlier commit when nothing they are built from changed since, else makes new ones,
        building a staging head that an owner update left unbuilt first. Packaging this machine
        cut short is not kept and runs again after PACKAGE_RETRY_SECONDS. True when a project was
        packaged, so staging has builds to publish."""
        return self._package(build=True)

    def package_ready(self) -> bool:
        """Packages one browser project of the staging head whose desktop version takes no
        compiling: its desktop window is built, or its downloads stand from an earlier commit.
        That takes seconds, so it is done before staging is published, and the project's release
        never goes without its downloads for the time the worker is busy."""
        return self._package(build=False)

    def _package(self, build: bool) -> bool:
        head = self.staging_head()
        # The version takes git to work out, so it is left until a project is packaged: this
        # runs every second, and a packaged head needs only the fingerprint.
        update = self.update_settings()
        unbuilt = self.built_tree(head) is None
        if unbuilt and not (build and self._build_for_downloads(head, update)):
            return False
        cache, config = self.settings.cache, self.config(head)
        wanted = update.fingerprint
        # Native projects first: a browser project may wait for the desktop window to compile.
        names = sorted(config.devsim.projects, key=lambda name: not config.known[name].native)
        for name in names:
            project = config.known[name]
            # A native project compiles, and a browser project needs a commit with the window.
            left = not build if project.native else self.window_key(head, update) is None
            if left or self._retry_waits(head, name):
                continue
            if package_outcome(cache, head, name) is not None:
                if package_settings(cache, head, name) == wanted:
                    continue
                log.info("%s: the update settings changed, so %s is packaged again", name, head[:9])
                forget_package(cache, head, name)
            if project.native:
                self._package_native(head, name, project.tool_dir, wanted)
            elif not self._package_window(head, name, project.tool_dir, update, build):
                continue
            if self.stopping.is_set():
                forget_package(cache, head, name)
                return False
            if package_outcome(cache, head, name) is None:
                self._retry_later(head, name)
                return False
            return True
        return False

    def _package_native(self, head: str, name: str, tool_dir: str, wanted: str) -> None:
        cache = self.settings.cache
        older = self._earlier_package(head, name, tool_dir, wanted)
        if older is not None and reuse_package(cache, name, tool_dir, older, head):
            log.info("%s: the downloads of %s stand for %s", name, older[:9], head[:9])
            return
        systems = self.config(head).devsim.download_systems
        settings = self.package_settings(head, name, tool_dir)
        outcome = package_native(cache, head, name, systems, settings, self.signer())
        self._log_downloads(name, head, outcome)

    def _package_window(
        self, head: str, name: str, tool_dir: str, update: PackageSettings, build: bool
    ) -> bool:
        """Gives a browser project of the staging head its desktop downloads: those of an earlier
        commit made from the same files, else the built tool and shell in the desktop window,
        which is built first when what it is built from changed. False when the desktop window
        is still to build and `build` is False."""
        cache = self.settings.cache
        key = self.window_key(head, update)
        assert key is not None
        runtime = runtime_outcome(cache, key)
        older = self._earlier_package(head, name, tool_dir, update.fingerprint, WINDOW_INPUTS)
        if runtime is None and older is None and not build:
            return False
        settings = self.package_settings(head, name, tool_dir)
        inputs = window_inputs(cache, head, tool_dir, key, settings.version)
        if older is not None and reuse_window_package(cache, name, tool_dir, older, head, inputs):
            log.info("%s: the downloads of %s stand for %s", name, older[:9], head[:9])
            return True
        systems = self.config(head).devsim.download_systems
        if runtime is None:
            if not build or self._retry_waits(head, key):
                return False
            runtime = build_runtime(cache, head, key, systems, update)
            kept = runtime_outcome(cache, key) is not None
            if not self.stopping.is_set():
                log.log(
                    logging.INFO if has_runtime(runtime) else logging.WARNING,
                    "The desktop window on %s: %s%s",
                    head[:9],
                    "; ".join(runtime.splitlines()),
                    "" if kept else f" (cut short, built again in {PACKAGE_RETRY_SECONDS} s)",
                )
            if not kept:
                self._retry_later(head, key)
                return True
        if has_runtime(runtime):
            folder = runtime_folder(cache, key)
            signer = self.signer()
            outcome = package_window(cache, head, name, systems, settings, folder, inputs, signer)
        else:
            outcome = unpackaged(cache, head, name, settings, runtime)
        self._log_downloads(name, head, outcome)
        return True

    def _log_downloads(self, name: str, head: str, outcome: str) -> None:
        if self.stopping.is_set():
            return
        kept = package_outcome(self.settings.cache, head, name) is not None
        log.log(
            logging.INFO if _packaged(outcome) else logging.WARNING,
            "%s: downloads on %s: %s%s",
            name,
            head[:9],
            "; ".join(outcome.splitlines()),
            "" if kept else f" (cut short, packaged again in {PACKAGE_RETRY_SECONDS} s)",
        )

    def package_problems(self) -> list[str]:
        """The staging head's projects that some system could not be packaged for."""
        head = self.staging_head()
        config = self.config(head)
        found = []
        for name in config.devsim.projects:
            outcome = package_outcome(self.settings.cache, head, name)
            if outcome is not None and not _packaged(outcome):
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
        update = self.update_settings()
        for name in config.devsim.projects:
            project = config.known[name]
            if package_outcome(self.settings.cache, head, name) is not None:
                continue
            if not project.native and self.window_key(head, update) is None:
                continue
            inputs = PACKAGE_INPUTS if project.native else WINDOW_INPUTS
            older = self._earlier_package(head, name, project.tool_dir, update.fingerprint, inputs)
            if older is not None:
                needed.add(older)
        return needed

    def prune(self) -> list[str]:
        """Frees the disk of what no later step reads. The built tree of every commit but
        `needed_trees` goes at once: each takes gigabytes, and its results stay for later commits
        to take over. After RETAIN_DAYS the rest kept for a commit goes too, unless a round builds
        on it, and so does a built desktop window the staging head is not packaged in. Returns
        the commits whose tree was removed."""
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
        head = self.staging_head()
        drop_runtimes(cache, filter(None, [self.window_key(head, self.update_settings())]), cutoff)
        return removed

    def queue_update(self, retire: Iterable[str] = (), reset: Iterable[str] = ()) -> None:
        """Notes an owner update to apply, with the browser tests it deletes and the tool
        directories it puts back. The update is kept in the data folder until it is applied or
        refused, so stopping the sim does not lose it."""
        with self._update_lock:
            self.retire.update(retire)
            self.reset.update(reset)
            self._updates_queued += 1
            self._keep_update()

    def _keep_update(self) -> None:
        kept = {"retire": sorted(self.retire), "reset": sorted(self.reset)}
        write_atomic(self.settings.pending_update_file, json.dumps(kept) + "\n")

    def _requeue(self, retire: Iterable[str], reset: Iterable[str]) -> None:
        """Puts back what an owner update that did not come to an end had taken."""
        with self._update_lock:
            self.retire.update(retire)
            self.reset.update(reset)
            self._keep_update()

    def _note_update(self, problem: str) -> None:
        """Keeps why the last owner update was not applied where a restart finds it."""
        self.update_problem = problem
        if problem:
            write_atomic(self.settings.update_problem_file, problem)
        else:
            self.settings.update_problem_file.unlink(missing_ok=True)

    def resume_update(self) -> bool:
        """Takes up what a stopped sim left of its owner updates: why the last one was not
        applied, and one still to apply. True when there is one to apply. Only the server asks:
        the commands and tests that build Operations leave both to it."""
        problem = self.settings.update_problem_file
        if problem.is_file():
            self.update_problem = problem.read_text(encoding="utf-8")
        pending = self.settings.pending_update_file
        if not pending.is_file():
            return False
        try:
            kept = json.loads(pending.read_text(encoding="utf-8"))
            retire = [str(path) for path in kept["retire"]]
            reset = [str(path) for path in kept["reset"]]
        except (ValueError, KeyError, TypeError) as error:
            log.warning("The queued owner update cannot be read and is dropped: %s", error)
            pending.unlink(missing_ok=True)
            return False
        with self._update_lock:
            self.retire.update(retire)
            self.reset.update(reset)
        return True

    def owner_update(self) -> None:
        """Commits the owner's files, then moves staging to that commit only if it builds and
        passes the check's static steps, so a broken update never fails every submission.

        An update that the sim's stop or an error cut short stays queued, with its tests to
        delete and its tool directories to put back: it is applied at the next start, or with
        the next update that is queued."""
        with self._update_lock:
            retire, self.retire = tuple(sorted(self.retire)), set()
            reset, self.reset = tuple(sorted(self.reset)), set()
            queued = self._updates_queued
        try:
            settled = self._owner_update(retire, reset)
        except Exception as error:
            self._requeue(retire, reset)
            self._note_update(
                "Owner update failed and stays queued for the next start or the next update: "
                f"{type(error).__name__}: {error}"[:6000]
            )
            raise
        if not settled:
            self._requeue(retire, reset)
            return
        with self._update_lock:
            # One queued meanwhile has written the file again, and is still to apply.
            if self._updates_queued == queued:
                self.settings.pending_update_file.unlink(missing_ok=True)

    def _owner_update(self, retire: tuple[str, ...], reset: tuple[str, ...]) -> bool:
        """False when the sim's stop ended the update's checks, which is no refusal."""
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
            return True
        try:
            self.prepare(commit, build=False)
        except HarnessError as error:
            if self.stopping.is_set():
                return False
            self._note_update(f"Owner update {commit[:9]} refused: {error.message}"[:6000])
            log.warning(self.update_problem)
            return True
        finally:
            run_git(repo, "update-ref", "-d", PENDING)
        gitrepo.move_ref(repo, "refs/heads/staging", commit, before)
        self._note_update("")
        log.info("Owner update: staging is now %s", commit[:9])
        return True

    def queue_direct(self, miner: str) -> bool:
        """Queues the commits on the miner's direct refs that are not queued or merged yet. True
        when one was queued."""
        refs = gitrepo.direct_refs(self.settings.repo, miner)
        queued = [self.store.add_direct(ref.miner, ref.project, ref.commit) for ref in refs]
        return any(queued)

    def direct_merge(self) -> bool:
        """Merges or refuses the oldest queued direct push, and publishes staging when it merged.
        False when none is queued."""
        row = self.store.next_direct()
        if row is None:
            return False
        merger = DirectMerger(
            self.settings.repo, self.settings.cache, self.store, self.config, self.stopping.is_set
        )
        if merger.run(row) is not None:
            self.reconcile()
        return True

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
        try:
            if merged:
                head = self.staging_head()
                try:
                    built_tree(self.settings.repo, head, self.settings.cache, ())
                    self.reconcile()
                except HarnessError as error:
                    log.warning("Staging %s did not build: %s", head[:9], error.message[-2000:])
        finally:
            # The round is done whatever the build did, and nothing reads its work folders again.
            for row in self.store.submissions(round_id):
                work = self.settings.cache / "work"
                shutil.rmtree(work / str(row["id"]), ignore_errors=True)
                shutil.rmtree(work / f"{row['id']}-recheck", ignore_errors=True)

    def reconcile(self) -> list[str]:
        """Puts the sim's builds back on the release service where it no longer shows them,
        after giving the staging head the desktop downloads that take no compiling. No
        failure leaves here: the next check tries again, and until one succeeds the pages show
        why, since a tool whose output cannot be read or a full disk fails every time."""
        try:
            while self.publisher.api is not None and self.package_ready():
                pass
            actions = self.publisher.reconcile()
        except (ReleaseApiError, RuntimeError) as error:
            log.warning("Release reconciliation failed, retrying at the next check: %s", error)
            self.release_problem = f"Publishing failed and is tried again: {error}"[:2000]
            return []
        except Exception as error:
            log.exception("Release reconciliation failed, retrying at the next check")
            self.release_problem = (
                f"Publishing failed and is tried again: {type(error).__name__}: {error}"[:2000]
            )
            return []
        self.release_problem = ""
        return actions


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
        self.ended: dict[str, str] = {}
        """When the last job of each kind ended, whatever it came to."""
        self._unfinished: Counter[str] = Counter()
        """The jobs of each kind that were submitted and have not ended."""
        self._jobs_lock = threading.Lock()
        self.thread = threading.Thread(target=self.run, name="devsim-worker", daemon=True)
        self.clock = threading.Thread(target=self.run_clock, name="devsim-clock", daemon=True)

    def submit(self, kind: str, argument: int = 0) -> None:
        with self._jobs_lock:
            self._unfinished[kind] += 1
        self.jobs.put((kind, argument))
        self.wake.set()

    def pending(self, kind: str) -> bool:
        """Whether a submitted job of this kind is still to run or running."""
        with self._jobs_lock:
            return self._unfinished[kind] > 0

    def _ended(self, kind: str) -> None:
        with self._jobs_lock:
            self._unfinished[kind] -= 1
            self.ended[kind] = now()

    def close_now(self, project: str | None = None) -> list[str]:
        closed = self.machine.close_now(project)
        self.ticks.set()
        return closed

    def start(self) -> None:
        self.store.requeue_running()
        for promotion in self.store.interrupted_promotions():
            self.submit("promote", promotion)
        if self.ops.resume_update():
            self.submit("update")
        # The worker's own check of the releases: nobody asked for it, so it is not counted.
        self.jobs.put(("reconcile", 0))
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

    def _job(self) -> str | None:
        """Runs the next submitted job and returns its kind. An owner update is only handed to
        the round machine, which applies it as its next piece of heavy work."""
        try:
            kind, argument = self.jobs.get_nowait()
        except queue.Empty:
            return None
        if kind == "update":
            self.machine.update_pending = True
            return kind
        if kind == "reconcile":
            self.ops.reconcile()
            return kind
        try:
            if kind == "promote":
                self.promoter.run(argument)
            elif kind == "republish":
                self.ops.reconcile()
            elif kind == "close":
                self.close_now()
        finally:
            self._ended(kind)
        return kind

    def _step(self) -> bool:
        """One submitted job, then one direct merge or one piece of the round machine's heavy
        work. False when there was none."""
        kind = self._job()
        try:
            # A direct merge goes first, so its output is on staging soonest. An owner update
            # that was just handed over is applied before it.
            if kind != "update" and not self.machine.update_pending and self.ops.direct_merge():
                return True
            return self.machine.work() or kind is not None
        finally:
            if kind == "update":
                self._ended(kind)

    def run(self) -> None:
        reconciled = time.monotonic()
        pruned = float("-inf")
        while not self.stopping.is_set():
            busy = False
            try:
                if time.monotonic() - reconciled >= self.settings.reconcile_seconds:
                    # Timed from its start: a check that fails is made again after the same wait,
                    # not on every pass.
                    reconciled = time.monotonic()
                    self.ops.reconcile()
                busy = self._step()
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
            if busy:
                self.ticks.set()
            else:
                self.wake.wait(1)
                self.wake.clear()
