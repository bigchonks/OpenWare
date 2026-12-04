import shutil
from pathlib import Path

from openware_harness.gates.build import SHELL_DIST
from openware_harness.sandbox.base import BaseWorkspace
from openware_harness.sandbox.trees import copy_tree

PLAYWRIGHT = "node_modules/.bin/playwright test -c tests/harness/playwright.config.ts"
ACCESSIBILITY_SPEC = "tests/harness/accessibility.spec.ts"


def serving_tree(
    base: BaseWorkspace,
    target: Path,
    artifacts: Path | None,
    files: dict[str, Path],
    cargo: bool = False,
) -> Path:
    """Main's tree with a candidate's build output and extra test files laid over it. The shell
    served is main's own build, unless the output holds one.

    Each tool's tool.yaml comes with its build, because the platform serves a tool's capabilities
    from it at runtime. Serving built tools needs no Rust, so the vendored crates stay out unless
    `cargo` asks for them; every container holds its tree in memory.
    """
    tree = copy_tree(base.repo, target, frozenset() if cargo else frozenset({"vendor"}))
    if artifacts is not None:
        for built in [*artifacts.glob("tools/*/dist"), *artifacts.glob(SHELL_DIST)]:
            destination = tree / built.relative_to(artifacts)
            shutil.rmtree(destination, ignore_errors=True)
            shutil.copytree(built, destination, symlinks=False)
        for manifest in artifacts.glob("tools/*/tool.yaml"):
            shutil.copyfile(manifest, tree / manifest.relative_to(artifacts))
    for path, source in files.items():
        (tree / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, tree / path)
    return tree
