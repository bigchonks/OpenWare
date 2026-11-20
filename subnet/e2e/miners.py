"""Simulated miners for the full loop: real PDF toolkit changes, built against main as it is now.

Each recipe in `submissions/<name>/` holds the files a miner writes (`tool/`, laid out from the
tool's directory, so test runners never mistake them for the tool's own tests) and `recipe.yaml`:
the claims, the recipe it builds on, the parts it places in the tool's toolbar and the bridge
capabilities the change needs. A recipe that builds on another brings that recipe's files where
they are missing, so it applies to main alone and also on top of what merged before it. A change is
the diff between main and main with the recipe applied.
"""

import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

LIBRARY = Path(__file__).resolve().parent / "submissions"
GIT = ["git", "-c", "user.name=miner", "-c", "user.email=miner@localhost"]
TOOLBAR = "src/app/toolbar.tsx"
SESSION = "src/headless.ts"
COMMANDS_IMPORT = re.compile(r'^import \{ .*\} from "\./features/([\w-]+)/state\.ts";$')
FEATURES_LINE = re.compile(r"^const FEATURES: Commands\[\] = \[([\w, ]*)\];$")
FRAME_IMPORT = './app/frame.tsx"'
FEATURE_IMPORT = re.compile(r'^import \{ ([\w, ]+) \} from "\.\./features/([\w-]+)/index\.ts";$')
# Where each slot of the toolbar starts, and the tag that closes it.
SLOTS = {
    "file-menu": ('<Menu label="File"', "Menu"),
    "document-menu": ('<Menu label="Document"', "Menu"),
    "page-actions": ('<div class="toolbar__actions"', "div"),
}


@dataclass(frozen=True, slots=True)
class Part:
    slot: str
    feature: str
    component: str
    suite: bool = True
    """Whether the component takes the platform as its `suite` prop."""


@dataclass(frozen=True, slots=True)
class Recipe:
    name: str
    project: str
    claims: list[dict[str, Any]]
    builds_on: str | None
    parts: list[Part]
    capabilities: list[str]

    @property
    def files(self) -> Path:
        return LIBRARY / self.name / "tool"

    @property
    def criteria(self) -> list[str]:
        return [c for claim in self.claims for c in claim.get("criteria", [])]


def recipe(name: str) -> Recipe:
    data = yaml.safe_load((LIBRARY / name / "recipe.yaml").read_text())
    return Recipe(
        name=name,
        project=data["project"],
        claims=data["claims"],
        builds_on=data.get("builds_on"),
        parts=[Part(**part) for part in data.get("parts", [])],
        capabilities=data.get("capabilities", []),
    )


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout


def _add_import(lines: list[str], part: Part) -> None:
    """Imports the part's component from its feature, keeping the feature imports sorted."""
    for index, line in enumerate(lines):
        match = FEATURE_IMPORT.match(line)
        if match is None or match[2] != part.feature:
            continue
        names = sorted({*match[1].split(", "), part.component})
        lines[index] = (
            f'import {{ {", ".join(names)} }} from "../features/{part.feature}/index.ts";'
        )
        return
    later = [
        i
        for i, line in enumerate(lines)
        if (m := FEATURE_IMPORT.match(line)) and m[2] > part.feature
    ]
    local = next(i for i, line in enumerate(lines) if line.startswith("import { Menu }"))
    line = f'import {{ {part.component} }} from "../features/{part.feature}/index.ts";'
    lines.insert(later[0] if later else local, line)


def _add_element(lines: list[str], part: Part) -> None:
    """Puts the part's element last in its slot, opening the slot's tag if it is empty."""
    opening, tag = SLOTS[part.slot]
    start = next(i for i, line in enumerate(lines) if line.strip().startswith(opening))
    indent = lines[start][: len(lines[start]) - len(lines[start].lstrip("\t"))]
    attributes = " suite={props.suite}" if part.suite else ""
    element = f"{indent}\t<{part.component}{attributes} />"
    line = lines[start]
    if line.rstrip().endswith(f"></{tag}>"):
        head = line.rstrip()[: -len(f"</{tag}>")]
        lines[start : start + 1] = [head, element, f"{indent}</{tag}>"]
        return
    if line.rstrip().endswith("/>"):
        lines[start : start + 1] = [line.rstrip()[:-2].rstrip() + ">", element, f"{indent}</{tag}>"]
        return
    end = next(i for i in range(start + 1, len(lines)) if lines[i] == f"{indent}</{tag}>")
    lines.insert(end, element)


def place_parts(toolbar: str, parts: list[Part]) -> str:
    """Adds each part to the toolbar: its import and its element in its slot. Parts already in the
    toolbar are left as they are."""
    lines = toolbar.splitlines()
    for part in parts:
        if any(f"<{part.component} " in line or f"<{part.component}/>" in line for line in lines):
            continue
        _add_import(lines, part)
        _add_element(lines, part)
    return "\n".join(lines) + "\n"


def add_commands(session: str, features: list[str]) -> str:
    """Adds each feature's commands to the headless session: its import, in order, and its name
    in the list of features. Features already there are left as they are."""
    lines = session.splitlines()
    for feature in features:
        listed = next(i for i, line in enumerate(lines) if FEATURES_LINE.match(line))
        match = FEATURES_LINE.match(lines[listed])
        assert match is not None
        names = match[1].split(", ")
        if feature in names:
            continue
        lines[listed] = f"const FEATURES: Commands[] = [{', '.join(sorted([*names, feature]))}];"
        imports = [(i, m[1]) for i, line in enumerate(lines) if (m := COMMANDS_IMPORT.match(line))]
        later = [i for i, name in imports if name > feature]
        line = f'import {{ commands as {feature} }} from "./features/{feature}/state.ts";'
        lines.insert(later[0] if later else imports[-1][0] + 1, line)
    return "\n".join(lines) + "\n"


def _with_commands(files: Path) -> list[str]:
    """The features among a recipe's files whose state exports commands."""
    states = sorted(files.glob("src/features/*/state.ts"))
    return [state.parent.name for state in states if "export const commands" in state.read_text()]


def add_capabilities(manifest: str, capabilities: list[str]) -> str:
    data = yaml.safe_load(manifest)
    merged = sorted(set(data.get("capabilities", [])) | set(capabilities))
    return re.sub(
        r"^capabilities: .*$", f"capabilities: [{', '.join(merged)}]", manifest, flags=re.M
    )


def _bring_base(tool: Path, base: Recipe) -> None:
    """Copies the base recipe's files that the tool does not have yet. The entry file and its
    stylesheet are replaced while they do not mount the frame yet, as in the starter."""
    starter = FRAME_IMPORT not in (tool / "src/main.tsx").read_text()
    for source in base.files.rglob("*"):
        target = tool / source.relative_to(base.files)
        entry = target.parent == tool / "src" and target.name in ("main.tsx", "main.css")
        if source.is_file() and (not target.exists() or (entry and starter)):
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    _add_capabilities(tool, base.capabilities)


def _add_capabilities(tool: Path, capabilities: list[str]) -> None:
    if capabilities:
        manifest = tool / "tool.yaml"
        manifest.write_text(add_capabilities(manifest.read_text(), capabilities))


def apply_recipe(tree: Path, item: Recipe) -> None:
    tool = tree / "tools" / item.project
    if item.builds_on is not None:
        _bring_base(tool, recipe(item.builds_on))
    shutil.copytree(item.files, tool, dirs_exist_ok=True)
    if item.parts:
        toolbar = tool / TOOLBAR
        toolbar.write_text(place_parts(toolbar.read_text(), item.parts))
    session = tool / SESSION
    session.write_text(add_commands(session.read_text(), _with_commands(item.files)))
    _add_capabilities(tool, item.capabilities)


def claims_for(item: Recipe, patch: str) -> list[dict[str, Any]]:
    """The recipe's claims, after its base's claims when the change brings the base: a change that
    adds the workspace must claim it, or the scope gate refuses the workspace's files."""
    if item.builds_on is None:
        return item.claims
    base = recipe(item.builds_on)
    tests = [test for claim in base.claims for test in claim.get("tests", [])]
    brought = any(f"+++ b/{test}" in patch for test in tests)
    return [*base.claims, *item.claims] if brought else item.claims


def build_change(repo: str | Path, base: str, name: str) -> tuple[str, dict[str, Any]]:
    """The patch and manifest for recipe `name` on top of commit `base` of `repo`."""
    item = recipe(name)
    with tempfile.TemporaryDirectory(prefix="suite-miner-") as work:
        tree = Path(work) / "repo"
        _git(Path(work), "clone", "--quiet", "--no-checkout", str(repo), str(tree))
        _git(tree, "checkout", "--quiet", base)
        apply_recipe(tree, item)
        _git(tree, "add", "-A")
        patch = _git(tree, "diff", "--cached", "--no-color", "--no-ext-diff")
    manifest = {"project": item.project, "base_commit": base, "claims": claims_for(item, patch)}
    return patch, manifest
