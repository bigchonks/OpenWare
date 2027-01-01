"""The review of staging before production (docs/subnet.md#the-staging-review): the AI security
review, and the whole interface check.

The release service promotes a tool's new staging build on its schedule only once that build has
a passing review. This worker reviews staging once for each scheduled promotion, in the hours before
it, however often staging changes in between. It reads what changed in a tool since its last review,
and uses every control of the tool in every browser: a round's winner was only checked for what its
own change could break. A high or critical finding, or a control that production has working and
staging does not, holds the tool back; every other tool goes to production as usual.
"""

import json
import logging
import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from openware_coordinator import audit_model
from openware_coordinator.service import Coordinator
from openware_harness.git import GitError, run_git
from openware_harness.local.winner import Issue
from openware_harness.model.config import ModelConfig
from openware_harness.model.connect import direct_client
from openware_harness.pipeline import interface_problems
from openware_harness.review import (
    BLOCKING,
    BROKE_REVIEW,
    RUBRIC,
    files_at,
    highest,
    review_change,
)
from openware_releaser.client import ReleaseApi, ReleaseApiError
from openware_releaser.loop import OPENWARE_APP_ID
from openware_shared.errors import HarnessError
from openware_shared.files import write_atomic

log = logging.getLogger("openware_coordinator.staging_review")

LEAD = timedelta(hours=12)
"""How long before a scheduled promotion its review starts: the interface check takes over half an
hour for each tool, and shares the machine with the merge queues."""
INTERFACE = "interface check"
"""The file a finding of the interface check names, as it is about none."""
HOLDS = ("high", "medium")
"""The severities of an interface problem that hold a tool back: all but a new accessibility note."""
FINDINGS_KEPT = 100
"""The most findings the release service takes with a review."""
RETRY_SECONDS = 600
"""How long a review that could not reach the model, or got no valid reply, waits to run again."""
SEVERITIES = ("critical", "high", "medium", "low")
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
LINE_NUMBER = re.compile(r"(?::\d+)+(?:-\d+)?$")
OWNER_APP = "The Openware app is the owner's own program, so it is not reviewed."
UNCHANGED = "Nothing in the tool's own files changed."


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


def promotion_ahead(schedule: dict[str, Any], now: datetime) -> str | None:
    """The next scheduled promotion when it is at most LEAD away, as text that names it, or None."""
    if not schedule.get("enabled"):
        return None
    hour = now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    while hour <= now + LEAD:
        if hour.hour in schedule.get("hours_utc", []):
            return hour.isoformat()
        hour += timedelta(hours=1)
    return None


@dataclass(frozen=True, slots=True)
class LastReview:
    """What the last review of a tool read up to, and what it found."""

    commit: str
    findings: list[dict[str, str]] = field(default_factory=list)

    @property
    def flagged(self) -> set[str]:
        """The files with a high or critical finding."""
        return {f["file"] for f in self.findings if f["severity"] in BLOCKING}


class LastReviews:
    """The last review of each tool, kept on disk so that a restart does not read everything again."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def _all(self) -> dict[str, Any]:
        try:
            found = json.loads(self.path.read_text())
        except (OSError, ValueError):
            return {}
        return found if isinstance(found, dict) else {}

    def get(self, tool: str) -> LastReview | None:
        try:
            kept = self._all()[tool]
            return LastReview(str(kept["commit"]), list(kept["findings"]))
        except (KeyError, TypeError):
            return None

    def keep(self, tool: str, review: dict[str, Any]) -> None:
        """Keeps a review, unless the change kept the model from answering: then not all of it was
        read, and the next review starts from where this one did."""
        if any(found["summary"] == BROKE_REVIEW for found in review["findings"]):
            return
        read = [found for found in review["findings"] if found["file"] != INTERFACE]
        kept = {"commit": review["commit"], "findings": read}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        write_atomic(self.path, json.dumps(self._all() | {tool: kept}))


@dataclass(frozen=True, slots=True)
class Reading:
    """What a review has to read: the diff, and how many files of the tool are in it."""

    diff: str
    files: set[str]


def _by_path(findings: list[dict[str, str]], files: set[str]) -> list[dict[str, str]]:
    """The findings with each file by its path in `files`. A model may write a path with a line
    number, or without its first folders."""

    def path(named: str) -> str:
        plain = LINE_NUMBER.sub("", named).removeprefix("./").removeprefix("/")
        meant = [p for p in files if p == plain] or [p for p in files if p.endswith(f"/{plain}")]
        return meant[0] if len(meant) == 1 else named

    return [found | {"file": path(found["file"])} for found in findings]


def _changed(repo: Path, start: str, end: str, paths: list[str]) -> set[str]:
    listed = run_git(repo, "diff", "--name-only", "--no-renames", "-z", start, end, "--", *paths)
    return {path for path in listed.split("\0") if path}


def _exists(repo: Path, commit: str) -> bool:
    try:
        run_git(repo, "cat-file", "-e", f"{commit}^{{commit}}")
    except GitError:
        return False
    return True


def to_read(
    repo: Path, commit: str, production: str, last: LastReview | None, paths: list[str]
) -> Reading:
    """The tool's changes since its last review, or since production without one.

    A file the last review flagged is read with all its changes since production, whatever changed
    in it since: a small edit elsewhere in the file must not make an old problem look settled. A
    finding that names no file of the tool could be about any, so then everything is read.
    """
    since_production = _changed(repo, production, commit, paths)
    if last is not None:
        last = replace(last, findings=_by_path(last.findings, since_production))
    if last is None or not _exists(repo, last.commit) or not last.flagged <= since_production:
        return Reading(run_git(repo, "diff", production, commit, "--", *paths), since_production)
    changed = _changed(repo, last.commit, commit, paths)
    if not changed:
        return Reading("", set())
    fresh = sorted(changed - last.flagged)
    diff = run_git(repo, "diff", last.commit, commit, "--", *fresh) if fresh else ""
    if last.flagged:
        diff += run_git(repo, "diff", production, commit, "--", *sorted(last.flagged))
    return Reading(diff, changed | last.flagged)


def verdict(
    coordinator: Coordinator,
    model: ModelConfig,
    staging: dict[str, Any],
    production: dict[str, Any] | None,
    last: LastReview | None = None,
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
    repo = coordinator.settings.repo
    paths = [f":(glob){path}" for path in project.paths]
    reading = to_read(repo, commit, before or EMPTY_TREE, last, paths)
    findings = [f for f in last.findings if f["file"] not in reading.files] if last else []
    note = UNCHANGED
    if reading.diff.strip():
        rubric = (coordinator.checkout(commit) / RUBRIC).read_text()
        review = review_change(direct_client(model), reading.diff, rubric, files_at(repo, commit))
        findings = _by_path(review.findings, reading.files) + findings
        note = f"{len(reading.files)} files read."
    findings = sorted(findings, key=lambda f: f["severity"] not in BLOCKING)[:FINDINGS_KEPT]
    severity = highest(findings)
    return (
        {"verdict": "held" if severity in BLOCKING else "passed"}
        | {"severity": severity, "findings": findings}
        | common
        | {"note": note}
    )


def with_interface(review: dict[str, Any], problems: list[Issue]) -> dict[str, Any]:
    """The review with what the whole interface check found. A problem production does not have
    holds the tool back."""
    found = [
        {"severity": p.severity, "file": INTERFACE, "summary": f"{p.kind}: {p.detail}"[:500]}
        for p in problems
    ]
    if not found:
        return review
    findings = sorted([*found, *review["findings"]], key=lambda f: SEVERITIES.index(f["severity"]))[
        :FINDINGS_KEPT
    ]
    holds = any(p.severity in HOLDS for p in problems)
    return review | {
        "verdict": "held" if holds else review["verdict"],
        "severity": findings[0]["severity"],
        "findings": findings,
    }


def _now() -> datetime:
    return datetime.now(UTC)


class StagingReviewWorker:
    def __init__(
        self,
        coordinator: Coordinator,
        api: ReleaseApi | None = None,
        clock: Callable[[], datetime] = _now,
    ) -> None:
        settings = coordinator.settings
        self.coordinator = coordinator
        self.api = api or (
            ReleaseApi(settings.release_api, settings.release_token)
            if settings.release_api and settings.release_token
            else None
        )
        self.clock = clock
        self.stopping = threading.Event()
        self.last = LastReviews(settings.work / "staging-reviews.json")
        self.promotion: str | None = None
        """The promotion `due` is for."""
        self.due: list[tuple[dict[str, Any], dict[str, Any] | None]] = []
        """The builds still to review for it, as staging had them when its hour began. Later builds
        wait for the next promotion, so that what is reviewed is one release and stays small."""
        self.failed: dict[tuple[str, str], float] = {}
        """When each (tool, build) last failed to get a review, so it waits RETRY_SECONDS."""
        self.warned = ""

    def _warn_once(self, message: str) -> None:
        if message != self.warned:
            log.warning("%s", message)
            self.warned = message

    def _take_up(self, state: dict[str, Any]) -> None:
        """Keeps reviews made elsewhere, and lists what is due when a promotion's hour begins."""
        for tool, review in (state.get("reviews") or {}).items():
            if review is not None and self.last.get(tool) is None:
                self.last.keep(tool, review)
        ahead = promotion_ahead(state["schedule"], self.clock())
        if ahead != self.promotion:
            self.promotion, self.due = ahead, waiting(state) if ahead else []

    def _interface(self, staging: dict[str, Any], production: dict[str, Any] | None) -> list[Issue]:
        """What the whole interface check finds on the staging build and not on production's."""
        coordinator, commit = self.coordinator, staging["commit"]
        app = staging["id"] == OPENWARE_APP_ID
        if app or staging["project"] not in coordinator.projects(commit):
            return []
        with coordinator.lanes(coordinator.main()).take() as lane:
            config = coordinator.harness("staging-interface", commit, cores=lane.cores)
            before = production["commit"] if production else None
            return interface_problems(config, staging["project"], before)

    def step(self) -> int:
        """Reviews what staging holds for the next promotion, once. Returns how many it sent."""
        if self.api is None:
            return 0
        self._take_up(self.api.state())
        if not self.due:
            return 0
        model = audit_model.load(self.coordinator.settings)
        if not model.configured:
            self._warn_once(f"No AI model is set; {len(self.due)} staging builds wait for a review")
            return 0
        self.warned = ""
        sent = 0
        for item in list(self.due):
            staging, production = item
            key = (staging["id"], staging["build"])
            if time.monotonic() - self.failed.get(key, -RETRY_SECONDS) < RETRY_SECONDS:
                continue
            last = self.last.get(staging["id"])
            try:
                found = verdict(self.coordinator, model, staging, production, last)
                self.last.keep(staging["id"], found)
                if found["verdict"] == "passed":
                    found = with_interface(found, self._interface(staging, production))
            except (HarnessError, ValueError, GitError, OSError) as error:
                self.failed[key] = time.monotonic()
                log.warning("The staging review of %s %s failed: %s", *key, error)
                continue
            self.api.review(staging["id"], staging["build"], found)
            self.failed.pop(key, None)
            self.due.remove(item)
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
