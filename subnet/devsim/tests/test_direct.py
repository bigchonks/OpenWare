import sqlite3
import subprocess
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from devsim.tests.sim_fixture import GIT, served
from devsim.tests.sim_fixture import git as local_git
from devsim.tests.test_git_http import git
from openware_devsim import direct, gitrepo, pages
from openware_devsim.auth import issue_miner_token
from openware_devsim.direct import DirectMerger, direct_ref
from openware_devsim.githook import refusals
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations
from openware_shared.errors import ErrorCode, HarnessError

NOW = datetime(2026, 1, 1, tzinfo=UTC)
PDF = "pdf-toolkit"
REF = "refs/heads/direct/pc/pdf-toolkit"
HOOK = {
    "OPENWARE_DEVSIM_HTTP": "1",
    "OPENWARE_DEVSIM_MINER": "pc",
    "OPENWARE_DEVSIM_ROUNDS": "",
    "OPENWARE_DEVSIM_PROJECTS": "pdf-toolkit,audio-editor",
    "OPENWARE_DEVSIM_DIRECT": "1",
}
INFO = {"projects": [PDF], "git_url": "http://sim/git/repo.git"}


def line(ref: str) -> str:
    return f"{'0' * 40} {'1' * 40} {ref}"


def test_a_direct_miner_pushes_to_its_direct_ref_with_no_round_open() -> None:
    assert refusals([line(REF)], HOOK, NOW) == []
    refused = refusals([line(REF)], HOOK | {"OPENWARE_DEVSIM_DIRECT": "0"}, NOW)
    assert refused == [f"{REF}: the owner has not allowed pc direct merges"]
    assert refusals([line("refs/heads/direct/other/pdf-toolkit")], HOOK, NOW)
    assert refusals([line("refs/heads/direct/pc/unknown")], HOOK, NOW)
    # Its round ref still waits for a round.
    assert refusals([line("refs/heads/miners/pc/pdf-toolkit")], HOOK, NOW)


def test_a_newer_direct_push_takes_the_place_of_one_still_queued(tmp_path: Path) -> None:
    store = Store(tmp_path / "devsim.db")
    first = store.add_direct("pc", PDF, "a" * 40)
    assert first and store.add_direct("pc", PDF, "a" * 40) is None
    second = store.add_direct("pc", PDF, "b" * 40)
    other = store.add_direct("pc", "audio-editor", "c" * 40)
    assert store.direct(first)["status"] == "replaced"  # type: ignore[index,arg-type]
    assert [row["id"] for row in store.direct_merges(miner="pc", project=PDF)] == [second, first]
    assert store.next_direct()["id"] == second  # type: ignore[index]
    store.update_direct(second, status="refused")  # type: ignore[arg-type]
    assert store.next_direct()["id"] == other  # type: ignore[index]
    assert store.add_direct("pc", PDF, "b" * 40), "a refused commit can be pushed again"


def test_direct_is_off_until_the_owner_allows_it_and_ends_with_the_token(tmp_path: Path) -> None:
    store = Store(tmp_path / "devsim.db")
    issue_miner_token(store, "pc")
    assert not store.is_direct("pc") and not store.set_direct("nobody", True)
    assert store.set_direct("pc", True) and store.is_direct("pc")
    assert [m["direct"] for m in store.miners()] == [1]
    store.revoke_miner("pc")
    issue_miner_token(store, "pc")
    assert not store.is_direct("pc")


def test_a_database_from_before_direct_merges_gets_the_column(tmp_path: Path) -> None:
    path = tmp_path / "devsim.db"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE miners (name TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL UNIQUE,"
        " created_at TEXT NOT NULL, revoked_at TEXT)"
    )
    old.execute("INSERT INTO miners VALUES ('pc', 'hash', '2026-01-01T00:00:00+00:00', NULL)")
    old.commit()
    old.close()
    store = Store(path)
    assert not store.is_direct("pc") and store.set_direct("pc", True)


def test_a_direct_push_is_queued_over_http_and_hidden_from_other_miners(
    settings: Settings, tmp_path: Path
) -> None:
    with served(settings) as (serving, store):
        sim, url = serving.base_url, f"{serving.base_url}/git/repo.git"
        token, other = issue_miner_token(store, "pc"), issue_miner_token(store, "other")
        assert (
            git(tmp_path, token, "clone", "-q", "--branch", "staging", url, "clone").returncode == 0
        )
        clone = tmp_path / "clone"
        (clone / "tools/pdf-toolkit/change.ts").write_text("export const x = 1;\n")
        git(clone, token, "add", "-A")
        git(clone, token, "commit", "-qm", "change")
        commit = git(clone, token, "rev-parse", "HEAD").stdout.strip()
        refused = git(clone, token, "push", "origin", f"HEAD:{REF}")
        assert refused.returncode != 0 and "has not allowed pc direct merges" in refused.stderr
        headers = {"Authorization": f"Bearer {token}"}
        before = httpx.get(f"{sim}/api/rounds/current", headers=headers).json()
        assert before["direct"] is False and before["projects"][PDF]["direct"] is None

        store.set_direct("pc", True)
        pushed = git(clone, token, "push", "origin", f"HEAD:{REF}")
        assert pushed.returncode == 0, pushed.stderr
        assert [(r["miner"], r["project"], r["commit_sha"], r["status"]) for r in store.direct_merges()] == [
            ("pc", PDF, commit, "queued")
        ]  # fmt: skip
        assert (
            git(
                clone, token, "push", "origin", "HEAD:refs/heads/direct/other/pdf-toolkit"
            ).returncode
            != 0
        )
        assert "direct/" not in git(clone, other, "ls-remote", url).stdout
        assert "direct/" not in git(clone, token, "ls-remote", url).stdout

        current = httpx.get(f"{sim}/api/rounds/current", headers=headers).json()
        assert current["direct"] is True
        assert current["staging"] == gitrepo.head(settings.repo, "staging")
        assert current["projects"][PDF]["direct"] == {
            "ref": REF,
            "count": 1,
            "pending": True,
            "last": None,
        }
        assert httpx.get(f"{sim}/api/me", headers=headers).json()["direct"] is True
        listed = httpx.get(f"{sim}/api/direct", headers=headers).json()
        assert [(d["commit"], d["status"]) for d in listed] == [(commit, "queued")]


def test_the_owner_allows_and_stops_direct_merges_over_the_api(settings: Settings) -> None:
    with served(settings) as (serving, store):
        owner = {"Authorization": f"Bearer {settings.owner_token_file.read_text().strip()}"}
        added = httpx.post(
            f"{serving.base_url}/api/owner/miners",
            headers=owner,
            json={"name": "pc", "direct": True},
        )
        assert added.json()["direct"] is True and store.is_direct("pc")
        url = f"{serving.base_url}/api/owner/miners/pc/direct"
        assert httpx.post(url, headers=owner, json={"on": False}).json() == {
            "name": "pc",
            "direct": False,
        }
        assert not store.is_direct("pc")
        assert httpx.post(url, headers=owner, json={"on": "yes"}).status_code == 422
        missing = f"{serving.base_url}/api/owner/miners/nobody/direct"
        assert httpx.post(missing, headers=owner, json={"on": True}).status_code == 404
        miner = {"Authorization": f"Bearer {added.json()['token']}"}
        assert httpx.post(url, headers=miner, json={"on": True}).status_code == 403


class Sim:
    """A sim's repository with a miner's clone, and builds that pass unless told otherwise."""

    def __init__(self, settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.settings, self.store = settings, Store(settings.db)
        self.clone = tmp_path / "miner"
        local_git(tmp_path, "clone", "-q", "--branch", "staging", str(settings.repo), "miner")
        self.built: list[str] = []
        self.build_error: HarnessError | None = None
        self.headless: str | None = None
        self.stopping = False
        ops = Operations(settings, self.store)
        self.merger = DirectMerger(
            settings.repo, settings.cache, self.store, ops.config, lambda: self.stopping
        )
        monkeypatch.setattr(direct, "built_tree", self._built_tree)
        monkeypatch.setattr(direct, "not_built", lambda *_: self.headless)

    def _built_tree(self, repo: Path, commit: str, cache: Path, projects: tuple[str, ...]) -> Path:
        if self.build_error is not None:
            raise self.build_error
        self.built.append(commit)
        return cache / "bases" / commit / "repo"

    def staging(self) -> str:
        return gitrepo.head(self.settings.repo, "staging")

    def push(self, files: dict[str, str], project: str = PDF) -> dict[str, object]:
        """Commits `files` in the miner's clone, pushes the commit as the server's own git would
        receive it, and queues it."""
        for path, text in files.items():
            (self.clone / path).parent.mkdir(parents=True, exist_ok=True)
            (self.clone / path).write_text(text)
        local_git(self.clone, "add", "-A")
        local_git(self.clone, "commit", "-qm", "work")
        ref = direct_ref("pc", project)
        local_git(self.clone, "push", "-q", "--force", "origin", f"HEAD:{ref}")
        commit = local_git(self.clone, "rev-parse", "HEAD")
        queued = self.store.add_direct("pc", project, commit)
        assert queued is not None
        row = self.store.direct(queued)
        assert row is not None
        return row

    def run(self, row: dict[str, object]) -> dict[str, object]:
        self.merger.run(self.store.direct(int(row["id"])) or {})  # type: ignore[call-overload]
        found = self.store.direct(int(row["id"]))  # type: ignore[call-overload]
        assert found is not None
        return found

    def show(self, path: str) -> str:
        return local_git(self.settings.repo, "show", f"refs/heads/staging:{path}")

    def owner_commit(self, path: str, text: str) -> None:
        """Moves staging as an owner update or another project's merge does."""
        work = self.settings.data / "owner-work"
        subprocess.run([*GIT, "clone", "-q", str(self.settings.repo), str(work)], check=True)
        (work / path).parent.mkdir(parents=True, exist_ok=True)
        (work / path).write_text(text)
        local_git(work, "add", "-A")
        local_git(work, "commit", "-qm", "owner")
        local_git(work, "push", "-q", "origin", "HEAD:refs/heads/staging")
        subprocess.run(["rm", "-rf", str(work)], check=True)


@pytest.fixture
def sim(settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Sim:
    return Sim(settings, tmp_path, monkeypatch)


def test_a_direct_push_becomes_the_staging_head_once_it_builds(sim: Sim) -> None:
    before = sim.staging()
    row = sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"}))
    after = sim.staging()
    assert (row["status"], row["staging_before"], row["staging_after"]) == ("merged", before, after)
    assert sim.built == [after] and after != before
    assert sim.show("tools/pdf-toolkit/src/a.ts") == "export const a = 1;"
    assert gitrepo.subject(sim.settings.repo, after) == "Direct merge: pdf-toolkit from pc"
    assert gitrepo.direct_refs(sim.settings.repo) == [], "the ref is cleared for the next push"
    assert local_git(sim.settings.repo, "for-each-ref", "refs/devsim/direct") == ""


def test_later_pushes_go_on_from_the_miners_own_commits(sim: Sim) -> None:
    """The miner never fetches what its pushes became: each push holds the earlier ones, and only
    the work since the last merged one is applied, lines it rewrote included."""
    sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"}))
    first = sim.staging()
    row = sim.run(
        sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 2;\nexport const b = 3;\n"})
    )
    assert row["status"] == "merged", row["reason"]
    assert sim.show("tools/pdf-toolkit/src/a.ts") == "export const a = 2;\nexport const b = 3;"
    assert gitrepo.history(sim.settings.repo, sim.staging(), first) == [sim.staging(), first]


def test_a_direct_push_moves_onto_a_staging_head_that_moved_elsewhere(sim: Sim) -> None:
    sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"}))
    sim.owner_commit("docs/note.md", "A note\n")
    row = sim.run(sim.push({"tools/pdf-toolkit/src/b.ts": "export const b = 1;\n"}))
    assert row["status"] == "merged", row["reason"]
    assert sim.show("docs/note.md") == "A note" and sim.show("tools/pdf-toolkit/src/b.ts")


def test_a_direct_push_that_conflicts_with_staging_is_refused(sim: Sim) -> None:
    sim.owner_commit("tools/pdf-toolkit/src/a.ts", "export const a = 'owner';\n")
    before = sim.staging()
    row = sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 'miner';\n"}))
    assert row["status"] == "refused" and "does not apply on staging" in str(row["reason"])
    assert sim.staging() == before and sim.built == []


@pytest.mark.parametrize(
    ("path", "code"),
    [
        ("product/spec/pdf-toolkit.yaml", "MINER_PROTECTED_FILE"),
        ("tools/audio-editor/src/a.ts", "MINER_SCOPE"),
        ("tools/pdf-toolkit/package.json", "MINER_DEPENDENCY_CHANGE"),
    ],
)
def test_a_direct_push_keeps_to_its_projects_tool_directory(sim: Sim, path: str, code: str) -> None:
    before = sim.staging()
    row = sim.run(sim.push({path: "{}\n"}))
    assert row["status"] == "refused" and str(row["reason"]).startswith(code), row["reason"]
    assert sim.staging() == before and sim.built == []


def test_a_direct_push_that_does_not_build_is_refused_and_staging_stays(sim: Sim) -> None:
    before = sim.staging()
    sim.build_error = HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "pnpm build failed: TS2304")
    row = sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "broken\n"}))
    assert row["status"] == "refused" and "does not build" in str(row["reason"])
    assert "TS2304" in str(row["reason"]) and sim.staging() == before
    sim.build_error, sim.headless = None, "cargo build failed: E0425"
    native = sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "still broken\n"}))
    assert native["status"] == "refused" and "E0425" in str(native["reason"])
    assert sim.staging() == before


def test_a_build_this_server_could_not_run_is_tried_again_before_it_is_refused(sim: Sim) -> None:
    before = sim.staging()
    sim.build_error = HarnessError(ErrorCode.VALIDATOR_INTERNAL, "pnpm install was killed")
    pushed = sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"})
    again = sim.run(pushed)
    assert (again["status"], again["attempts"]) == ("queued", 1)
    refused = sim.run(pushed)
    assert refused["status"] == "refused" and "could not build" in str(refused["reason"])
    assert sim.staging() == before


def test_a_direct_push_cut_short_by_the_sims_stop_stays_queued(sim: Sim) -> None:
    sim.build_error = HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "killed by the stop")
    sim.stopping = True
    row = sim.run(sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"}))
    assert (row["status"], row["attempts"]) == ("queued", 0)
    sim.build_error, sim.stopping = None, False
    assert sim.run(row)["status"] == "merged"


def test_the_worker_merges_a_direct_push_before_other_work(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sim = Sim(settings, tmp_path, monkeypatch)
    ops = Operations(settings, sim.store)
    assert ops.direct_merge() is False
    sim.push({"tools/pdf-toolkit/src/a.ts": "export const a = 1;\n"})
    assert ops.direct_merge() is True
    assert sim.store.direct_merges()[0]["status"] == "merged"
    assert ops.queue_direct("pc") is False, "a merged push is not queued again"


def test_pages_show_direct_merges_and_the_owners_switch() -> None:
    row = {
        "id": 7, "miner": "pc", "project": PDF, "commit_sha": "a" * 40, "status": "refused",
        "pushed_at": "2026-01-01T12:00:00+00:00", "finished_at": "2026-01-01T12:05:00+00:00",
        "reason": "The push does not build. <b>TS2304</b>", "staging_before": "b" * 40,
        "staging_after": None, "attempts": 1,
    }  # fmt: skip
    index = pages.index_page(INFO, {PDF: None}, [], {}, pages.OWNER, [], None, [row])
    assert "<h2>Direct merges</h2>" in index and 'href="/direct/7"' in index
    assert "&lt;b&gt;TS2304&lt;/b&gt;" in index and "http-equiv" not in index
    assert "<h2>Direct merges</h2>" not in pages.index_page(
        INFO, {PDF: None}, [], {}, pages.OWNER, []
    )
    waiting = pages.index_page(
        INFO, {PDF: None}, [], {}, pages.OWNER, [], None, [row | {"status": "queued"}]
    )
    assert 'http-equiv="refresh"' in waiting
    detail = pages.direct_page(INFO, row, pages.OWNER)
    assert "<pre>The push does not build. &lt;b&gt;TS2304&lt;/b&gt;</pre>" in detail
    miners = [
        {"name": "pc", "created_at": "2026-01-01T00:00:00+00:00", "revoked_at": None, "direct": 0},
        {"name": "own", "created_at": "2026-01-01T00:00:00+00:00", "revoked_at": None, "direct": 1},
    ]
    owner = pages.owner_page(INFO, miners, [], {}, None, [])
    assert 'action="/owner/miners/pc/direct?on=1"' in owner
    assert 'action="/owner/miners/own/direct?on=0"' in owner
    assert "no round, no check and no winner check" in owner
