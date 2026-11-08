"""Each simulated miner's recipe through the full harness, without a chain: the fast check for
harness and recipe changes.

Run one with `uv run pytest -m docker e2e/test_recipes.py -k split`, a few minutes each; all of them
take about 20 minutes. Main is the working tree, with any recipes a change builds on committed
first. The model is the stub in `e2e/model-script.json`. Set SUITE_RECIPES_DIR to keep base builds
between runs.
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
from e2e.scenario import ROOT, working_tree
from suite_harness.cli import model_from_env
from suite_harness.config import HarnessConfig
from suite_harness.pipeline import Submission, evaluate
from suite_shared.context import EvaluationContext

pytestmark = pytest.mark.docker
MODEL_SCRIPT = LIBRARY.parent / "model-script.json"
FAILS_WITH = {"merge-bad-types": "MINER_TYPECHECK"}
# Recipes that complete a feature. The others meet some of a feature's criteria, which is worth
# nothing, so the browser agent does not check them. Every recipe runs on the starter, so it also
# brings and claims the workspace, the base the others build on.
COMPLETES = {"reverse", "rotate"}
RECIPES = sorted(
    p.parent.name for p in LIBRARY.glob("*/recipe.yaml") if p.parent.name != "workspace"
)


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout.strip()


@dataclass
class Workspace:
    root: Path
    repo: Path
    base: str

    def evaluate(self, name: str) -> dict[str, Any]:
        main = self.base
        patch, manifest = build_change(self.repo, main, name)
        context = EvaluationContext(name, f"coldkey-{name}", datetime.now(UTC))
        config = HarnessConfig(
            repo=self.repo,
            work=self.root / "work" / name,
            cache=self.root / "cache",
            main_ref=main,
            model=model_from_env(MODEL_SCRIPT),
        )
        report = evaluate(config, Submission(patch, manifest, context))
        (self.root / f"{name}.json").write_text(json.dumps(report, indent=1))
        return report


@pytest.fixture(scope="session")
def workspace(tmp_path_factory: pytest.TempPathFactory) -> Workspace:
    root = Path(os.environ.get("SUITE_RECIPES_DIR", tmp_path_factory.mktemp("recipes")))
    repo = root / "repo"
    if repo.exists():
        shutil.rmtree(repo)
    for path in working_tree():
        (repo / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, repo / path)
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
    rows = [c for claim in report["claims"] for c in claim.get("criteria", [])]
    verified = {c["id"] for c in rows if c["verified"]}
    features = {f["id"]: f for claim in report["claims"] for f in claim.get("features", [])}
    own = set(recipe(name).criteria)
    mine = {f for f in features if any(c.startswith(f"{f}.") for c in own)}
    base = {f: v for f, v in features.items() if f not in mine}
    assert base and all(f["complete"] for f in base.values()), "the workspace comes with it"
    if name in COMPLETES:
        assert verified == {c["id"] for c in rows}, gates
        assert all(features[f]["complete"] for f in mine), features
    else:
        assert not verified & own, gates
        assert not any(features[f]["complete"] for f in mine), features
