"""The pipeline from intake to value on a small repository, with scripted evidence in place of
the sandbox: markers in the trees say which validation tests pass."""

import json
import shutil
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
import yaml

from openware_harness import pipeline
from openware_harness.config import HarnessConfig
from openware_harness.pipeline import Submission, evaluate
from openware_harness.scripted import winner_issue
from openware_shared.context import EvaluationContext
from openware_shared.ledger import digest
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
TOOL = "tools/pdf-toolkit"
GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]
STEPS = {"given": "g", "when": "w", "then": "t"}
SPEC = {
    "project": "pdf-toolkit",
    "interface": ["One editor for one document at a time."],
    "features": [
        {
            "id": "pdf.merge",
            "priority": 1,
            "directory": "merge",
            "summary": "Merge PDFs",
            "controls": [{"role": "region", "name": "Merge PDFs"}],
            "criteria": [{"id": "pdf.merge.one", **STEPS}, {"id": "pdf.merge.two", **STEPS}],
        }
    ],
    "bugs": [
        {"id": "pdf.merge.bug-empty", "feature": "pdf.merge", "severity": "high", "summary": "s"}
        | STEPS
    ],
}
MERGE = ["// meets: pdf.merge.one", "// meets: pdf.merge.two", "export const merge = 1;"]


def git(repo: Path, *args: str) -> str:
    done = subprocess.run([*GIT, *args], cwd=repo, capture_output=True, text=True, check=True)
    return done.stdout.strip()


def new_file(path: str, lines: list[str]) -> str:
    body = "".join(f"+{line}\n" for line in lines)
    return (
        f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n"
        f"@@ -0,0 +1,{len(lines)} @@\n{body}"
    )


class Loop:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.repo = folder / "repo"
        shutil.copytree(ROOT / "schemas", self.repo / "schemas")
        (self.repo / "product").mkdir()
        for name in ("product/scoring.yaml", "product/projects.yaml"):
            shutil.copyfile(ROOT / name, self.repo / name)
        (self.repo / "product/spec").mkdir()
        (self.repo / "product/spec/pdf-toolkit.yaml").write_text(yaml.safe_dump(SPEC))
        (self.repo / TOOL / "src").mkdir(parents=True)
        (self.repo / TOOL / "src/main.tsx").write_text("export const a = 1;\n")
        git(self.repo, "init", "-q", "-b", "main")
        self.commit()
        self.evidence = folder / "evidence.json"
        self.evidence.write_text("{}")

    def commit(self) -> str:
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "change")
        return git(self.repo, "rev-parse", "HEAD")

    def merge(self, patch: str) -> None:
        (self.folder / "merged.patch").write_text(patch)
        git(self.repo, "apply", str(self.folder / "merged.patch"))
        self.commit()

    def evaluate(self, patch: str, **options: Any) -> dict[str, Any]:
        config = HarnessConfig(
            repo=self.repo, work=self.folder / "work", cache=self.folder / "cache",
            evidence_script=self.evidence, **options,
        )  # fmt: skip
        manifest = {"project": "pdf-toolkit", "base_commit": git(self.repo, "rev-parse", "HEAD")}
        context = EvaluationContext("s", "c", datetime.now(UTC))
        return evaluate(config, Submission(patch, manifest, context))


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    return Loop(tmp_path)


@pytest.mark.parametrize("patch", ["\ud800", "diff --git \x00\n", "new file mode 100755\x00"])
def test_text_that_cannot_be_encoded_ends_in_a_report(loop: Loop, patch: str) -> None:
    report = loop.evaluate(patch)
    assert report["status"] == "failed" and digest(report)
    assert "\x00" not in report["error"]["message"]


def test_an_evaluation_ends_in_a_report_even_when_the_report_cannot_be_made(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*_: Any) -> None:
        raise ValueError("no \ud800 report")

    monkeypatch.setattr(pipeline, "_finish", broken)
    report = loop.evaluate(new_file(f"{TOOL}/src/a.ts", ["export const a = 1;"]))
    assert (report["status"], report["submission_score"]) == ("error", 0.0) and digest(report)


def test_a_change_that_completes_a_feature_gets_its_value_once(loop: Loop) -> None:
    patch = new_file(f"{TOOL}/src/features/merge/state.ts", MERGE)
    report = loop.evaluate(patch)
    assert (report["status"], report["error"]) == ("scored", None)
    assert report["harness"]["mode"] == "scripted"
    assert report["criteria"] == ["pdf.merge.one", "pdf.merge.two"]
    assert [(f["id"], f["value"]) for f in report["features"]] == [("pdf.merge", 100)]
    assert (report["bugs"], report["perf"]) == ([], [])
    assert (report["raw_value"], report["quality"]["factor"], report["value"]) == (100, 1.0, 100)
    assert report["submission_score"] == pytest.approx(
        100 / (100 + SCORING.score.half_value), abs=1e-4
    )
    rows = {row["spec_id"]: (row["base"], row["candidate"]) for row in report["tests"]}
    assert rows == {
        "pdf.merge.one": ("failed", "passed"),
        "pdf.merge.two": ("failed", "passed"),
        "pdf.merge.bug-empty": ("failed", "failed"),
    }

    loop.merge(patch)
    again = loop.evaluate(new_file(f"{TOOL}/src/features/merge/again.ts", MERGE))
    assert (again["status"], again["criteria"], again["features"]) == ("scored", [], [])
    assert (again["value"], again["submission_score"]) == (0, 0)

    fixed = loop.evaluate(
        new_file(f"{TOOL}/src/features/merge/fix.ts", ["// meets: pdf.merge.bug-empty"])
    )
    assert [(b["id"], b["value"]) for b in fixed["bugs"]] == [
        ("pdf.merge.bug-empty", SCORING.value.bug_severity["high"])
    ]
    assert fixed["criteria"] == [], "a bug is not a criterion"


def test_part_of_a_feature_is_worth_nothing(loop: Loop) -> None:
    loop.evidence.write_text(json.dumps({"failing": ["pdf.merge.two"]}))
    report = loop.evaluate(new_file(f"{TOOL}/src/features/merge/state.ts", MERGE))
    assert (report["status"], report["criteria"]) == ("scored", ["pdf.merge.one"])
    assert (report["features"], report["value"]) == ([], 0)
    incomplete = report["quality"]["details"]["incomplete_features"]
    assert [(f["id"], f["failing"]) for f in incomplete] == [("pdf.merge", ["pdf.merge.two"])]


def test_a_change_that_loses_what_main_meets_fails(loop: Loop) -> None:
    loop.merge(new_file(f"{TOOL}/src/features/merge/state.ts", MERGE))
    removal = (
        f"diff --git a/{TOOL}/src/features/merge/state.ts b/{TOOL}/src/features/merge/state.ts\n"
        f"--- a/{TOOL}/src/features/merge/state.ts\n+++ b/{TOOL}/src/features/merge/state.ts\n"
        f"@@ -1,3 +1,2 @@\n // meets: pdf.merge.one\n-// meets: pdf.merge.two\n"
        " export const merge = 1;\n"
    )
    report = loop.evaluate(removal)
    assert (report["status"], report["error"]["code"]) == ("failed", "MINER_TESTS")
    assert "pdf.merge.two" in report["error"]["message"] and report["value"] == 0
    assert "criteria" not in report


def test_the_merge_check_ends_with_the_winner_check(loop: Loop) -> None:
    passed = loop.evaluate(new_file(f"{TOOL}/src/features/merge/state.ts", MERGE), merge_check=True)
    assert (passed["status"], passed["winner_check"]["status"]) == ("scored", "passed")
    assert passed["gates"][-1]["name"] == "winner-check" and "criteria" not in passed

    issue = [*MERGE, "// winner-issue: medium"]
    failed = loop.evaluate(new_file(f"{TOOL}/src/features/merge/state.ts", issue), merge_check=True)
    assert (failed["status"], failed["error"]["code"]) == ("failed", "MINER_WINNER_CHECK")
    found = failed["winner_check"]
    assert (found["status"], found["severity"]) == ("failed", "medium")
    assert found["penalty"] == SCORING.winner_check.penalty["medium"]
    assert failed["gates"][-1]["status"] == "failed"


def test_the_screener_runs_no_tests(loop: Loop) -> None:
    report = loop.evaluate(new_file(f"{TOOL}/src/features/merge/state.ts", MERGE), screen_only=True)
    assert (report["status"], report["tests"], report["harness"]["mode"]) == (
        "scored",
        [],
        "screen",
    )
    assert "tests" not in [gate["name"] for gate in report["gates"]]


def test_only_a_line_the_change_adds_asks_for_a_winner_issue() -> None:
    assert winner_issue("+const a = 1;\n+\t// winner-issue: low\n") == "low"
    assert winner_issue(" // winner-issue: high\n-// winner-issue: high\n") is None
    assert winner_issue("+// winner-issue: severe\n") is None
