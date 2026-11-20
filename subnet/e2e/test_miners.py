"""The simulated miners' recipes and how their changes are built. Runs without Docker."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from e2e.miners import (
    GIT,
    LIBRARY,
    Part,
    add_capabilities,
    apply_recipe,
    build_change,
    place_parts,
    recipe,
)
from e2e.scenario import ROOT
from suite_shared.spec import load_spec

STARTER = ROOT / "tools/pdf-toolkit"
TOOLBAR = (LIBRARY / "workspace/tool/src/app/toolbar.tsx").read_text()
RECIPES = sorted(p.parent.name for p in LIBRARY.glob("*/recipe.yaml"))
# The base the other recipes build on. A change that brings it claims it too.
BASE = "workspace"


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout.strip()


def test_parts_go_into_their_slots_with_sorted_imports() -> None:
    toolbar = place_parts(
        TOOLBAR,
        [
            Part("file-menu", "split", "ExtractMenuItem"),
            Part("document-menu", "reverse", "ReverseMenuItem", suite=False),
            Part("page-actions", "rotate", "RotateButtons", suite=False),
        ],
    )
    toolbar = place_parts(toolbar, [Part("file-menu", "merge", "AddPdfsMenuItem")])
    again = place_parts(toolbar, [Part("file-menu", "split", "ExtractMenuItem")])
    assert again == toolbar
    imports = [line for line in toolbar.splitlines() if "../features/" in line]
    assert imports == [
        'import { AddPdfsMenuItem } from "../features/merge/index.ts";',
        'import { ReverseMenuItem } from "../features/reverse/index.ts";',
        'import { RotateButtons } from "../features/rotate/index.ts";',
        'import { ExtractMenuItem } from "../features/split/index.ts";',
        'import { OpenMenuItem, SaveButton } from "../features/workspace/index.ts";',
    ]
    body = [line.strip() for line in toolbar.splitlines() if line.startswith("\t\t\t")]
    assert body == [
        '<Menu label="File">',
        "<OpenMenuItem suite={props.suite} />",
        "<ExtractMenuItem suite={props.suite} />",
        "<AddPdfsMenuItem suite={props.suite} />",
        "</Menu>",
        '<Menu label="Document">',
        "<ReverseMenuItem />",
        "</Menu>",
        '<div class="toolbar__actions">',
        "<RotateButtons />",
        "</div>",
        "<SaveButton suite={props.suite} />",
    ]


def test_capabilities_are_merged_and_sorted() -> None:
    manifest = "id: pdf-toolkit\nname: PDF toolkit\ncapabilities: [ui.theme]\n"
    assert add_capabilities(manifest, ["ui.toast", "files.open"]).endswith(
        "capabilities: [files.open, ui.theme, ui.toast]\n"
    )


@pytest.mark.parametrize("name", RECIPES)
def test_every_recipe_claims_real_criteria_with_tests_it_ships(name: str) -> None:
    item = recipe(name)
    spec = load_spec(ROOT, item.project)
    script = json.loads((LIBRARY.parent / "model-script.json").read_text())
    for claim in item.claims:
        for test in claim["tests"]:
            relative = Path(test).relative_to(f"tools/{item.project}")
            assert (item.files / relative).is_file(), test
    for criterion in item.criteria:
        assert spec.criterion(criterion) is not None, criterion
        assert criterion in script["criteria"], f"the stub model has no steps for {criterion}"
    assert item.builds_on in (None, BASE)


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """A repository whose PDF toolkit is the starter."""
    repo = tmp_path / "repo"
    tool = repo / "tools/pdf-toolkit"
    for name in ("src/main.tsx", "src/main.css", "tool.yaml"):
        (tool / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(STARTER / name, tool / name)
    git(repo, "init", "-q", "-b", "main")
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "starter")
    return repo


def test_a_recipe_on_the_starter_brings_its_base(repo: Path) -> None:
    patch, manifest = build_change(repo, git(repo, "rev-parse", "HEAD"), "split")
    assert manifest["claims"] == [*recipe(BASE).claims, *recipe("split").claims]
    for path in ("src/app/frame.tsx", "src/model/document.ts", "src/main.css"):
        assert f"+++ b/tools/pdf-toolkit/{path}" in patch, path
    assert "+++ b/tools/pdf-toolkit/src/features/split/ui/extract-menu-item.tsx" in patch
    assert '+import { Frame } from "./app/frame.tsx";' in patch
    assert "+\t\t\t\t<ExtractMenuItem suite={props.suite} />" in patch
    assert "+capabilities: [files.open, files.save, ui.theme]" in patch


def test_a_recipe_after_others_adds_only_its_own_part(repo: Path) -> None:
    for name in ("reverse", "rotate"):
        apply_recipe(repo, recipe(name))
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "reverse and rotate merged")
    patch, manifest = build_change(repo, git(repo, "rev-parse", "HEAD"), "split")
    assert manifest["claims"] == recipe("split").claims
    changed = sorted(
        line[len("+++ b/") :] for line in patch.splitlines() if line.startswith("+++ b/")
    )
    prefix = "tools/pdf-toolkit/"
    assert [path.removeprefix(prefix) for path in changed] == [
        "src/app/toolbar.tsx",
        "src/features/split/index.ts",
        "src/features/split/logic/extract-name.test.ts",
        "src/features/split/logic/extract-name.ts",
        "src/features/split/state.ts",
        "src/features/split/ui/extract-menu-item.tsx",
        "src/headless.ts",
        "tests/e2e/split/extract.spec.ts",
    ]
    assert '+import { commands as split } from "./features/split/state.ts";' in patch
    assert "+const FEATURES: Commands[] = [reverse, rotate, split, workspace];" in patch
    assert "-\t\t\t\t<ReverseMenuItem />" not in patch
