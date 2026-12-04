import json
from pathlib import Path

from devsim.tests.sim_fixture import git
from openware_devsim import gitrepo
from openware_devsim.changes import VERSIONS_LISTED, ChangeLog
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_shared.spec import Bug, Criterion, Feature, Spec

TOOL = "tools/pdf-toolkit"
PROJECT = "pdf-toolkit"
TIMES = ("2026-11-14T10:00:00+00:00", "2026-11-14T11:00:00+00:00")


def feature(feature_id: str, summary: str) -> Feature:
    return Feature(feature_id, 1, "x", summary, (Criterion(f"{feature_id}.a", "g", "w", "t"),))


SPEC = Spec(
    PROJECT,
    (feature("pdf.merge", "Merge files"), feature("pdf.split", "Split a file")),
    (),
    bugs=(Bug("pdf.merge.bug-order", "pdf.merge", "high", "Merged pages keep their order", "g", "w", "t"),),
)  # fmt: skip


class Merges:
    """Puts merges on the sim's staging, each with the report of the submission that won."""

    def __init__(self, settings: Settings, store: Store, tmp_path: Path) -> None:
        self.settings, self.store, self.tmp = settings, store, tmp_path
        self.clone = tmp_path / "clone"
        git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), str(self.clone))
        self.round = store.open_round(PROJECT, gitrepo.head(settings.repo, "staging"), *TIMES)

    def commit(self, path: str) -> str:
        target = self.clone / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(f"{target.read_text() if target.is_file() else ''}x\n")
        git(self.clone, "add", "-A")
        git(self.clone, "commit", "-qm", "change")
        git(self.clone, "push", "-q", "origin", "HEAD:refs/heads/staging")
        return git(self.clone, "rev-parse", "HEAD")

    def merge(self, features: list[str], bugs: list[str], project: str = PROJECT) -> str:
        before = gitrepo.head(self.settings.repo, "staging")
        after = self.commit(f"tools/{project}/src/a.ts")
        submission = self.store.add_submission(self.round, "m", project, after, "t", TIMES[0])
        report = self.tmp / f"report-{submission}.json"
        score = {"features": [{"id": f} for f in features], "bugs": [{"id": b} for b in bugs]}
        report.write_text(json.dumps({"score": score}))
        self.store.update_submission(submission, report_path=str(report))
        self.store.add_merge(self.round, project, submission, before, after)
        return after


def test_each_merged_version_lists_what_it_added_and_fixed_in_the_specs_words(
    settings: Settings, tmp_path: Path
) -> None:
    store = Store(settings.db)
    merges = Merges(settings, store, tmp_path)
    log = ChangeLog(settings.repo, store, lambda _project: SPEC)
    start = gitrepo.head(settings.repo, "staging")
    assert log.changes(PROJECT, TOOL, (), start) == []

    first = merges.merge(["pdf.merge"], [])
    merges.merge(["pdf.split"], [], project="audio-editor")
    merges.commit("docs/a.md")
    merges.merge(["pdf.gone"], [])
    latest = merges.merge(["pdf.split"], ["pdf.merge.bug-order", "pdf.unknown"])

    found = log.changes(PROJECT, TOOL, (), latest)
    base = int(found[-1]["version"].rsplit(".", 1)[1])
    assert [(c["version"].rsplit(".", 1)[1], c["added"], c["fixed"]) for c in found] == [
        (str(base + 2), ["Split a file"], ["Merged pages keep their order"]),
        (str(base), ["Merge files"], []),
    ], "newest first; a merge whose features the spec no longer names is left out"
    assert all(change["date"] for change in found)
    assert log.changes(PROJECT, TOOL, (), first) == found[1:], "a commit lists what led to it"
    assert log.changes(PROJECT, TOOL, (), latest) is found, "read once for a commit"


def test_only_the_latest_versions_are_listed(settings: Settings, tmp_path: Path) -> None:
    store = Store(settings.db)
    merges = Merges(settings, store, tmp_path)
    for _ in range(VERSIONS_LISTED + 2):
        head = merges.merge(["pdf.merge"], [])
    found = ChangeLog(settings.repo, store, lambda _project: SPEC).changes(PROJECT, TOOL, (), head)
    numbers = [int(change["version"].rsplit(".", 1)[1]) for change in found]
    assert len(found) == VERSIONS_LISTED and numbers == sorted(numbers, reverse=True)
