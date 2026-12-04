"""What changed in a tool's latest versions, for its release entry: the features each merge
completed and the bugs it fixed, in the spec's words."""

import json
import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from openware_devsim.store import Store
from openware_harness.git import run_git
from openware_releaser.version import tool_version
from openware_shared.spec import Spec

log = logging.getLogger("openware_devsim.changes")
VERSIONS_LISTED = 10
ITEMS_LISTED = 50
TEXT_LENGTH = 300
HISTORY_READ = 2000


def _scored(report_path: str | None) -> tuple[list[str], list[str]]:
    """The ids of the features a submission completed and of the bugs it fixed, from its report."""
    if not report_path or not Path(report_path).is_file():
        return [], []
    try:
        score = json.loads(Path(report_path).read_text(encoding="utf-8")).get("score") or {}
    except (OSError, ValueError):
        return [], []
    return (
        [str(item["id"]) for item in score.get("features", [])],
        [str(item["id"]) for item in score.get("bugs", [])],
    )


def _texts(summaries: Iterable[str | None]) -> list[str]:
    return [text[:TEXT_LENGTH] for text in summaries if text][:ITEMS_LISTED]


@dataclass(slots=True)
class ChangeLog:
    repo: Path
    store: Store
    spec: Callable[[str], Spec]
    """A project's current spec. An old commit's spec may no longer parse, so it is never read."""
    _known: dict[tuple[str, str], list[dict[str, Any]]] = field(default_factory=dict)

    def changes(
        self, project: str, tool_dir: str, inputs: Iterable[str], commit: str
    ) -> list[dict[str, Any]]:
        """The tool's latest versions up to `commit` that a merge made, newest first, each with
        the summaries of what it added and fixed. Summaries are the current spec's; a version
        whose merge completed nothing the spec still names is left out."""
        key = (tool_dir, commit)
        if key not in self._known:
            if len(self._known) > 200:
                self._known.clear()
            self._known[key] = self._read(project, tool_dir, tuple(inputs), commit)
        return self._known[key]

    def _read(
        self, project: str, tool_dir: str, inputs: tuple[str, ...], commit: str
    ) -> list[dict[str, Any]]:
        line = set(
            run_git(
                self.repo, "rev-list", "--first-parent", f"--max-count={HISTORY_READ}", commit
            ).split()
        )
        spec = self.spec(project)
        features = {feature.id: feature.summary for feature in spec.features}
        bugs = {bug.id: bug.summary for bug in spec.bugs}
        found: list[dict[str, Any]] = []
        for merge in self.store.project_merges(project):
            if len(found) == VERSIONS_LISTED:
                break
            if merge["staging_after"] not in line:
                continue
            completed, fixed = _scored(merge["report_path"])
            entry = {
                "version": tool_version(self.repo, merge["staging_after"], tool_dir, inputs),
                "date": merge["at"],
                "added": _texts(features.get(item) for item in completed),
                "fixed": _texts(bugs.get(item) for item in fixed),
            }
            if entry["added"] or entry["fixed"]:
                found.append(entry)
        return found
