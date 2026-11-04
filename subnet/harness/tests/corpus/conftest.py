import json
import os
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
import yaml
from bench_inputs import merge_inputs
from corpus_repo import CORPUS, build_repo

from suite_harness.cli import model_from_env
from suite_harness.config import HarnessConfig
from suite_harness.pipeline import Submission, evaluate
from suite_shared.context import EvaluationContext

SUBMISSIONS = CORPUS / "submissions"
FAST = CORPUS / "scoring-fast.yaml"
SCRIPT = CORPUS / "model-script.json"
MET = frozenset({"pdf.merge.open-many", "pdf.merge.output"})


@dataclass
class Corpus:
    repo: Path
    main: str
    inputs: Path
    root: Path

    def config(self, label: str, live_model: bool = False) -> HarnessConfig:
        model = model_from_env(None) if live_model else model_from_env(SCRIPT)
        return HarnessConfig(
            repo=self.repo,
            work=self.root / label / "work",
            cache=self.root / label / "cache",
            model=model,
            bench_inputs=self.inputs,
            scoring_override=FAST,
        )

    def submission(self, name: str, base: str | None = None, **context: Any) -> Submission:
        manifest = yaml.safe_load((SUBMISSIONS / name / "manifest.yaml").read_text())
        manifest["base_commit"] = base or self.main
        ctx = EvaluationContext(
            submission_id=name,
            coldkey=context.get("coldkey", f"coldkey-{name}"),
            committed_at=context.get("committed_at", datetime.now(UTC)),
            met_criteria=MET,
            comparisons=context.get("comparisons", ()),
        )
        return Submission((SUBMISSIONS / name / "change.patch").read_text(), manifest, ctx)

    def evaluate(self, name: str, label: str, **context: Any) -> dict[str, Any]:
        report = evaluate(self.config(label), self.submission(name, **context))
        out = self.root / label / "reports"
        out.mkdir(parents=True, exist_ok=True)
        (out / f"{name}.json").write_text(json.dumps(report, indent=1))
        return report


@pytest.fixture(scope="session")
def corpus(tmp_path_factory: pytest.TempPathFactory) -> Corpus:
    root = Path(os.environ.get("SUITE_CORPUS_DIR", tmp_path_factory.mktemp("corpus")))
    repo, main = build_repo(root / "repo")
    return Corpus(repo, main, merge_inputs(root / "inputs"), root)


def expected(name: str) -> dict[str, Any]:
    data: dict[str, Any] = yaml.safe_load((SUBMISSIONS / name / "expected.yaml").read_text())
    return data


def verified_criteria(report: dict[str, Any]) -> list[str]:
    return sorted(
        c["id"] for claim in report["claims"] for c in claim.get("criteria", []) if c["verified"]
    )


def an_hour_ago() -> datetime:
    return datetime.now(UTC) - timedelta(hours=1)
