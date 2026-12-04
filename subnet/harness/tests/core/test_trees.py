import os
from pathlib import Path

import pytest

from openware_harness.sandbox.trees import copy_tree, overlay
from openware_shared.errors import ErrorCode, HarnessError


def test_copy_skips_build_output_only_at_the_root(tmp_path: Path) -> None:
    base = tmp_path / "base"
    for path in [
        "structure.yaml",
        "target/debug/x",
        "node_modules/a/index.js",
        "vendor/cc/src/target/llvm.rs",
        "tools/t/node_modules/b",
        ".git/HEAD",
        "tools/t/test-results/r",
    ]:
        (base / path).parent.mkdir(parents=True, exist_ok=True)
        (base / path).write_text("x")
    copy = copy_tree(base, tmp_path / "copy")
    assert (copy / "vendor/cc/src/target/llvm.rs").is_file()
    assert (copy / "tools/t/node_modules/b").is_file()
    assert not (copy / "target").exists() and not (copy / "node_modules").exists()
    assert not (copy / ".git").exists() and not (copy / "tools/t/test-results").exists()
    served = copy_tree(base, tmp_path / "served", frozenset({"vendor"}))
    assert not (served / "vendor").exists() and (served / "structure.yaml").is_file()


def test_overlay_copies_changed_files_and_deletes_removed_ones(tmp_path: Path) -> None:
    target, source = tmp_path / "target", tmp_path / "source"
    (target / "a").mkdir(parents=True)
    (target / "a/old.ts").write_text("old")
    (source / "a").mkdir(parents=True)
    (source / "a/new.ts").write_text("new")
    overlay(target, source, ["a/old.ts", "a/new.ts"])
    assert not (target / "a/old.ts").exists() and (target / "a/new.ts").read_text() == "new"


def workspace_with_installed_packages(root: Path) -> Path:
    """A base workspace as pnpm leaves it: a tool's packages are links to owner folders, and one
    of those folders links to another."""
    for path in ["packages/structure/src/cli.ts", "packages/tool-build/src/index.ts"]:
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text("owner")
    for owner, package in [("packages/tool-build", "structure"), ("tools/t", "tool-build")]:
        scope = root / owner / "node_modules/@openware"
        scope.mkdir(parents=True)
        (scope / package).symlink_to(
            os.path.relpath(root / "packages" / package, scope), target_is_directory=True
        )
    (root / "tools/t/node_modules/missing").symlink_to("../../../node_modules/missing")
    return root


@pytest.mark.parametrize(
    "path",
    [
        "tools/t/node_modules/@openware/tool-build/node_modules/@openware/structure/src/cli.ts",
        "tools/t/node_modules/@openware/tool-build/src/index.ts",
        "tools/t/node_modules/@openware/tool-build/src/added.ts",
        "tools/t/node_modules/@openware/tool-build",
        "tools/t/node_modules/missing/index.js",
    ],
)
def test_overlay_refuses_a_path_that_a_link_leads_out_of_its_folder(
    tmp_path: Path, path: str
) -> None:
    base = workspace_with_installed_packages(tmp_path / "base")
    target, source = copy_tree(base, tmp_path / "target"), tmp_path / "source"
    (source / path).parent.mkdir(parents=True)
    (source / path).write_text("submitted")
    with pytest.raises(HarnessError) as error:
        overlay(target, source, [path])
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE
    assert (target / "packages/structure/src/cli.ts").read_text() == "owner"
    assert (target / "packages/tool-build/src/index.ts").read_text() == "owner"
    assert not (target / "packages/tool-build/src/added.ts").exists()


def test_overlay_refuses_a_file_where_the_workspace_holds_a_folder(tmp_path: Path) -> None:
    target, source = tmp_path / "target", tmp_path / "source"
    (target / "tools/t/dist").mkdir(parents=True)
    (target / "tools/t/dist/index.html").write_text("built")
    (source / "tools/t").mkdir(parents=True)
    (source / "tools/t/dist").write_text("submitted")
    with pytest.raises(HarnessError, match="tools/t/dist is a folder") as error:
        overlay(target, source, ["tools/t/dist"])
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE
    assert (target / "tools/t/dist/index.html").read_text() == "built"


def test_overlay_does_not_delete_through_a_link(tmp_path: Path) -> None:
    base = workspace_with_installed_packages(tmp_path / "base")
    target = copy_tree(base, tmp_path / "target")
    with pytest.raises(HarnessError) as error:
        overlay(
            target, tmp_path / "source", ["tools/t/node_modules/@openware/tool-build/src/index.ts"]
        )
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE
    assert (target / "packages/tool-build/src/index.ts").is_file()
