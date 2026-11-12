"""One submission through the shared check: rebase onto staging, lay it over the built base, check."""

import json
import shutil
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from suite_devsim import gitrepo
from suite_devsim.config import config_at
from suite_devsim.rounds import Outcome
from suite_devsim.settings import Settings
from suite_harness.gates.record import GateLog
from suite_harness.local.base import BaseTree
from suite_harness.local.check import CheckInputs, CheckReport, failure_report, run_check
from suite_harness.local.tree import candidate_tree
from suite_harness.patch import parse_patch
from suite_harness.workspace import Candidate, build_candidate
from suite_shared.errors import ErrorCode, HarnessError

STATUS = {"passed": "scored", "failed": "failed", "error": "error"}


@dataclass(frozen=True, slots=True)
class Paths:
    work: Path
    report: Path


class Evaluator:
    def __init__(self, settings: Settings, base: Any) -> None:
        """`base(commit, project)` returns the built base of a staging commit with the project's
        results."""
        self.settings = settings
        self.base = base

    def paths(self, submission: dict[str, Any], label: str) -> Paths:
        suffix = f"-{label}" if label else ""
        work = self.settings.cache / "work" / f"{submission['id']}{suffix}"
        report = (
            self.settings.reports / str(submission["id"]) / label
            if label
            else self.settings.reports / str(submission["id"])
        )
        return Paths(work, report)

    def _rebase(
        self, submission: dict[str, Any], head: str, work: Path, gates: GateLog
    ) -> Candidate:
        repo = self.settings.repo

        def rebase() -> Candidate:
            start = gitrepo.merge_base(repo, submission["commit_sha"], head)
            if start is None:
                raise HarnessError(
                    ErrorCode.MINER_BASE_UNKNOWN,
                    "The commit does not build on staging; fetch staging and start from it",
                )
            patch = gitrepo.diff(repo, start, submission["commit_sha"])
            return build_candidate(repo, work / "candidate", head, start, patch)

        return gates.run("rebase", rebase)

    def evaluate(
        self, submission: dict[str, Any], onto: str | None = None, label: str = ""
    ) -> Outcome:
        repo = self.settings.repo
        head = onto or gitrepo.head(repo, "staging")
        name = submission["project"]
        base: BaseTree = self.base(head, name)
        config = config_at(repo, head, self.settings.cache)
        paths = self.paths(submission, label)
        shutil.rmtree(paths.work, ignore_errors=True)
        shutil.rmtree(paths.report, ignore_errors=True)
        paths.work.mkdir(parents=True)
        paths.report.mkdir(parents=True)
        inputs = CheckInputs(
            tree=paths.work / "tree", patch="", base=base.results, base_tree=base.repo,
            project=config.project(name), spec=config.specs[name], scoring=config.scoring,
            devsim=config.devsim, ports=self.settings.serve_ports, work=paths.work / "check",
            jobs=self.settings.jobs,
        )  # fmt: skip
        gates = GateLog()
        try:
            candidate = self._rebase(submission, head, paths.work, gates)
        except HarnessError as error:
            report = failure_report(inputs, error, gates)
            (paths.report / "diff.patch").write_text("")
            return self._save(report, paths, None, head)
        touched = parse_patch(candidate.diff).touched_paths
        tree = candidate_tree(base.repo, candidate.repo, touched, inputs.tree)
        report = run_check(replace(inputs, tree=tree, patch=candidate.diff))
        report.data["gates"] = gates.entries + report.data["gates"]
        (paths.report / "diff.patch").write_text(candidate.diff)
        shutil.rmtree(tree, ignore_errors=True)
        return self._save(report, paths, candidate, head)

    def _save(
        self, report: CheckReport, paths: Paths, candidate: Candidate | None, head: str
    ) -> Outcome:
        data = report.data
        (paths.report / "report.json").write_text(json.dumps(data, indent=1))
        logs = paths.report / "logs"
        check = paths.work / "check"
        if (check / "logs").is_dir():
            shutil.copytree(check / "logs", logs, dirs_exist_ok=True)
        logs.mkdir(exist_ok=True)
        for run, step in (("browser", "tests"), ("added-tests", "added-tests")):
            if (check / run / "playwright.log").is_file():
                shutil.copyfile(check / run / "playwright.log", logs / f"{step}.log")
        if (check / "browser/playwright.json").is_file():
            shutil.copyfile(check / "browser/playwright.json", paths.report / "playwright.json")
        score = data.get("score") or {}
        return Outcome(
            status=STATUS[report.status],
            code=report.code,
            value=report.value,
            score=float(score.get("score", 0.0)),
            changed_lines=int(data["patch"]["changed_lines"]),
            report_path=str(paths.report / "report.json"),
            work_path=str(paths.work) if candidate is not None else None,
            rebased_onto=head,
        )
