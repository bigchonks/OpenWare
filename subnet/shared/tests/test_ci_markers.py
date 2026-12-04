import re
import tomllib
from pathlib import Path

import yaml

from openware_shared.repo import find_root

ROOT = find_root(Path(__file__))


def excluded(expression: str) -> set[str]:
    return set(re.findall(r"\bnot (\w+)", expression))


def test_the_ci_run_leaves_out_every_marker_the_default_run_leaves_out() -> None:
    """A `-m` on the command line replaces the one in addopts, so a marker missing from CI's would
    start a suite on a runner that needs Docker, a chain or this machine."""
    settings = tomllib.loads((ROOT / "subnet/pyproject.toml").read_text(encoding="utf-8"))
    default = excluded(settings["tool"]["pytest"]["ini_options"]["addopts"])
    workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    runs = [
        step["run"]
        for step in workflow["jobs"]["subnet"]["steps"]
        if step.get("run", "").startswith("uv run pytest")
    ]
    assert default and len(runs) == 1
    assert default <= excluded(runs[0])
