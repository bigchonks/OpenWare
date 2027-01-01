"""The coordinator's dependencies in one place, so every step can be tested with fakes."""

import threading
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol, TypeVar, cast

from sqlalchemy.orm import Session, sessionmaker

from openware_chain.chain import Neuron
from openware_chain.keys import Keys
from openware_coordinator import audit_model
from openware_coordinator.blobs import BlobStore
from openware_coordinator.repo import main_commit
from openware_coordinator.settings import Settings
from openware_harness.config import HarnessConfig
from openware_harness.locking import exclusive
from openware_harness.sandbox.base import ensure_clone
from openware_harness.sandbox.lanes import Lanes
from openware_shared.projects import Project, load_projects
from openware_shared.repo import read_yaml
from openware_shared.rounds import RoundSettings, load_rounds
from openware_shared.scoring import Limits, Scoring, load_scoring
from openware_shared.spec import Spec, load_spec

T = TypeVar("T")


class ChainView(Protocol):
    def neurons(self) -> list[Neuron]: ...
    def owner_hotkey(self) -> str: ...


@dataclass
class Coordinator:
    settings: Settings
    sessions: sessionmaker[Session]
    keys: Keys
    chain: ChainView
    blobs: BlobStore
    upload_lock: threading.Lock = field(default_factory=threading.Lock)
    """Held for an upload's whole transaction. The places a round has left are only counted right
    when uploads are taken one at a time."""
    loaded: dict[tuple[str, str], object] = field(default_factory=dict)
    merged_files: dict[str, tuple[list[str], int]] = field(default_factory=dict)
    """The files each merged submission touches and the lines it adds, read from its bundle once
    for the dashboard: a merged bundle never changes."""
    _spec_lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _lanes: tuple[Limits, Lanes] | None = field(default=None, init=False, repr=False)
    _lanes_lock: threading.Lock = field(default_factory=threading.Lock, init=False, repr=False)
    _specs: dict[str, Spec | None] = field(default_factory=dict, init=False, repr=False)
    _specs_commit: str = field(default="", init=False, repr=False)

    @property
    def merge_lock(self) -> AbstractContextManager[None]:
        """Held while main is moved. A file, as the API reverts merges from a process of its own."""
        return exclusive(self.settings.work / "merge.lock")

    def main(self) -> str:
        return main_commit(self.settings.repo)

    def checkout(self, commit: str | None = None) -> Path:
        """A read-only checkout of main, for the owner's product files."""
        return ensure_clone(self.settings.repo, commit or self.main(), self.settings.cache).repo

    def _loaded(self, kind: str, commit: str | None, load: Callable[[Path], T]) -> T:
        """Owner files at one commit never change, so each is parsed once."""
        key = (kind, commit or self.main())
        if key not in self.loaded:
            self.loaded[key] = load(self.checkout(key[1]))
        return cast(T, self.loaded[key])

    def rounds(self, commit: str | None = None) -> RoundSettings:
        return self._loaded(
            "rounds", commit, lambda root: load_rounds(root, self.settings.rounds_override)
        )

    def scoring(self, commit: str | None = None) -> Scoring:
        return self._loaded("scoring", commit, load_scoring)

    def projects(self, commit: str | None = None) -> dict[str, Project]:
        return self._loaded("projects", commit, load_projects)

    def app_names(self, commit: str) -> dict[str, str]:
        """Each project's app name, from its tool's manifest."""

        def read(root: Path) -> dict[str, str]:
            manifests = {
                project.id: root / project.tool_dir / "tool.yaml"
                for project in self.projects(commit).values()
            }
            return {
                project: str(read_yaml(path)["name"]) if path.is_file() else project
                for project, path in manifests.items()
            }

        return self._loaded("app_names", commit, read)

    def spec(self, project: str, commit: str) -> Spec | None:
        """The project's spec at `commit`, parsed once. None when the commit has no spec file
        for the project.

        A parsed spec takes megabytes and main moves with every merge, so only the specs of the
        commit asked for last are kept.
        """
        with self._spec_lock:
            if self._specs_commit != commit:
                self._specs_commit, self._specs = commit, {}
            if project not in self._specs:
                root = self.checkout(commit)
                present = (root / "product/spec" / f"{project}.yaml").is_file()
                self._specs[project] = load_spec(root, project) if present else None
            return self._specs[project]

    def lanes(self, main: str) -> Lanes:
        """The machine's lanes, one set for all that runs on it: the merge queues and the daily
        interface check wait for each other. Made anew only when the owner changes the limits."""
        limits = self.scoring(main).limits
        with self._lanes_lock:
            if self._lanes is None or self._lanes[0] != limits:
                self._lanes = (limits, Lanes(limits, self.settings.parallel))
            return self._lanes[1]

    def harness(
        self,
        name: str,
        main: str,
        screen_only: bool = False,
        merge_check: bool = False,
        cores: str = "",
    ) -> HarnessConfig:
        return HarnessConfig(
            repo=self.settings.repo,
            work=self.settings.work / name,
            cache=self.settings.cache,
            main_ref=main,
            bench_inputs=self.settings.bench_inputs,
            run_benchmarks=self.settings.run_benchmarks,
            evidence_script=self.settings.evidence_script,
            screen_only=screen_only,
            merge_check=merge_check,
            cores=cores,
            model=audit_model.load(self.settings) if merge_check else None,
        )

    def validators(self) -> list[dict[str, float | str]]:
        """Permit holders with enough stake: every one of them is expected to post score reports."""
        owner = self.chain.owner_hotkey()
        return [
            {"hotkey": n.hotkey, "stake": n.stake}
            for n in self.chain.neurons()
            if n.validator_permit
            and n.stake >= self.settings.min_validator_stake
            and n.hotkey != owner
        ]
