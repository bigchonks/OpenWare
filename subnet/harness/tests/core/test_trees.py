from pathlib import Path

from suite_harness.sandbox.trees import copy_tree, overlay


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
