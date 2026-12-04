from pathlib import Path

from openware_harness.local.tree import candidate_tree


def test_candidate_trees_take_touched_paths_and_link_the_base_dependencies(tmp_path: Path) -> None:
    base, candidate = tmp_path / "base", tmp_path / "candidate"
    for root, text in ((base, "base"), (candidate, "candidate")):
        (root / "tools/t/src").mkdir(parents=True)
        (root / "tools/t/src/a.ts").write_text(text)
    (base / "tools/t/src/gone.ts").write_text("deleted by the candidate")
    (base / "vendor/crate").mkdir(parents=True)
    (base / "node_modules/.pnpm").mkdir(parents=True)
    (base / "node_modules/.pnpm-task-run-state-v1").mkdir()
    (base / "node_modules/.modules.yaml").write_text("x")

    tree = candidate_tree(
        base, candidate, ["tools/t/src/a.ts", "tools/t/src/gone.ts"], tmp_path / "tree"
    )

    assert (tree / "tools/t/src/a.ts").read_text() == "candidate"
    assert not (tree / "tools/t/src/gone.ts").exists()
    assert not (tree / "vendor").exists()
    modules = tree / "node_modules"
    assert modules.is_dir() and not modules.is_symlink()
    assert (modules / ".pnpm").resolve() == (base / "node_modules/.pnpm").resolve()
    assert sorted(p.name for p in modules.iterdir()) == [".modules.yaml", ".pnpm"]
    assert not (tree / "target").exists()


def test_candidate_trees_link_the_base_native_vendor(tmp_path: Path) -> None:
    base, candidate = tmp_path / "base", tmp_path / "candidate"
    for root in (base, candidate):
        (root / "tools/t/src").mkdir(parents=True)
        (root / "tools/t/src/main.rs").write_text("fn main() {}")
    (base / "node_modules").mkdir()
    (base / "target/native-vendor/egui").mkdir(parents=True)
    (base / "target/native/release").mkdir(parents=True)

    tree = candidate_tree(base, candidate, ["tools/t/src/main.rs"], tmp_path / "tree")

    vendor = tree / "target/native-vendor"
    assert vendor.is_symlink() and vendor.resolve() == (base / "target/native-vendor").resolve()
    assert sorted(p.name for p in (tree / "target").iterdir()) == ["native-vendor"]
