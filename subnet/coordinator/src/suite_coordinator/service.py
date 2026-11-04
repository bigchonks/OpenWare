"""The coordinator's dependencies in one place, so every step can be tested with fakes."""

import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol, TypeVar, cast

from sqlalchemy.orm import Session, sessionmaker

from suite_chain.chain import Neuron
from suite_chain.keys import Keys
from suite_coordinator.blobs import BlobStore
from suite_coordinator.repo import main_commit
from suite_coordinator.settings import Settings
from suite_harness.cli import model_from_env
from suite_harness.config import HarnessConfig
from suite_harness.sandbox.base import ensure_clone
from suite_shared.projects import Project, load_projects
from suite_shared.rounds import RoundSettings, load_rounds
from suite_shared.scoring import Scoring, load_scoring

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
    merge_lock: threading.Lock = field(default_factory=threading.Lock)
    loaded: dict[tuple[str, str], object] = field(default_factory=dict)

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

    def harness(
        self, name: str, main: str, screen_only: bool = False, merge_check: bool = False
    ) -> HarnessConfig:
        return HarnessConfig(
            repo=self.settings.repo,
            work=self.settings.work / name,
            cache=self.settings.cache,
            main_ref=main,
            model=model_from_env(self.settings.model_fake),
            bench_inputs=self.settings.bench_inputs,
            run_benchmarks=self.settings.run_benchmarks,
            evidence_script=self.settings.evidence_script,
            screen_only=screen_only,
            merge_check=merge_check,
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
