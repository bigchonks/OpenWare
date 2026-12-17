"""The full test the owner runs on demand: the bigger test on a clean build of the staging head. It
reports what it found and changes nothing."""

import json
import logging
import shutil
from collections.abc import Callable
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.config import config_at
from openware_devsim.settings import Settings
from openware_devsim.store import Store, now
from openware_harness.local.base import BaseTree, build_tree
from openware_harness.local.check import CheckInputs, run_check
from openware_harness.workspace import clone
from openware_shared.errors import HarnessError

log = logging.getLogger("openware_devsim.full_test")


class FullTester:
    def __init__(self, settings: Settings, store: Store, base: Callable[[str], BaseTree]) -> None:
        self.settings = settings
        self.store = store
        self.base = base

    def check(self, commit: str, work: Path) -> dict[str, dict[str, Any]]:
        """Every static step with the security scan, the repository-wide checks and each project's
        whole browser suite in Chromium, Firefox and WebKit, on a fresh clone built without cache."""
        base = self.base(commit)
        config = config_at(self.settings.repo, commit, self.settings.cache)
        repo = clone(self.settings.repo, work / "repo", commit)
        build_tree(repo, self.settings.cache, work / "logs", commit, force=True)
        reports = {}
        for name in config.devsim.projects:
            inputs = CheckInputs(
                tree=repo, patch="", base=base.results, base_tree=base.repo,
                project=config.project(name), spec=config.specs[name], scoring=config.scoring,
                devsim=config.devsim, ports=self.settings.serve_ports, work=work / name,
                jobs=self.settings.jobs, mode="full",
            )  # fmt: skip
            reports[name] = run_check(inputs).data
        return reports

    def run(self, test_id: int) -> None:
        commit = gitrepo.head(self.settings.repo, "staging")
        work = self.settings.full_tests / str(test_id)
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)
        self.store.update_full_test(test_id, status="running", commit_sha=commit, started_at=now())
        status, message = "failed", ""
        try:
            reports = self.check(commit, work)
            # In the data folder, where no command of a check reaches it.
            report_path = self.settings.full_test_reports / str(test_id) / "report.json"
            report_path.parent.mkdir(parents=True, exist_ok=True)
            report_path.write_text(json.dumps({"commit": commit, "projects": reports}, indent=1))
            self.store.update_full_test(test_id, report_path=str(report_path))
            failed = [name for name, report in reports.items() if report["status"] != "passed"]
            if failed:
                message = f"The full test failed for {', '.join(failed)}"
            else:
                status, message = "passed", f"Every project passed on {commit[:9]}"
        except Exception as error:
            # Whatever went wrong, the test ends here: one left as running would only be ended by
            # the next restart.
            known = isinstance(error, (HarnessError, RuntimeError, OSError))
            status = "error"
            message = (str(error) if known else f"{type(error).__name__}: {error}")[:4000]
            log.exception("Full test %s could not run", test_id)
        finally:
            shutil.rmtree(work / "repo", ignore_errors=True)
        self.store.update_full_test(test_id, status=status, message=message, finished_at=now())
