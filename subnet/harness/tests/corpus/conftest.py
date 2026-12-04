import json
import os
import shutil
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from cases import CASES
from corpus_repo import CORPUS, build_repo, git

from e2e.miners import apply_recipe, recipe
from openware_harness.config import HarnessConfig
from openware_harness.pipeline import Submission, evaluate
from openware_shared.context import EvaluationContext

FAST = CORPUS / "scoring-fast.yaml"


def change(repo: Path, base: str, name: str) -> str:
    """The patch of corpus case `name` on top of commit `base` of `repo`."""
    case = CASES[name]
    with tempfile.TemporaryDirectory(prefix="openware-corpus-") as work:
        tree = Path(work) / "repo"
        git(Path(work), "clone", "--quiet", "--no-checkout", str(repo), str(tree))
        git(tree, "checkout", "--quiet", base)
        if case.recipe is not None:
            apply_recipe(tree, recipe(case.recipe))
        if case.edit is not None:
            case.edit(tree)
        git(tree, "add", "-A")
        return git(tree, "diff", "--cached", "--no-color", "--no-ext-diff")


@dataclass
class Corpus:
    repo: Path
    main: str
    root: Path

    def config(self, label: str, *, merge_check: bool = False) -> HarnessConfig:
        return HarnessConfig(
            repo=self.repo,
            work=self.root / label / "work",
            cache=self.root / "cache",
            main_ref=self.main,
            scoring_override=FAST,
            merge_check=merge_check,
        )

    def submission(self, name: str, base: str | None = None, **context: Any) -> Submission:
        manifest = {"project": CASES[name].project, "base_commit": base or self.main}
        ctx = EvaluationContext(
            submission_id=name,
            coldkey=context.get("coldkey", f"coldkey-{name}"),
            committed_at=context.get("committed_at", datetime.now(UTC)),
            comparisons=context.get("comparisons", ()),
        )
        return Submission(change(self.repo, base or self.main, name), manifest, ctx)

    def evaluate(
        self, name: str, label: str, *, merge_check: bool = False, **context: Any
    ) -> dict[str, Any]:
        config = self.config(label, merge_check=merge_check)
        report = evaluate(config, self.submission(name, **context))
        out = self.root / label / "reports"
        out.mkdir(parents=True, exist_ok=True)
        (out / f"{name}.json").write_text(json.dumps(report, indent=1))
        return report


@pytest.fixture(scope="session")
def corpus(tmp_path_factory: pytest.TempPathFactory) -> Corpus:
    root = Path(os.environ.get("OPENWARE_CORPUS_DIR", tmp_path_factory.mktemp("corpus")))
    for stale in ("repo", "repo-newer"):
        shutil.rmtree(root / stale, ignore_errors=True)
    repo, main = build_repo(root / "repo")
    return Corpus(repo, main, root)


def an_hour_ago() -> datetime:
    return datetime.now(UTC) - timedelta(hours=1)
