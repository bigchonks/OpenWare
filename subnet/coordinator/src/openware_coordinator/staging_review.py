"""The AI security review of staging before production (docs/subnet.md#the-staging-review).

The release service promotes a tool's new staging build on its schedule only once that build has
a passing review. This worker reviews each tool whose staging build is new to production: what
changed in the project's paths between the commit production's build came from and the commit
staging's build came from. A high or critical finding holds the tool back; every other tool goes
to production as usual.
"""

import logging
import threading
import time
from typing import Any

from openware_coordinator import audit_model
from openware_coordinator.service import Coordinator
from openware_harness.git import GitError, run_git
from openware_harness.model.config import ModelConfig
from openware_harness.model.connect import direct_client
from openware_harness.review import RUBRIC, files_at, review_change
from openware_releaser.client import ReleaseApi, ReleaseApiError
from openware_releaser.loop import OPENWARE_APP_ID
from openware_shared.errors import HarnessError

log = logging.getLogger("openware_coordinator.staging_review")

RETRY_SECONDS = 600
"""How long a review that could not reach the model, or got no valid reply, waits to run again."""
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
OWNER_APP = "The Openware app is the owner's own program, so it is not reviewed."
UNCHANGED = "Nothing in the tool's own files changed: its build changed with code it shares."


def _tools(state: dict[str, Any], environment: str) -> dict[str, dict[str, Any]]:
    current = state["environments"][environment]["current"]
    return {tool["id"]: tool for tool in (current or {}).get("tools", [])}


def waiting(state: dict[str, Any]) -> list[tuple[dict[str, Any], dict[str, Any] | None]]:
    """Each staging tool the release service holds for a review it does not have yet, with the
    tool's production entry when production has one."""
    staging, production = _tools(state, "staging"), _tools(state, "production")
    return [
        (staging[tool], production.get(tool))
        for tool, review in (state.get("reviews") or {}).items()
        if review is None and tool in staging
    ]


def verdict(
    coordinator: Coordinator,
    model: ModelConfig,
    staging: dict[str, Any],
    production: dict[str, Any] | None,
) -> dict[str, Any]:
    """The review of one tool's staging build, as the release service stores it. Raises
    HarnessError or ValueError when the model cannot give one."""
    commit = staging["commit"]
    before = production["commit"] if production else None
    passed: dict[str, Any] = {"verdict": "passed", "severity": "none", "findings": []}
    common = {"commit": commit, "from_commit": before, "model": model.label, "note": ""}
    if staging["id"] == OPENWARE_APP_ID:
        return passed | common | {"note": OWNER_APP}
    project = coordinator.projects(commit).get(staging["project"])
    if project is None:
        note = f"Its project {staging['project']} is not on main at {commit[:9]}."
        return {"verdict": "held", "severity": "none", "findings": []} | common | {"note": note}
    paths = [f":(glob){path}" for path in project.paths]
    diff = run_git(coordinator.settings.repo, "diff", before or EMPTY_TREE, commit, "--", *paths)
    if not diff.strip():
        return passed | common | {"note": UNCHANGED}
    rubric = (coordinator.checkout(commit) / RUBRIC).read_text()
    read = files_at(coordinator.settings.repo, commit)
    review = review_change(direct_client(model), diff, rubric, read)
    held = "held" if review.blocking else "passed"
    return {"verdict": held, "severity": review.severity, "findings": review.findings} | common


class StagingReviewWorker:
    def __init__(self, coordinator: Coordinator, api: ReleaseApi | None = None) -> None:
        settings = coordinator.settings
        self.coordinator = coordinator
        self.api = api or (
            ReleaseApi(settings.release_api, settings.release_token)
            if settings.release_api and settings.release_token
            else None
        )
        self.stopping = threading.Event()
        self.failed: dict[tuple[str, str], float] = {}
        """When each (tool, build) last failed to get a review, so it waits RETRY_SECONDS."""
        self.warned = ""

    def _warn_once(self, message: str) -> None:
        if message != self.warned:
            log.warning("%s", message)
            self.warned = message

    def step(self) -> int:
        """Reviews every staging build the release service waits for. Returns how many it sent."""
        if self.api is None:
            return 0
        model = audit_model.load(self.coordinator.settings)
        state = self.api.state()
        due = waiting(state)
        if not due:
            return 0
        if not model.configured:
            self._warn_once(f"No AI model is set; {len(due)} staging builds wait for a review")
            return 0
        self.warned = ""
        sent = 0
        for staging, production in due:
            key = (staging["id"], staging["build"])
            if time.monotonic() - self.failed.get(key, -RETRY_SECONDS) < RETRY_SECONDS:
                continue
            try:
                found = verdict(self.coordinator, model, staging, production)
            except (HarnessError, ValueError, GitError, OSError) as error:
                self.failed[key] = time.monotonic()
                log.warning("The staging review of %s %s failed: %s", *key, error)
                continue
            self.api.review(staging["id"], staging["build"], found)
            self.failed.pop(key, None)
            sent += 1
        return sent

    def run(self, poll_seconds: float = 60.0) -> None:
        while not self.stopping.is_set():
            try:
                self.step()
            except ReleaseApiError as error:
                self._warn_once(f"The release service cannot be asked: {error}")
            except Exception:
                log.exception("Staging review step failed; retrying")
            self.stopping.wait(poll_seconds)
