from pathlib import Path

from suite_harness.sandbox.trees import copy_tree, overlay

# Written per tree by pnpm, Vitest and other tools, so each candidate keeps its own.
OWN_STATE = frozenset({".pnpm-task-run-state-v1", ".vitest-cache", ".cache", ".vite"})


def link_dependencies(base: Path, tree: Path) -> None:
    """The root node_modules as a directory of links to the base's entries.

    pnpm refuses a node_modules that is itself a link, because it keeps task state there.
    """
    target = tree / "node_modules"
    target.mkdir()
    for entry in (base / "node_modules").iterdir():
        if entry.name not in OWN_STATE:
            (target / entry.name).symlink_to(entry, target_is_directory=entry.is_dir())


def candidate_tree(base: Path, candidate_repo: Path, touched: list[str], target: Path) -> Path:
    """A copy of the built base with the touched paths taken from the candidate.

    The root node_modules links to the base's entries, as the Docker harness mounts the base's,
    so unchanged tools stay built. Vendored crates come along only when crates change.
    """
    crates = any("/crates/" in path for path in touched)
    tree = copy_tree(base, target, frozenset() if crates else frozenset({"vendor"}))
    overlay(tree, candidate_repo, touched)
    link_dependencies(base, tree)
    return tree
