"""The simulated miners' recipes and how their changes are built. Runs without Docker."""

import json
import subprocess
from pathlib import Path

import pytest

from e2e.miners import GIT, LIBRARY, add_capabilities, build_change, recipe, register_panel
from e2e.scenario import ROOT
from suite_shared.spec import load_spec

ENTRY = (ROOT / "tools/pdf-toolkit/src/main.tsx").read_text()
RECIPES = sorted(p.parent.name for p in LIBRARY.glob("*/recipe.yaml"))


def test_registering_panels_keeps_imports_sorted_and_appends_elements() -> None:
    entry = register_panel(ENTRY, "split", "SplitPanel")
    entry = register_panel(entry, "merge", "MergePanel")
    entry = register_panel(entry, "merge", "MergePanel")
    assert "const suite = await connect();" in entry
    imports = [line for line in entry.splitlines() if "./features/" in line]
    assert imports == [
        'import { MergePanel } from "./features/merge/index.ts";',
        'import { SplitPanel } from "./features/split/index.ts";',
    ]
    assert entry.index("import { SplitPanel }") < entry.index('import "./main.css";')
    elements = [line.strip() for line in entry.splitlines() if "suite={suite}" in line]
    assert elements == ["<SplitPanel suite={suite} />", "<MergePanel suite={suite} />"]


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


def test_a_change_is_the_diff_against_main(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    tool = repo / "tools/pdf-toolkit"
    (tool / "src").mkdir(parents=True)
    (tool / "src/main.tsx").write_text(ENTRY)
    (tool / "tool.yaml").write_text((ROOT / "tools/pdf-toolkit/tool.yaml").read_text())
    for args in (["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "-m", "base"]):
        subprocess.run([*GIT, *args], cwd=repo, check=True)
    base = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=repo, capture_output=True, text=True, check=True
    ).stdout.strip()
    patch, manifest = build_change(repo, base, "split")
    assert manifest == {
        "project": "pdf-toolkit",
        "base_commit": base,
        "claims": recipe("split").claims,
    }
    assert "+++ b/tools/pdf-toolkit/src/features/split/state.ts" in patch
    assert "+++ b/tools/pdf-toolkit/tests/e2e/split/ranges.spec.ts" in patch
    assert '+import { SplitPanel } from "./features/split/index.ts";' in patch
    assert "+capabilities: [files.open, files.save, ui.theme]" in patch
