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
from suite_harness.git import run_git
from suite_harness.local.base import BaseTree
from suite_harness.local.check import CheckInputs, CheckReport, failure_report, run_check
from suite_harness.local.tree import candidate_tree
from suite_harness.local.winner import (
    InterfaceInputs,
    InterfaceRun,
    Verdict,
    cached_run,
    check_tree,
    interface_plan,
    verdict,
    winner_issues,
)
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
        for run, step in (("validation", "tests"), ("validation-again", "tests-again")):
            if (check / run / "validation.log").is_file():
                shutil.copyfile(check / run / "validation.log", logs / f"{step}.log")
        if (check / "validation/validation.json").is_file():
            shutil.copyfile(check / "validation/validation.json", paths.report / "validation.json")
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

    def winner(self, submission: dict[str, Any], work: str, head: str) -> tuple[Verdict, str]:
        """The owner's winner check of a submission whose candidate in `work` builds on staging's
        `head`: the interface check, the tool's browser tests and the accessibility spec, on the
        candidate and on staging, whose run is kept for every winner on that commit."""
        name = submission["project"]
        base: BaseTree = self.base(head, name)
        config = config_at(self.settings.repo, head, self.settings.cache)
        project, spec, scoring = config.project(name), config.specs[name], config.scoring
        candidate = Path(work) / "candidate"
        changed = run_git(candidate, "diff", "--name-only", "--no-renames", head, "HEAD")
        folder = Path(work) / "winner"
        shutil.rmtree(folder, ignore_errors=True)
        tree = candidate_tree(
            base.repo, candidate, [p for p in changed.splitlines() if p], folder / "tree"
        )
        timeout = scoring.limits.step_seconds.get("interface", 1800)

        def inputs(at: Path, out: Path, met: frozenset[str]) -> InterfaceInputs:
            return InterfaceInputs(
                at, project, spec, self.settings.serve_ports, out, timeout, self.settings.jobs,
                met=met,
            )  # fmt: skip

        run = base.results.projects.get(name)
        outcomes = run.acceptance(name) if run else {}
        on_staging = frozenset(item for item, outcome in outcomes.items() if outcome == "passed")
        staging = cached_run(
            self.settings.cache / "bases" / head / "interface" / f"{name}.json",
            lambda: check_tree(
                inputs(base.repo, folder / "staging", on_staging), scoring, build=project.native
            ),
        )
        met = self._met(submission)
        found = check_tree(inputs(tree, folder / "candidate", met), scoring)
        if not staging.ran:
            result = Verdict("error", message=f"The check did not run on staging:\n{staging.log}")
        elif not found.ran and found.build_error is None:
            result = Verdict("error", message=f"The check did not run:\n{found.log}")
        else:
            result = verdict(winner_issues(staging, found, needs_session=bool(met)), scoring)
        plan = interface_plan(spec, project, met)
        report = self._winner_report(submission, head, result, found, plan)
        for source, name_ in (
            (folder / "candidate" / "run", "winner"),
            (folder / "candidate" / "again", "winner-again"),
        ):
            log = source / "playwright.log"
            if log.is_file():
                shutil.copyfile(log, report.parent / f"{name_}.log")
        shutil.rmtree(tree, ignore_errors=True)
        return result, str(report)

    @staticmethod
    def _met(submission: dict[str, Any]) -> frozenset[str]:
        """The criteria and bugs whose validation test passed in the submission's check."""
        path = submission.get("report_path")
        try:
            report = json.loads(Path(path).read_text()) if path else {}
        except (OSError, ValueError):
            return frozenset()
        return frozenset(
            str(test["spec_id"])
            for test in report.get("tests", [])
            if test.get("candidate") == "passed" and test.get("spec_id")
        )

    def _winner_report(
        self,
        submission: dict[str, Any],
        head: str,
        result: Verdict,
        found: InterfaceRun,
        plan: dict[str, Any],
    ) -> Path:
        folder = self.settings.reports / str(submission["id"]) / "winner"
        folder.mkdir(parents=True, exist_ok=True)
        rows = [
            {
                "file": f,
                "title": t,
                "browser": b,
                "outcome": o,
                "error": found.errors.get((f, t, b)),
            }
            for (f, t, b), o in sorted(found.outcomes.items())
        ]
        data = {
            **result.to_dict(),
            "staging": head,
            "checks": len(plan["checks"]),
            "tests": rows,
            "build_error": found.build_error,
        }
        path = folder / "report.json"
        path.write_text(json.dumps(data, indent=1))
        return path
