"""The owner's settings at a staging commit: sim projects, scoring, specs and round length."""

from dataclasses import dataclass
from pathlib import Path

from openware_devsim.gitrepo import config_tree
from openware_shared.devsim import DevsimSettings, load_devsim
from openware_shared.projects import Project, load_projects
from openware_shared.scoring import Scoring, load_scoring
from openware_shared.spec import Spec, load_spec


@dataclass(frozen=True, slots=True)
class OwnerConfig:
    devsim: DevsimSettings
    projects: dict[str, Project]
    scoring: Scoring
    specs: dict[str, Spec]
    known: dict[str, Project]
    """Every project in projects.yaml, the sim's and the rest."""

    @property
    def tool_dirs(self) -> tuple[str, ...]:
        return tuple(self.projects[name].tool_dir for name in self.devsim.projects)

    def project(self, name: str) -> Project:
        return self.projects[name]


def owner_config(root: Path) -> OwnerConfig:
    devsim = load_devsim(root)
    projects = load_projects(root)
    return OwnerConfig(
        devsim=devsim,
        projects={name: projects[name] for name in devsim.projects},
        scoring=load_scoring(root),
        specs={name: load_spec(root, name) for name in devsim.projects},
        known=projects,
    )


def config_at(repo: Path, commit: str, cache: Path) -> OwnerConfig:
    return owner_config(config_tree(repo, commit, cache / "config" / commit))
