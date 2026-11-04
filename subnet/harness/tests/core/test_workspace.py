from pathlib import Path

import pytest
from conftest import Repo

from suite_harness.patch import parse_patch
from suite_harness.workspace import build_candidate
from suite_shared.errors import ErrorCode, HarnessError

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
