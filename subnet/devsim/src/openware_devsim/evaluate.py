"""One submission through the shared check: rebase onto staging, lay it over the built base, check."""

import json
import logging
import shutil
from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.config import config_at
from openware_devsim.rounds import Outcome
from openware_devsim.security import NO_MODEL, NOT_REACHED, load_model, record, review_change
from openware_devsim.settings import Settings
from openware_harness.gates.build import native_headless
from openware_harness.gates.playwright_report import TestKey
from openware_harness.gates.record import GateLog
from openware_harness.git import run_git
from openware_harness.local.base import BaseTree
from openware_harness.local.check import CheckInputs, CheckReport, failure_report, run_check
from openware_harness.local.run import command_env, run_command
from openware_harness.local.tree import candidate_tree
from openware_harness.local.validation import CodeResult, damaged_file_tests, run_validation
from openware_harness.local.winner import (
    InterfaceInputs,
    InterfaceRun,
    Verdict,
    cached_run,
    check_tree,
    damaged_issues,
    damaged_on_base,
    fresh_seed,
    interface_plan,
    is_baseline,
    kept_damaged,
    kept_run,
    load_run,
    newly_passing_tests,
    save_run,
    seed_issues,
    verdict,
    winner_issues,
)
from openware_harness.patch import parse_patch
from openware_harness.review import files_in, review_issues
from openware_harness.workspace import Candidate, build_candidate
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.scoring import Scoring

log = logging.getLogger("openware_devsim.evaluate")
STATUS = {"passed": "scored", "failed": "failed", "error": "error"}
WINNER_RUN = "winner/interface.json"
"""In a submission's work folder: its winner check's own run, when it passed. Once the submission
merges, the commit it becomes has the tree that was checked, so the run is that commit's."""


@dataclass(frozen=True, slots=True)
class Paths:
    work: Path
    report: Path


class Evaluator:
    def __init__(
        self,
        settings: Settings,
        base: Any,
        earlier_run: Callable[[str, str], InterfaceRun | None] | None = None,
        stopping: Callable[[], bool] = lambda: False,
    ) -> None:
        """`base(commit, project)` returns the built base of a staging commit with the project's
        results. `earlier_run(commit, project)` returns the interface run kept for an earlier
        staging commit that still stands for `commit`, or None. `stopping()` says whether the sim
        is being stopped, which ends the commands of a check in progress: what such a check
        reports is no result, and is not kept."""
        self.settings = settings
        self.base = base
        self.earlier_run = earlier_run
        self.stopping = stopping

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
        try:
            touched = parse_patch(candidate.diff).touched_paths
            tree = candidate_tree(base.repo, candidate.repo, touched, inputs.tree)
        except HarnessError as error:
            # The tree is laid out before the check's own scope gate, so a path it refuses is
            # reported as that gate would report it.
            shutil.rmtree(inputs.tree, ignore_errors=True)
            gates.add("scope", 0.0, error)
            report = failure_report(inputs, error, gates)
            (paths.report / "diff.patch").write_text(candidate.diff)
            return self._save(report, paths, None, head)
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
        candidate and on staging, whose run is kept for every winner on that commit; then, each once
        everything before it passed, the rerun with a new seed, the damaged-file tests and the AI
        security review of the change."""
        name = submission["project"]
        base: BaseTree = self.base(head, name)
        config = config_at(self.settings.repo, head, self.settings.cache)
        project, spec, scoring = config.project(name), config.specs[name], config.scoring
        # Resolved, so a folder recorded before the sim's work folder moved still names a real path.
        work_folder = Path(work).resolve()
        candidate = work_folder / "candidate"
        changed = run_git(candidate, "diff", "--name-only", "--no-renames", head, "HEAD")
        folder = work_folder / "winner"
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

        def on_base() -> InterfaceRun:
            found = self._checked(
                inputs(base.repo, folder / "staging", on_staging), scoring, build=project.native
            )
            return replace(found, ran=False) if self.stopping() else found

        kept_before = self._kept_runs(head, name)
        staging = self._staging_run(head, name, on_base)
        met = self._met(submission)
        # Staging first: without its run there is nothing to compare, and the winner's own run,
        # the longest step of the check, would be thrown away.
        found = InterfaceRun({}, {}, [], [], ran=False)
        if not staging.ran:
            result = Verdict("error", message=f"The check did not run on staging:\n{staging.log}")
        elif staging.timed_out:
            over = (
                "The build ran over its time limit"
                if staging.build_error
                else f"The check ran over {timeout} seconds"
            )
            result = Verdict(
                "error",
                message=(
                    f"{over} on staging {head[:9]} itself, so there is nothing to compare a "
                    f"winner with. No change to {name} merges on this commit until its run fits "
                    f"the limit:\n{staging.build_error or staging.log}"
                ),
            )
        elif not is_baseline(staging):
            result = Verdict(
                "error",
                message=(
                    f"The check ended before any test ran on staging {head[:9]} itself, so "
                    f"there is nothing to compare a winner with:\n{staging.log}"
                ),
            )
        else:
            found = self._checked(inputs(tree, folder / "candidate", met), scoring)
            if not found.ran and found.build_error is None:
                result = Verdict("error", message=f"The check did not run:\n{found.log}")
            else:
                issues = winner_issues(staging, found, needs_session=bool(met), limit=timeout)
                result = self._damaged_files(
                    self._seed_rerun(
                        verdict(issues, scoring), submission, tree, project, scoring, folder / "seed"
                    ),
                    base, tree, project, scoring, folder / "damaged",
                )  # fmt: skip
        result, review = self._security_review(result, candidate, head, scoring)
        if self.stopping():
            # The stop can end staging's commands before this process is told of it, so its runs
            # may have been kept as whole ones. One made during this check goes again.
            for made in self._kept_runs(head, name) - kept_before:
                made.unlink()
            shutil.rmtree(tree, ignore_errors=True)
            return Verdict("error", message="The sim was stopped during the winner check"), ""
        if result.status == "passed" and is_baseline(found) and found.build_error is None:
            save_run(work_folder / WINNER_RUN, found)
        plan = interface_plan(spec, project, met)
        report = self._winner_report(submission, head, result, found, plan, review)
        for source, name_ in (
            (folder / "candidate" / "run", "winner"),
            (folder / "candidate" / "again", "winner-again"),
        ):
            played = source / "playwright.log"
            if played.is_file():
                shutil.copyfile(played, report.parent / f"{name_}.log")
        shutil.rmtree(tree, ignore_errors=True)
        return result, str(report)

    def _seed_rerun(
        self,
        result: Verdict,
        submission: dict[str, Any],
        tree: Path,
        project: Project,
        scoring: Scoring,
        out: Path,
    ) -> Verdict:
        """Once the interface check gave `result` and it passed: the winner's newly passing
        validation tests run again on `tree` with a seed drawn now instead of the tests' public one,
        and a test that then fails is an issue (`seed_issues`). A rerun that cannot run, as when a
        native tool's headless binary cannot be built for it, means the check could not run."""
        tests = self._newly_passing(submission)
        if result.status != "passed" or not tests or self.stopping():
            return result
        seed = fresh_seed()
        timeout = scoring.limits.step_seconds.get("validation", 600)
        runs: list[Path] = []

        def run(files: list[str]) -> CodeResult:
            runs.append(out / ("again" if runs else "run"))
            return run_validation(
                tree, project, files, runs[-1], timeout=timeout, workers=self.settings.jobs,
                seed=seed,
            )  # fmt: skip

        try:
            self._headless(tree, project, out)
            issues = seed_issues(tests, seed, run, timeout)
        except HarnessError as error:
            message = f"The validation tests could not run again with a new seed: {error.message}"
            return Verdict("error", message=message)
        return verdict(issues, scoring)

    def _damaged_files(
        self,
        result: Verdict,
        base: BaseTree,
        tree: Path,
        project: Project,
        scoring: Scoring,
        out: Path,
    ) -> Verdict:
        """Once everything before gave `result` and it passed: the damaged-file tests on the winner's
        `tree`, with the public seed, and on staging's `base` when the winner fails one
        (`damaged_issues`). Tests that cannot run mean the check could not run."""
        files = damaged_file_tests(tree, project)
        if result.status != "passed" or not files or self.stopping():
            return result
        timeout = scoring.limits.step_seconds.get("validation", 600)

        def run(at: Path, name: str) -> CodeResult:
            return run_validation(
                at, project, files, out / name, timeout=timeout, workers=self.settings.jobs
            )

        kept = kept_damaged(self.settings.cache, base.commit, project.id)
        try:
            self._headless(tree, project, out)
            issues = damaged_issues(
                lambda: run(tree, "winner"),
                lambda: damaged_on_base(kept, lambda: run(base.repo, "staging")),
            )
        except HarnessError as error:
            return Verdict("error", message=error.message)
        return verdict(issues, scoring)

    @staticmethod
    def _headless(tree: Path, project: Project, out: Path) -> None:
        """Builds a native tool's headless binary in `tree` for its validation tests, as the
        check's headless step does; the interface check built only its release binaries. The
        submission's check built it from the same source, so a build that fails is this machine's
        and raises HarnessError."""
        if not project.native:
            return
        for argv in native_headless(project.tool_dir.removeprefix("tools/")):
            built = run_command(argv, tree, command_env(), 3600, out / "headless.log")
            if not built.ok:
                raise HarnessError(
                    ErrorCode.VALIDATOR_INTERNAL,
                    f"The headless binary did not build:\n{built.output[-3000:]}",
                )

    @staticmethod
    def _newly_passing(submission: dict[str, Any]) -> list[TestKey]:
        """The validation tests that passed in the submission's check and not on staging, as the
        rerun takes them (`newly_passing_tests`)."""
        path = submission.get("report_path")
        try:
            report = json.loads(Path(path).read_text()) if path else {}
        except (OSError, ValueError):
            return []
        rows = report.get("tests", [])
        keys = [(str(row["file"]), str(row["title"]), str(row["project"])) for row in rows]
        base = {key: str(row.get("base")) for key, row in zip(keys, rows, strict=True)}
        candidate = {key: str(row.get("candidate")) for key, row in zip(keys, rows, strict=True)}
        return newly_passing_tests(base, candidate)

    def _security_review(
        self, result: Verdict, candidate: Path, head: str, scoring: Scoring
    ) -> tuple[Verdict, dict[str, Any]]:
        """The last step of the winner check, once the rest gave `result` and it passed: the AI
        security review of the winner's change on `head`. Gives the check's verdict and the review
        as the report keeps it. The review's high and critical findings are issues. Without a model
        it is skipped; a model that cannot be reached or gives no valid reply means the check could
        not run."""
        if result.status != "passed" or self.stopping():
            return result, {"status": "skipped", "reason": NOT_REACHED}
        try:
            model = load_model(self.settings)
            if not model.configured:
                return result, {"status": "skipped", "reason": NO_MODEL}
            diff = run_git(candidate, "diff", "--no-renames", head, "HEAD")
            review = review_change(model, self.settings.repo, head, diff, files_in(candidate))
        except HarnessError as error:
            message = f"The security review could not run: {error.message}"
            return Verdict("error", message=message), {"status": "error", "reason": message}
        return verdict(review_issues(review), scoring), record(model, review)

    @staticmethod
    def _checked(inputs: InterfaceInputs, scoring: Scoring, *, build: bool = True) -> InterfaceRun:
        """`check_tree`, where a check this machine could not start, such as one whose ports are
        taken, is a run that did not run: it says nothing about the tree."""
        try:
            return check_tree(inputs, scoring, build=build)
        except HarnessError as error:
            return InterfaceRun({}, {}, [], [], ran=False, log=error.message[-4000:])

    def _kept_runs(self, head: str, project: str) -> set[Path]:
        """The files that keep staging's runs on `head` for the winner check: the interface run and
        the damaged-file tests it does not pass, those of the two that are there."""
        run = kept_run(self.settings.cache, head, project)
        damaged = kept_damaged(self.settings.cache, head, project)
        return ({run} if load_run(run) is not None else set()) | (
            {damaged} if damaged.is_file() else set()
        )

    def _staging_run(
        self, head: str, project: str, produce: Callable[[], InterfaceRun]
    ) -> InterfaceRun:
        """Staging's run on `head`: the one kept for it, else the one kept for an earlier commit
        that still stands, else a new one."""
        kept = kept_run(self.settings.cache, head, project)
        if load_run(kept) is None and self.earlier_run is not None:
            earlier = self.earlier_run(head, project)
            if earlier is not None:
                save_run(kept, earlier)
                log.info("%s: an earlier interface run stands for %s", project, head[:9])
        return cached_run(kept, produce)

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
        review: dict[str, Any],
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
            "security_review": review,
        }
        path = folder / "report.json"
        path.write_text(json.dumps(data, indent=1))
        return path
