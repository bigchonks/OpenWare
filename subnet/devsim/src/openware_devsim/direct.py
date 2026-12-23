"""Direct merges: a push from a miner the owner marked as direct goes into staging without a
round, a check or a winner check. It keeps to its project's tool directory and has to build."""

import logging
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_devsim import gitrepo
from openware_devsim.config import OwnerConfig
from openware_devsim.store import Store, now
from openware_harness.gates.scope import Scope, check_scope
from openware_harness.git import run_git
from openware_harness.local.base import built_tree, drop_base, not_built
from openware_harness.patch import check_safety, parse_patch
from openware_harness.workspace import Candidate, build_candidate
from openware_shared.errors import ErrorCode, HarnessError

log = logging.getLogger("openware_devsim.direct")
MAX_ATTEMPTS = 2
"""How often a push is built when the build fails through no fault of the push."""
REASON_KEPT = 8000


def direct_ref(miner: str, project: str) -> str:
    return f"{gitrepo.DIRECT_REFS}/{miner}/{project}"


def scratch_ref(direct_id: int) -> str:
    """Where a direct merge's commit waits while it is built; staging moves to it only if it
    builds."""
    return f"refs/devsim/direct/{direct_id}"


class Refused(Exception):  # noqa: N818 - an outcome, not a fault
    """Why a direct push does not merge."""


@dataclass(frozen=True, slots=True)
class DirectMerger:
    repo: Path
    cache: Path
    store: Store
    config: Callable[[str], OwnerConfig]
    stopping: Callable[[], bool] = lambda: False
    """Whether the sim is being stopped, which ends a build in progress: its outcome is no result."""

    def run(self, row: dict[str, Any]) -> str | None:
        """Merges one queued direct push or refuses it. Returns the staging commit it became, or
        None when it did not merge. A push the sim's stop or this machine kept from building
        stays queued."""
        direct_id, attempts = int(row["id"]), int(row["attempts"]) + 1
        self.store.update_direct(direct_id, status="running", attempts=attempts)
        head = gitrepo.head(self.repo, "staging")
        work = self.cache / "work" / f"direct-{direct_id}"
        try:
            merged = self._merge(row, head, work)
        except Refused as refusal:
            self._finish(row, "refused", head, reason=str(refusal)[-REASON_KEPT:])
            log.info("Direct push %s of %s refused: %s", direct_id, row["project"], refusal)
            return None
        except HarnessError as error:
            if self.stopping():
                self.store.update_direct(direct_id, status="queued", attempts=attempts - 1)
            elif attempts < MAX_ATTEMPTS:
                self.store.update_direct(direct_id, status="queued")
            else:
                reason = f"This server could not build the push: {error.message}"
                self._finish(row, "refused", head, reason=reason[-REASON_KEPT:])
            log.warning("Direct push %s was not built: %s", direct_id, error.message[-2000:])
            return None
        finally:
            shutil.rmtree(work, ignore_errors=True)
            run_git(self.repo, "update-ref", "-d", scratch_ref(direct_id), check=False)
        self._finish(row, "merged", head, after=merged)
        log.info(
            "Direct push %s of %s from %s merged into staging as %s",
            direct_id, row["project"], row["miner"], merged[:9],
        )  # fmt: skip
        return merged

    def _finish(
        self, row: dict[str, Any], status: str, head: str, *, reason: str = "", after: str = ""
    ) -> None:
        self.store.update_direct(
            int(row["id"]), status=status, reason=reason or None, staging_before=head,
            staging_after=after or None, finished_at=now(),
        )  # fmt: skip
        # The ref held this push; one made since stays for its own turn.
        gitrepo.drop_ref(
            self.repo, direct_ref(row["miner"], row["project"]), str(row["commit_sha"])
        )

    def _since(self, row: dict[str, Any], head: str) -> tuple[str, str]:
        """(the commit the push adds to, the staging commit that holds it): the nearest of the
        push's ancestors that is on staging, or that the miner pushed for this project before
        and that merged. Then only the work since that push is merged, so a miner goes on from
        its own commits without fetching what they became on staging."""
        commit = str(row["commit_sha"])
        start = gitrepo.merge_base(self.repo, commit, head)
        if start is None:
            raise Refused("The push does not build on staging; fetch staging and start from it")
        found, distance = (start, start), gitrepo.ahead(self.repo, start, commit)
        for landed in self.store.landed(row["miner"], row["project"]):
            earlier, became = str(landed["commit_sha"]), str(landed["staging_after"])
            if not gitrepo.is_ancestor(self.repo, earlier, commit):
                continue
            if not gitrepo.is_ancestor(self.repo, became, head):
                continue
            apart = gitrepo.ahead(self.repo, earlier, commit)
            if apart < distance:
                found, distance = (earlier, became), apart
        return found

    def _candidate(self, row: dict[str, Any], head: str, work: Path) -> Candidate:
        since, holds = self._since(row, head)
        patch = gitrepo.diff(self.repo, since, str(row["commit_sha"]))
        try:
            return build_candidate(self.repo, work / "candidate", head, holds, patch)
        except HarnessError as error:
            if not error.code.is_miner_fault:
                raise
            raise Refused(
                f"The push does not apply on staging {head[:9]}; fetch staging and move the "
                f"work onto it. {error.message}"
            ) from error

    def _checked(self, row: dict[str, Any], head: str, work: Path) -> Candidate:
        """The push applied on staging, once it is known to keep to its project's tool directory."""
        name = str(row["project"])
        config = self.config(head)
        if name not in config.projects:
            raise Refused(f"{name} is not a project of this sim")
        project = config.project(name)
        shutil.rmtree(work, ignore_errors=True)
        candidate = self._candidate(row, head, work)
        if not candidate.diff.strip():
            raise Refused("The push changes nothing on staging")
        try:
            patch = parse_patch(candidate.diff)
            check_safety(patch)
            check_scope(patch, project, Scope((f"{project.tool_dir}/**",)), config.scoring)
        except HarnessError as error:
            raise Refused(f"{error.code.value}: {error.message}") from error
        return candidate

    def _merge(self, row: dict[str, Any], head: str, work: Path) -> str:
        name, miner = str(row["project"]), str(row["miner"])
        candidate = self._checked(row, head, work)
        author = gitrepo.author(self.repo, str(row["commit_sha"]))
        message = f"Direct merge: {name} from {miner}"
        run_git(
            candidate.repo, "commit", "--quiet", "--amend", "--allow-empty",
            f"--author={author}", "-m", message,
        )  # fmt: skip
        commit = run_git(candidate.repo, "rev-parse", "HEAD").strip()
        waiting = scratch_ref(int(row["id"]))
        run_git(candidate.repo, "push", "--quiet", "--force", str(self.repo), f"{commit}:{waiting}")
        self._build(commit, name)
        gitrepo.move_ref(self.repo, "refs/heads/staging", commit, head)
        return commit

    def _build(self, commit: str, project: str) -> None:
        """Builds the commit as staging's head is built. One that does not build is refused and
        its tree removed; a build this machine kept from running raises."""
        try:
            built_tree(self.repo, commit, self.cache, (project,))
        except HarnessError as error:
            if error.code != ErrorCode.VALIDATOR_BASE_BROKEN or self.stopping():
                raise
            drop_base(self.cache, commit)
            raise Refused(f"The push does not build. {error.message}") from error
        problem = not_built(self.cache, commit, project)
        if problem is not None:
            drop_base(self.cache, commit)
            raise Refused(f"The push does not build. {problem}")
