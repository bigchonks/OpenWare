"""Each simulated miner's recipe through the full harness, without a chain: the fast check for
harness and recipe changes.

Run one with `uv run pytest -m docker e2e/test_recipes.py -k split`, a few minutes each; all of them
take about 20 minutes. Main is the working tree, with any recipes a change builds on committed
first. Set OPENWARE_RECIPES_DIR to keep base builds between runs.
"""

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from e2e.miners import GIT, LIBRARY, build_change, recipe
from e2e.practice import put_in_place
from e2e.scenario import ROOT, working_tree
from openware_harness.config import HarnessConfig
from openware_harness.pipeline import Submission, build_only, evaluate, main_outcomes
from openware_shared.context import EvaluationContext
from openware_shared.spec import load_spec

pytestmark = pytest.mark.docker
FAILS_WITH = {"merge-bad-types": "MINER_TYPECHECK"}
# Recipes that complete a feature. The others meet some of a feature's criteria, which is worth
# nothing. Every recipe runs on the starter, so it also brings the workspace, the base the others
# build on, and completes that.
COMPLETES = {"reverse": "pdf.reverse", "rotate": "pdf.rotate"}
BASE = "workspace"
RECIPES = sorted(p.parent.name for p in LIBRARY.glob("*/recipe.yaml") if p.parent.name != BASE)


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout.strip()


@dataclass
class Workspace:
    root: Path
    repo: Path
    base: str

    def evaluate(self, name: str, *, merge_check: bool = False) -> dict[str, Any]:
        main = self.base
        patch, manifest = build_change(self.repo, main, name)
        context = EvaluationContext(name, f"coldkey-{name}", datetime.now(UTC))
        folder = f"{name}-merge" if merge_check else name
        config = HarnessConfig(
            repo=self.repo,
            work=self.root / "work" / folder,
            cache=self.root / "cache",
            main_ref=main,
            merge_check=merge_check,
        )
        report = evaluate(config, Submission(patch, manifest, context))
        (self.root / f"{folder}.json").write_text(json.dumps(report, indent=1))
        return report


@pytest.fixture(scope="session")
def workspace(tmp_path_factory: pytest.TempPathFactory) -> Workspace:
    root = Path(os.environ.get("OPENWARE_RECIPES_DIR", tmp_path_factory.mktemp("recipes")))
    repo = root / "repo"
    if repo.exists():
        shutil.rmtree(repo)
    for path in working_tree():
        (repo / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, repo / path)
    put_in_place(repo)
    git(repo, "init", "-q", "-b", "main")
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "working tree")
    return Workspace(root, repo, git(repo, "rev-parse", "HEAD"))


@pytest.mark.parametrize("name", RECIPES)
def test_recipe_through_the_full_harness(workspace: Workspace, name: str) -> None:
    report = workspace.evaluate(name)
    gates = [(g["name"], g["status"], g.get("seconds")) for g in report["gates"]]
    if name in FAILS_WITH:
        assert report["status"] == "failed", gates
        assert report["error"]["code"] == FAILS_WITH[name], report["error"]
        return
    assert report["status"] == "scored", (report.get("error"), gates)
    own, brought = set(recipe(name).meets), set(recipe(BASE).meets)
    assert own | brought <= set(report["criteria"]), "the validation tests newly pass"
    complete = {feature["id"] for feature in report["features"]}
    assert "pdf.workspace" in complete, "the workspace comes with it"
    details = report["quality"]["details"]
    if name in COMPLETES:
        assert COMPLETES[name] in complete, report["features"]
        assert report["value"] > 0
    else:
        assert complete == {"pdf.workspace"}, report["features"]
        partial = {feature["id"] for feature in details["incomplete_features"]}
        assert any(criterion.startswith(f"{feature}.") for feature in partial for criterion in own)


def test_a_winner_passes_the_winner_check_in_every_browser(workspace: Workspace) -> None:
    report = workspace.evaluate("rotate", merge_check=True)
    gates = [(g["name"], g["status"], g.get("seconds")) for g in report["gates"]]
    assert report["status"] == "scored", (report.get("error"), gates)
    assert report["winner_check"]["status"] == "passed", report["winner_check"]
    assert (workspace.root / "work/rotate-merge/winner-run.json").is_file()


def test_an_owner_merge_only_has_to_build(workspace: Workspace) -> None:
    """The check of an owner merge runs the build and no other step, so the recipe the type check
    stops passes it. Main's own outcomes, which the merge's record reads, cover the spec."""
    main = workspace.base
    patch, manifest = build_change(workspace.repo, main, "merge-bad-types")
    context = EvaluationContext("owner-merge", "", datetime.now(UTC))
    work, cache = workspace.root / "work", workspace.root / "cache"
    config = HarnessConfig(
        repo=workspace.repo, work=work / "owner-merge", cache=cache, main_ref=main
    )
    candidate = build_only(config, Submission(patch, manifest, context))
    assert candidate.main_commit == main
    assert (config.work / "artifacts/repo/tools/pdf-toolkit/dist/index.html").is_file()

    config = HarnessConfig(
        repo=workspace.repo, work=work / "owner-main", cache=cache, main_ref=main
    )
    outcomes = main_outcomes(config, "pdf-toolkit")
    assert set(load_spec(workspace.repo, "pdf-toolkit").items()) <= set(outcomes)
    assert set(outcomes.values()) <= {"passed", "failed"}
