"""The practice apps of the tests: the Example and the PDF toolkit, which are no products.

The apps are in `tests/example` and `tests/pdf-toolkit`, and what a product has besides is in
`tests/practice`. A test that needs them where a product's files are works on a copy of the
repository: `put_in_place` moves them there in a full copy, and `practice_root` gives a tree of
links for tests that only read.
"""

import atexit
import re
import shutil
import tempfile
from functools import cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
PROJECTS = "product/projects.yaml"
DEVSIM = "product/devsim.yaml"
PRACTICE = "tests/practice"
PLACES = {
    "tests/example": "tools/example",
    "tests/pdf-toolkit": "tools/pdf-toolkit",
    f"{PRACTICE}/spec.yaml": "product/spec/pdf-toolkit.yaml",
    f"{PRACTICE}/agents.json": "product/agents/pdf-toolkit.json",
    f"{PRACTICE}/fixtures": "product/fixtures/pdf-toolkit",
    f"{PRACTICE}/validation": "tests/validation/pdf-toolkit",
    f"{PRACTICE}/damaged.test.ts": "tests/damaged/pdf-toolkit.test.ts",
    f"{PRACTICE}/speed.test.ts": "tests/speed/pdf-toolkit.test.ts",
}
# What names a practice app by its place in the repository, with its name in a product's place.
MOVED_NAMES = {
    "pnpm-lock.yaml": (r"^  tests/(example|pdf-toolkit):$", r"  tools/\1:"),
    "pnpm-workspace.yaml": (r"^  - tests/(example|pdf-toolkit)\n", ""),
    "tests/speed/pdf-toolkit.test.ts": (r'"\./validation/', '"../validation/pdf-toolkit/'),
}


def place(path: str) -> str:
    """Where a file of the repository is once the practice apps are in place."""
    for here, there in PLACES.items():
        if path == here or path.startswith(f"{here}/"):
            return there + path[len(here) :]
    return path


def _projects(tree: Path) -> str:
    """The products and the practice apps as one list."""
    found = [
        yaml.safe_load((tree / path).read_text(encoding="utf-8"))["projects"]
        for path in (f"{PRACTICE}/projects.yaml", PROJECTS)
    ]
    return yaml.safe_dump({"projects": [*found[0], *found[1]]}, sort_keys=False)


def _devsim(tree: Path) -> str:
    """The dev sim's settings, with the PDF toolkit as the first of its projects."""
    settings = yaml.safe_load((tree / DEVSIM).read_text(encoding="utf-8"))
    settings["projects"].insert(0, "pdf-toolkit")
    return yaml.safe_dump(settings, sort_keys=False)


def put_in_place(tree: Path) -> None:
    """Moves the practice apps of a copy of the repository to where a product's files are."""
    texts = {PROJECTS: _projects(tree), DEVSIM: _devsim(tree)}
    for here, there in PLACES.items():
        if (tree / here).exists():
            (tree / there).parent.mkdir(parents=True, exist_ok=True)
            shutil.move(tree / here, tree / there)
    shutil.rmtree(tree / PRACTICE)
    for path, text in texts.items():
        (tree / path).write_text(text, encoding="utf-8")
    for path, (pattern, name) in MOVED_NAMES.items():
        file = tree / path
        if file.is_file():
            text = re.sub(pattern, name, file.read_text(encoding="utf-8"), flags=re.MULTILINE)
            file.write_text(text, encoding="utf-8")


@cache
def practice_root() -> Path:
    """A tree of links to the repository with the practice apps in place, to read and not to change."""
    tree = Path(tempfile.mkdtemp(prefix="openware-practice-"))
    atexit.register(shutil.rmtree, tree, ignore_errors=True)
    opened = {str(parent) for path in PLACES.values() for parent in Path(path).parents}

    def link(folder: Path) -> None:
        for entry in folder.iterdir():
            path = entry.relative_to(ROOT)
            if str(path) in {".git", PROJECTS, DEVSIM, PRACTICE, *PLACES}:
                continue
            if str(path) in opened:
                (tree / path).mkdir()
                link(entry)
            else:
                (tree / path).symlink_to(entry)

    link(ROOT)
    for here, there in PLACES.items():
        (tree / there).symlink_to(ROOT / here)
    (tree / PROJECTS).write_text(_projects(ROOT), encoding="utf-8")
    (tree / DEVSIM).write_text(_devsim(ROOT), encoding="utf-8")
    return tree
