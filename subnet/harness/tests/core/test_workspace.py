import os
import subprocess
import time
from pathlib import Path

import pytest
from conftest import Repo

from openware_harness import workspace
from openware_harness.git import GitError
from openware_harness.merge import MergeRefusedError, branch_commit, push_merge
from openware_harness.patch import parse_patch
from openware_harness.sandbox import base
from openware_harness.workspace import build_candidate
from openware_shared.errors import ErrorCode, HarnessError

MAIN = "tools/pdf-toolkit/src/main.tsx"


def test_applies_on_main(repo: Repo, tmp_path: Path) -> None:
    base = repo.head()
    patch = repo.diff_of(lambda r: r.write("tools/pdf-toolkit/src/b.ts", "export const b = 2;\n"))
    candidate = build_candidate(repo.path, tmp_path / "work", base, base[:9], patch)
    assert parse_patch(candidate.diff).touched_paths == ["tools/pdf-toolkit/src/b.ts"]
    assert candidate.base_commit == base


def test_rebases_onto_a_newer_main(repo: Repo, tmp_path: Path) -> None:
    base = repo.head()
    patch = repo.diff_of(lambda r: r.write("tools/pdf-toolkit/src/b.ts", "export const b = 2;\n"))
    repo.write("README.md", "newer readme\n")
    main = repo.commit("newer")
    candidate = build_candidate(repo.path, tmp_path / "work", main, base, patch)
    assert (candidate.repo / "README.md").read_text() == "newer readme\n"
    assert parse_patch(candidate.diff).touched_paths == ["tools/pdf-toolkit/src/b.ts"]


def refused(repo: Repo, tmp_path: Path, patch: str) -> HarnessError:
    with pytest.raises(HarnessError) as error:
        build_candidate(repo.path, tmp_path / "work", repo.head(), repo.head(), patch)
    return error.value


def test_a_patch_of_copies_is_refused_before_git_writes_them(
    repo: Repo, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    copies = "".join(
        f"diff --git a/README.md b/c{n}\nsimilarity index 100%\ncopy from README.md\ncopy to c{n}\n"
        for n in range(3)
    )
    monkeypatch.setattr(workspace, "clone", lambda *_: pytest.fail("the repository was cloned"))
    assert refused(repo, tmp_path, copies).code is ErrorCode.MINER_PATCH_UNSAFE


@pytest.mark.parametrize(
    "name", ["crates/x b/tools/pdf-toolkit/x.test.ts", "src/trailing.ts ", "src/ü.ts"]
)
def test_a_file_whose_name_hides_it_from_the_gates_is_refused(
    repo: Repo, tmp_path: Path, name: str
) -> None:
    patch = repo.diff_of(lambda r: r.write(f"tools/pdf-toolkit/{name}", "export const b = 2;\n"))
    error = refused(repo, tmp_path, patch)
    assert error.code is ErrorCode.MINER_PATCH_UNSAFE and "file name" in error.message


def test_the_changed_files_are_the_ones_git_lists(repo: Repo, tmp_path: Path) -> None:
    def edit(r: Repo) -> None:
        r.write("tools/pdf-toolkit/src/b.ts", "export const b = 2;\n")
        (r.path / MAIN).unlink()

    patch = repo.diff_of(edit)
    candidate = build_candidate(repo.path, tmp_path / "work", repo.head(), repo.head(), patch)
    assert set(candidate.changed) == {MAIN, "tools/pdf-toolkit/src/b.ts"}
    assert set(parse_patch(candidate.diff).touched_paths) == set(candidate.changed)


def test_an_unsafe_name_is_not_pushed_even_if_the_gates_let_it_through(
    repo: Repo, tmp_path: Path
) -> None:
    head = repo.head()
    bare, clone = tmp_path / "main.git", tmp_path / "candidate"
    for args in (("--bare", str(repo.path), str(bare)), (str(repo.path), str(clone))):
        subprocess.run(["git", "clone", "-q", *args], check=True)
    changed = Repo(clone)
    changed.write("tools/pdf-toolkit/src/x b/tools/pdf-toolkit/src/y.ts", "export {};\n")
    changed.commit()
    with pytest.raises(MergeRefusedError, match="Unsafe file names"):
        push_merge(clone, bare, head, "merge", "a <a@a>")
    assert branch_commit(bare) == head


def test_reports_conflicts(repo: Repo, tmp_path: Path) -> None:
    base = repo.head()
    patch = repo.diff_of(lambda r: r.write(MAIN, "export const a = 2;\n"))
    repo.write(MAIN, "export const a = 3;\n")
    main = repo.commit("conflict")
    with pytest.raises(HarnessError) as error:
        build_candidate(repo.path, tmp_path / "work", main, base, patch)
    assert error.value.code is ErrorCode.MINER_REBASE_CONFLICT


def test_rejects_unknown_base(repo: Repo, tmp_path: Path) -> None:
    patch = repo.diff_of(lambda r: r.write("tools/pdf-toolkit/src/b.ts", "x\n"))
    with pytest.raises(HarnessError) as error:
        build_candidate(repo.path, tmp_path / "work", repo.head(), "deadbeef", patch)
    assert error.value.code is ErrorCode.MINER_BASE_UNKNOWN


def test_rejects_patches_that_do_not_apply(repo: Repo, tmp_path: Path) -> None:
    patch = repo.diff_of(lambda r: r.write(MAIN, "export const a = 2;\n")).replace("a = 1", "a = 9")
    with pytest.raises(HarnessError) as error:
        build_candidate(repo.path, tmp_path / "work", repo.head(), repo.head(), patch)
    assert error.value.code is ErrorCode.MINER_PATCH_INVALID


def test_leaves_the_source_repository_unchanged(repo: Repo, tmp_path: Path) -> None:
    head = repo.head()
    patch = repo.diff_of(lambda r: r.write("tools/pdf-toolkit/src/b.ts", "x\n"))
    build_candidate(repo.path, tmp_path / "work", head, head, patch)
    assert repo.head() == head
    assert not (repo.path / "tools/pdf-toolkit/src/b.ts").exists()


def test_a_git_error_carries_no_url_credentials() -> None:
    remote = "https://owner:s3cret@example.test/openware.git"
    error = GitError(
        ("push", "--quiet", remote, "refs/heads/main:refs/heads/main"),
        f"fatal: unable to access '{remote}/': Could not resolve host: example.test",
    )
    assert "s3cret" not in str(error) + error.message + error.output
    assert error.message.startswith("git push --quiet https://***@example.test/openware.git refs/")
    assert error.output.startswith(
        "fatal: unable to access 'https://***@example.test/openware.git/'"
    )
    unencoded = GitError(("fetch", "https://owner:s3@cret@example.test/openware.git"), "")
    assert unencoded.message.startswith("git fetch https://***@example.test/openware.git failed")


def test_a_carriage_return_in_a_file_stays_inside_its_line(repo: Repo, tmp_path: Path) -> None:
    base = repo.head()
    fake = "diff --git a/tools/pdf-toolkit/src/b.test.ts b/tools/pdf-toolkit/src/b.test.ts"
    content = f"// comment\r{fake}\r@@ -0,0 +1 @@\r+hidden\nexport const b = 2;\r\n"
    patch = (
        "diff --git a/tools/pdf-toolkit/src/b.ts b/tools/pdf-toolkit/src/b.ts\n"
        "new file mode 100644\n--- /dev/null\n+++ b/tools/pdf-toolkit/src/b.ts\n@@ -0,0 +1,2 @@\n"
        + "".join(f"+{line}\n" for line in content.split("\n")[:-1])
    )
    candidate = build_candidate(repo.path, tmp_path / "work", base, base, patch)
    assert (candidate.repo / "tools/pdf-toolkit/src/b.ts").read_bytes() == content.encode()
    parsed = parse_patch(candidate.diff)
    assert parsed.touched_paths == ["tools/pdf-toolkit/src/b.ts"]
    assert [line for _, line in parsed.files[0].added] == [
        f"// comment\r{fake}\r@@ -0,0 +1 @@\r+hidden",
        "export const b = 2;",
    ]


def test_the_bases_beyond_those_asked_for_last_go_when_a_new_one_is_cloned(
    repo: Repo, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(base, "BASES_KEPT", 1)
    cache = tmp_path / "cache"
    first = repo.head()
    repo.write("README.md", "second\n")
    second = repo.commit()
    repo.write("README.md", "third\n")
    third = repo.commit()

    def age(commit: str, hours: float) -> None:
        then = time.time() - hours * 3600
        os.utime(cache / "bases" / commit / base.USED, (then, then))

    for commit in (first, second):
        workspace = base.ensure_clone(repo.path, commit, cache)
        (workspace.directory / "ready.json").write_text('{"image": "i"}')
        (workspace.directory / "validation-pdf-toolkit.json").write_text("{}")
        (workspace.directory / "interface").mkdir()
        (workspace.directory / "interface/pdf-toolkit.json").write_text("{}")
    age(first, base.IN_USE_HOURS + 1)
    age(second, base.IN_USE_HOURS + 1)
    local = cache / "bases" / ("f" * 40) / "repo"
    local.mkdir(parents=True)
    os.utime(local.parent, (0, 0))

    with base.exclusive(cache / "bases" / second / "build.lock"):
        base.ensure_clone(repo.path, third, cache)
    left = sorted(path.name for path in (cache / "bases" / first).iterdir())
    assert left == ["build.lock", "clone.lock"], "its clone, build and results are gone"
    assert (cache / "bases" / second / "repo/README.md").is_file(), "a base being built stays"
    assert local.is_dir(), "a folder the sandbox did not clone is not its to remove"

    base.ensure_clone(repo.path, second, cache)
    assert base.prune_bases(cache, keep=third) == [], "a base asked for just now may be in use"
    again = base.ensure_clone(repo.path, first, cache)
    assert (again.repo / "README.md").read_text() == "readme\n", "a removed base is cloned again"

    unmarked = cache / "bases" / second / base.USED
    unmarked.unlink()
    assert base.prune_bases(cache, keep=third) == [] and unmarked.is_file(), (
        "a base from before uses were noted counts from now"
    )
    age(second, base.IN_USE_HOURS + 1)
    with monkeypatch.context() as patched:
        patched.setattr(base, "BASES_KEPT", 3)
        assert base.prune_bases(cache, keep=third) == [], "the bases asked for last stay"
    assert base.prune_bases(cache, keep=third) == [second]


def test_a_base_that_cannot_be_removed_is_left_and_fails_no_clone(
    repo: Repo, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(base, "BASES_KEPT", 1)
    cache = tmp_path / "cache"
    first = repo.head()
    repo.write("README.md", "second\n")
    second = repo.commit()
    repo.write("README.md", "third\n")
    third = repo.commit()
    for commit in (first, second):
        workspace = base.ensure_clone(repo.path, commit, cache)
        (workspace.directory / "ready.json").write_text('{"image": "i"}')
    then = time.time() - (base.IN_USE_HOURS + 1) * 3600
    for commit in (first, second):
        os.utime(cache / "bases" / commit / base.USED, (then, then))
    held = cache / "bases" / first
    unlink = Path.unlink

    def refuse(path: Path, missing_ok: bool = False) -> None:
        if path == held / "ready.json":
            raise PermissionError(13, "Permission denied", str(path))
        unlink(path, missing_ok=missing_ok)

    with monkeypatch.context() as patched:
        patched.setattr(Path, "unlink", refuse)
        base.ensure_clone(repo.path, third, cache)
    assert (held / base.CLONED).is_file() and (held / "repo/README.md").is_file(), (
        "the base is whole, for a later call to remove"
    )
    assert not (cache / "bases" / second / "repo").exists(), "the other base still goes"

    monkeypatch.setattr(base.shutil, "rmtree", lambda *_, **__: None)
    assert base.prune_bases(cache, keep=third) == [], "a clone still on disk is not removed"
