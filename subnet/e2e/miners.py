"""Simulated miners for the full loop: real PDF toolkit changes, built against main as it is now.

Each recipe in `submissions/<name>/` holds the files a miner writes (`tool/`, laid out from the
tool's directory, so test runners never mistake them for the tool's own tests) and `recipe.yaml`: the claims, the panel to register in the tool's entry file and
the bridge capabilities the change needs. A change is the diff between main and main with the
recipe applied, so it stays valid whichever submissions merged before it.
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
IMPORT = re.compile(r'^import \{ \w+ \} from "\./features/([\w-]+)/index\.ts";$')
PANEL = re.compile(r"^\t+<\w+Panel suite=\{suite\} />$")
HEADING = re.compile(r"^\t+<h1>.*</h1>$")


@dataclass(frozen=True, slots=True)
class Recipe:
    name: str
    project: str
    claims: list[dict[str, Any]]
    panel: tuple[str, str] | None
    capabilities: list[str]

    @property
    def files(self) -> Path:
        return LIBRARY / self.name / "tool"

    @property
    def criteria(self) -> list[str]:
        return [c for claim in self.claims for c in claim.get("criteria", [])]


def recipe(name: str) -> Recipe:
    data = yaml.safe_load((LIBRARY / name / "recipe.yaml").read_text())
    panel = data.get("panel")
    return Recipe(
        name=name,
        project=data["project"],
        claims=data["claims"],
        panel=(panel["feature"], panel["component"]) if panel else None,
        capabilities=data.get("capabilities", []),
    )


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout


def register_panel(entry: str, feature: str, component: str) -> str:
    """Adds the feature's panel to a tool's main.tsx: its import, in sorted order, and its element
    after the last panel, or after the heading when there is none yet."""
    line = f'import {{ {component} }} from "./features/{feature}/index.ts";'
    if line in entry:
        return entry
    lines = entry.replace("\nawait connect();", "\nconst suite = await connect();").splitlines()
    later = [i for i, text in enumerate(lines) if (m := IMPORT.match(text)) and m[1] > feature]
    stylesheet = next(i for i, text in enumerate(lines) if text.startswith('import "./'))
    lines.insert(later[0] if later else stylesheet, line)
    anchor = max(i for i, text in enumerate(lines) if PANEL.match(text) or HEADING.match(text))
    indent = lines[anchor][: len(lines[anchor]) - len(lines[anchor].lstrip("\t"))]
    lines.insert(anchor + 1, f"{indent}<{component} suite={{suite}} />")
    return "\n".join(lines) + "\n"


def add_capabilities(manifest: str, capabilities: list[str]) -> str:
    data = yaml.safe_load(manifest)
    merged = sorted(set(data.get("capabilities", [])) | set(capabilities))
    return re.sub(
        r"^capabilities: .*$", f"capabilities: [{', '.join(merged)}]", manifest, flags=re.M
    )


def apply_recipe(tree: Path, item: Recipe) -> None:
    tool = tree / "tools" / item.project
    shutil.copytree(item.files, tool, dirs_exist_ok=True)
    if item.panel:
        entry = tool / "src/main.tsx"
        entry.write_text(register_panel(entry.read_text(), *item.panel))
    if item.capabilities:
        manifest = tool / "tool.yaml"
        manifest.write_text(add_capabilities(manifest.read_text(), item.capabilities))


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
    manifest = {"project": item.project, "base_commit": base, "claims": item.claims}
    return patch, manifest
