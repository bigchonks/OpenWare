import shutil
import subprocess
from pathlib import Path

import pytest

from devsim.tests.sim_fixture import GIT, git
from openware_devsim import gitrepo
from openware_devsim.settings import Settings
from openware_devsim.snapshot import PENDING, owner_update, retirable, secret_name, snapshot
from openware_devsim.store import Store
from openware_devsim.worker import Operations
from openware_shared.errors import ErrorCode, HarnessError


def source_tree(root: Path) -> Path:
    root.mkdir()
    files = {
        ".gitignore": ".env\nnode_modules/\n",
        ".env": "SECRET=1\n",
        ".env.local": "LOCAL=1\n",
        ".env.example": "SECRET=\n",
        "README.md": "readme\n",
        "docs/old.md": "old\n",
        "tools/demo/main.ts": "owner version\n",
        "tools/demo/package.json": '{"dependencies": {}}\n',
        "tools/demo/bench/old.yaml": "runner: command\n",
        "node_modules/x/index.js": "dependency\n",
    }
    for path, text in files.items():
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text(text)
    git(root, "init", "-q")
    git(root, "add", ".gitignore", "README.md", "docs/old.md", "tools/demo")
    git(root, "commit", "-qm", "source")
    return root


def committed(repo: Path, ref: str) -> set[str]:
    return set(git(repo, "ls-tree", "-r", "--name-only", ref).splitlines())


def test_ignored_files_and_env_names_never_leave(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    refused = snapshot(source, tmp_path / "work")
    assert refused == [".env.local"]
    assert committed(tmp_path / "work", "HEAD") == {
        ".gitignore",
        ".env.example",
        "README.md",
        "docs/old.md",
        "tools/demo/main.ts",
        "tools/demo/package.json",
        "tools/demo/bench/old.yaml",
    }
    assert (
        secret_name("a/.env.production")
        and not secret_name(".env.example")
        and not secret_name("env.ts")
    )


def test_owner_updates_leave_project_tool_directories_alone(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    snapshot(source, tmp_path / "work")
    repo = tmp_path / "repo.git"
    gitrepo.create(repo, tmp_path / "work", 1024)
    miner = tmp_path / "miner"
    subprocess.run([*GIT, "clone", "-q", "--branch", "staging", str(repo), str(miner)], check=True)
    (miner / "tools/demo/main.ts").write_text("merged miner version\n")
    git(miner, "commit", "-qam", "merged")
    git(miner, "push", "-q", "origin", "HEAD:staging")
    (source / "README.md").write_text("new readme\n")
    (source / "docs/old.md").unlink()
    (source / "tools/demo/main.ts").write_text("owner edit that must not land\n")
    staging = gitrepo.head(repo, "staging")
    commit = owner_update(source, repo, tmp_path / "scratch", ("tools/demo",))
    assert commit == git(repo, "rev-parse", PENDING)
    assert gitrepo.head(repo, "staging") == staging
    assert git(repo, "show", f"{commit}:README.md") == "new readme"
    assert git(repo, "show", f"{commit}:tools/demo/main.ts") == "merged miner version"
    assert "docs/old.md" not in committed(repo, commit)
    gitrepo.move_ref(repo, "refs/heads/staging", commit, staging)
    assert owner_update(source, repo, tmp_path / "scratch", ("tools/demo",)) is None


def test_owner_updates_bring_the_files_miners_may_not_change_in_a_tool(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    snapshot(source, tmp_path / "work")
    repo = tmp_path / "repo.git"
    gitrepo.create(repo, tmp_path / "work", 1024)
    (source / "tools/demo/package.json").write_text('{"dependencies": {"pdfjs-dist": "1"}}\n')
    (source / "tools/demo/bench/old.yaml").unlink()
    (source / "tools/demo/main.ts").write_text("owner edit that must not land\n")
    commit = owner_update(source, repo, tmp_path / "scratch", ("tools/demo",))
    assert commit is not None
    assert "pdfjs-dist" in git(repo, "show", f"{commit}:tools/demo/package.json")
    assert "tools/demo/bench/old.yaml" not in committed(repo, commit)
    assert git(repo, "show", f"{commit}:tools/demo/main.ts") == "owner version"


def test_an_owner_update_can_put_a_tool_directory_back_to_the_owners_copy(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    snapshot(source, tmp_path / "work")
    repo = tmp_path / "repo.git"
    gitrepo.create(repo, tmp_path / "work", 1024)
    miner = tmp_path / "miner"
    subprocess.run([*GIT, "clone", "-q", "--branch", "staging", str(repo), str(miner)], check=True)
    (miner / "tools/demo/main.ts").write_text("merged miner version\n")
    (miner / "tools/demo/feature.ts").write_text("merged feature\n")
    git(miner, "add", "-A")
    git(miner, "commit", "-qm", "merged")
    git(miner, "push", "-q", "origin", "HEAD:staging")
    (source / "README.md").write_text("new readme\n")
    commit = owner_update(source, repo, tmp_path / "scratch", ("tools/demo",), (), ("tools/demo",))
    assert commit is not None
    assert git(repo, "show", f"{commit}:tools/demo/main.ts") == "owner version"
    assert "tools/demo/feature.ts" not in committed(repo, commit)
    assert git(repo, "show", f"{commit}:README.md") == "new readme"
    assert "Reset to the owner's copy: tools/demo" in git(repo, "log", "-1", "--format=%B", commit)


def test_an_owner_update_deletes_an_app_the_owner_deleted(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    snapshot(source, tmp_path / "work")
    repo = tmp_path / "repo.git"
    gitrepo.create(repo, tmp_path / "work", 1024)
    miner = tmp_path / "miner"
    subprocess.run([*GIT, "clone", "-q", "--branch", "staging", str(repo), str(miner)], check=True)
    (miner / "tools/demo/feature.ts").write_text("merged feature\n")
    git(miner, "add", "-A")
    git(miner, "commit", "-qm", "merged")
    git(miner, "push", "-q", "origin", "HEAD:staging")
    shutil.rmtree(source / "tools/demo")
    commit = owner_update(source, repo, tmp_path / "scratch", ("tools/demo",))
    assert commit is not None
    assert not [path for path in committed(repo, commit) if path.startswith("tools/demo/")]


def test_owner_updates_retire_only_browser_tests_in_tool_directories(tmp_path: Path) -> None:
    source = source_tree(tmp_path / "source")
    test_file = "tools/demo/tests/e2e/merge/old.spec.ts"
    (source / test_file).parent.mkdir(parents=True)
    (source / test_file).write_text("test\n")
    git(source, "add", test_file)
    git(source, "commit", "-qm", "test")
    snapshot(source, tmp_path / "work")
    repo = tmp_path / "repo.git"
    gitrepo.create(repo, tmp_path / "work", 1024)
    retire = (test_file, "tools/demo/main.ts")
    commit = owner_update(source, repo, tmp_path / "scratch", ("tools/demo",), retire)
    assert commit is not None
    assert committed(repo, commit) == committed(repo, "staging") - {test_file}
    assert "Retired tests" in git(repo, "log", "-1", "--format=%B", commit)
    assert retirable(test_file, ("tools/demo",))
    assert not retirable("tools/demo/main.ts", ("tools/demo",))
    assert not retirable("tools/demo/tests/e2e/../../main.spec.ts", ("tools/demo",))


def test_a_refused_owner_update_leaves_staging_where_it_was(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ops = Operations(settings, Store(settings.db))
    staging = ops.staging_head()
    (settings.source / "README.md").write_text("owner edit\n")

    def broken(commit: str, build: bool = True) -> None:
        raise HarnessError(ErrorCode.VALIDATOR_BASE_BROKEN, "knip found unused code")

    monkeypatch.setattr(ops, "prepare", broken)
    ops.owner_update()
    assert ops.staging_head() == staging
    assert "refused: knip found unused code" in ops.update_problem
    assert not git(settings.repo, "for-each-ref", PENDING)
    monkeypatch.setattr(ops, "prepare", lambda commit, build=True: None)
    ops.owner_update()
    assert ops.staging_head() != staging and ops.update_problem == ""
    assert git(settings.repo, "show", "staging:README.md") == "owner edit"


def test_freezing_a_round_again_gives_the_refs_it_froze_the_first_time(settings: Settings) -> None:
    repo, commit = settings.repo, gitrepo.head(settings.repo, "staging")
    for ref in ("miners/a/pdf-toolkit", "miners/b/pdf-toolkit", "miners/a/slides"):
        git(repo, "update-ref", f"refs/heads/{ref}", commit)
    frozen = gitrepo.freeze(repo, 7, "pdf-toolkit")
    assert [(ref.miner, ref.project, ref.commit) for ref in frozen] == [
        ("a", "pdf-toolkit", commit),
        ("b", "pdf-toolkit", commit),
    ]
    assert [ref.project for ref in gitrepo.miner_refs(repo)] == ["slides"]
    assert gitrepo.freeze(repo, 7, "pdf-toolkit") == frozen, "as after a close that was cut short"
    assert gitrepo.freeze(repo, 8, "pdf-toolkit") == [], "another round has none of them"
    assert [ref.miner for ref in gitrepo.freeze(repo, 9)] == ["a"], "a round every project shared"
    assert gitrepo.is_ancestor(repo, commit, commit)
    assert not gitrepo.is_ancestor(repo, "f" * 40, commit)
