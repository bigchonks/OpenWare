"""Promotion: the bigger test on a clean build of the staging head, then production."""

import json
import logging
import shutil
from collections.abc import Callable
from pathlib import Path

from openware_devsim import gitrepo
from openware_devsim.config import config_at
from openware_devsim.publish import Publisher
from openware_devsim.settings import Settings
from openware_devsim.store import Store, now
from openware_harness.local.base import BaseTree, build_tree
from openware_harness.local.check import CheckInputs, run_check
from openware_harness.workspace import clone
from openware_shared.errors import HarnessError

log = logging.getLogger("openware_devsim.promote")


class Promoter:
    def __init__(
        self,
        settings: Settings,
        store: Store,
        base: Callable[[str], BaseTree],
        publisher: Publisher,
    ) -> None:
        self.settings = settings
        self.store = store
        self.base = base
        self.publisher = publisher

    def bigger_test(self, commit: str, work: Path) -> dict[str, dict[str, object]]:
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
                jobs=self.settings.jobs, mode="promotion",
            )  # fmt: skip
            reports[name] = run_check(inputs).data
        return reports

    def run(self, promotion_id: int) -> None:
        repo = self.settings.repo
        commit = gitrepo.head(repo, "staging")
        work = self.settings.promotions / str(promotion_id)
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)
        self.store.update_promotion(
            promotion_id, status="running", staging_commit=commit, started_at=now()
        )
        status, message = "failed", ""
        try:
            reports = self.bigger_test(commit, work)
            report_path = work / "report.json"
            report_path.write_text(
                json.dumps({"staging_commit": commit, "projects": reports}, indent=1)
            )
            self.store.update_promotion(promotion_id, report_path=str(report_path))
            failed = [name for name, report in reports.items() if report["status"] != "passed"]
            if failed:
                message = f"The bigger test failed for {', '.join(failed)}"
            else:
                self._publish(commit)
                status, message = "passed", f"Production is now {commit[:9]}"
        except Exception as error:
            # Whatever went wrong, the promotion ends here: one left as running would only be
            # ended by the next restart.
            known = isinstance(error, (HarnessError, RuntimeError, OSError))
            status = "error"
            message = (str(error) if known else f"{type(error).__name__}: {error}")[:4000]
            log.exception("Promotion %s failed", promotion_id)
        finally:
            shutil.rmtree(work / "repo", ignore_errors=True)
        self.store.update_promotion(promotion_id, status=status, message=message, finished_at=now())

    def _publish(self, commit: str) -> None:
        if self.publisher.api is not None:
            self.publisher.ensure_staging(commit)
            self.publisher.promote(commit)
        old = gitrepo.head(self.settings.repo, "production")
        gitrepo.move_ref(self.settings.repo, "refs/heads/production", commit, old)
