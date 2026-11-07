from pathlib import Path

import pytest

from devsim.tests.sim_fixture import git, owner_tree
from suite_devsim import gitrepo
from suite_devsim.auth import write_owner_token
from suite_devsim.settings import Settings


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    work = owner_tree(tmp_path / "work")
    git(work, "init", "-q", "-b", "staging")
    git(work, "add", "-A")
    git(work, "commit", "-q", "-m", "owner files")
    sim = Settings(data=tmp_path / "data", source=work, release_api=None, serve_ports=(4177, 4178))
    gitrepo.create(sim.repo, work, 512 * 16)
    write_owner_token(sim.owner_token_file)
    return sim
