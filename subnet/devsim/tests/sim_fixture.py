import shutil
import subprocess
from pathlib import Path

import yaml

from suite_shared.repo import find_root

ROOT = find_root(Path(__file__))
GIT = [
    "git",
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@localhost",
    "-c",
    "commit.gpgsign=false",
]
SPEC = {
    "project": "pdf-toolkit",
    "interface": ["One editor for one document at a time."],
    "features": [
        {
            "id": "pdf.merge",
            "priority": 1,
            "directory": "merge",
            "summary": "Merge PDFs",
            "controls": [{"role": "region", "name": "Merge PDFs"}],
            "criteria": [
                {"id": "pdf.merge.output", "given": "g", "when": "w", "then": "t"},
                {"id": "pdf.merge.remove", "given": "g", "when": "w", "then": "t"},
            ],
        }
    ],
    "bugs": [
        {
            "id": "pdf.merge.bug-empty",
            "feature": "pdf.merge",
            "severity": "high",
            "summary": "s",
            "given": "g",
            "when": "w",
            "then": "t",
        }
    ],
}


def git(cwd: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=cwd, capture_output=True, text=True, check=True
    ).stdout.strip()


def owner_tree(target: Path) -> Path:
    """The owner files the sim reads, with a small spec so the tests do not follow spec edits."""
    for folder in ("product", "schemas"):
        shutil.copytree(ROOT / folder, target / folder)
    (target / "product/spec/pdf-toolkit.yaml").write_text(yaml.safe_dump(SPEC))
    (target / "tools/pdf-toolkit").mkdir(parents=True)
    (target / "tools/pdf-toolkit/tool.yaml").write_text("id: pdf-toolkit\n")
    return target
