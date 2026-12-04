"""A submission that is refused while its tree is laid out, before the shared check starts."""

import json
from pathlib import Path

from devsim.tests.sim_fixture import git
from openware_devsim import gitrepo
from openware_devsim.evaluate import Evaluator
from openware_devsim.settings import Settings
from openware_harness.local.base import BaseResults, BaseTree

LINKED = "tools/pdf-toolkit/node_modules/@openware/tool-build"
OWNER_FILE = "packages/tool-build/src/index.ts"


def built_base(root: Path, commit: str) -> BaseTree:
    """A base as pnpm leaves it: the tool's installed package is a link to an owner folder."""
    (root / OWNER_FILE).parent.mkdir(parents=True)
    (root / OWNER_FILE).write_text("owner")
    (root / LINKED).parent.mkdir(parents=True)
    (root / LINKED).symlink_to("../../../../packages/tool-build", target_is_directory=True)
    (root / "node_modules").mkdir()
    return BaseTree(commit, root, BaseResults(commit, {}, {}))


def pushed(settings: Settings, tmp_path: Path, path: str) -> str:
    clone = tmp_path / "miner"
    git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), str(clone))
    (clone / path).parent.mkdir(parents=True)
    (clone / path).write_text("submitted")
    git(clone, "add", "-A", "--force")
    git(clone, "commit", "-qm", "change")
    commit = git(clone, "rev-parse", "HEAD")
    git(settings.repo, "fetch", "-q", str(clone), f"{commit}:refs/test/submission")
    return commit


def test_a_path_behind_an_installed_package_fails_the_submission(
    settings: Settings, tmp_path: Path
) -> None:
    head = gitrepo.head(settings.repo, "staging")
    base = built_base(tmp_path / "base", head)
    commit = pushed(settings, tmp_path, f"{LINKED}/src/index.ts")
    evaluator = Evaluator(settings, lambda _commit, _project: base)

    outcome = evaluator.evaluate({"id": 7, "project": "pdf-toolkit", "commit_sha": commit})

    assert (outcome.status, outcome.code) == ("failed", "MINER_PATCH_UNSAFE")
    assert (base.repo / OWNER_FILE).read_text() == "owner"
    assert outcome.report_path is not None
    report = json.loads(Path(outcome.report_path).read_text())
    assert [(gate["name"], gate["status"]) for gate in report["gates"]] == [
        ("rebase", "passed"),
        ("scope", "failed"),
    ]
    assert not (settings.cache / "work" / "7" / "tree").exists()
    assert LINKED in (Path(outcome.report_path).parent / "diff.patch").read_text()
