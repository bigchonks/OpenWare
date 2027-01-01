"""Test repositories and generated miner changes for the end-to-end tests.

The scripted loop uses a trimmed copy of the working tree: the owner's product and schema files and
the two practice apps (`practice.py`). Its product files give the example tool a spec and half the emission, so rounds have
two projects, and the harness runs with scripted evidence, so no builds or browsers are needed.
The full loop uses the whole working tree, with real changes from `e2e/miners.py`.
"""

import hashlib
import json
import os
import shutil
import subprocess
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import yaml

from e2e.practice import place, put_in_place
from openware_shared.repo import working_tree_files

ROOT = Path(__file__).resolve().parents[2]
KEEP = ("product/", "schemas/", "tools/pdf-toolkit/", "tools/example/")
KEEP_FILES = ("structure.yaml", "structure-baseline.yaml", "tests/practice/projects.yaml")
SKIP_PARTS = {"node_modules", "dist", "target", ".turbo", "pkg"}
GIT = [
    "git",
    "-c",
    "user.name=scenario",
    "-c",
    "user.email=scenario@localhost",
    "-c",
    "commit.gpgsign=false",
]

EXAMPLE_SPEC = {
    "project": "example",
    "features": [
        {
            "id": f"example.{name}",
            "priority": 1 + (number - 1) // 3,
            "directory": name,
            "summary": f"Example feature {name}",
            "criteria": [
                {
                    "id": f"example.{name}.{step}",
                    "given": "the example tool is open",
                    "when": f"the user runs {name} step {step}",
                    "then": f"the {name} {step} result is shown",
                }
                for step in ("one", "two", "three")
            ],
        }
        # Enough features for every miner to complete one each round through a 20-round loop.
        for number, name in enumerate(
            ["inspect", "account", "convert", "export", "history", "search"]
            + [f"area{n}" for n in range(7, 61)],
            1,
        )
    ],
    "bugs": [
        {
            "id": "example.convert.bug-empty-input",
            "feature": "example.convert",
            "severity": "high",
            "summary": "Converting an empty input shows no result",
            "given": "the example tool is open with an empty input",
            "when": "the user runs convert",
            "then": "an empty result is shown",
        }
    ],
}

ROUND_SECONDS = int(os.environ.get("OPENWARE_E2E_ROUND_SECONDS", "15"))

FAST_ROUNDS = {
    "round": {
        "length_seconds": ROUND_SECONDS,
        "max_length_seconds": 4 * ROUND_SECONDS,
        "reveal_grace_seconds": 30,
        "report_seconds": 60,
    },
    "carry_over": {"rounds": 6},
    "uploads": {
        "max_blob_kb": 1024,
        "projects_per_miner": 2,
        "miners_per_project": 30,
    },
}


FULL_ROUNDS = {
    "round": {
        "length_seconds": 60,
        "max_length_seconds": 480,
        "reveal_grace_seconds": 30,
        "report_seconds": 3600,
    },
    "carry_over": FAST_ROUNDS["carry_over"],
    "uploads": FAST_ROUNDS["uploads"],
}

OPERATIONS_ROUNDS = {
    "round": {
        "length_seconds": 45,
        "max_length_seconds": 180,
        "reveal_grace_seconds": 30,
        "report_seconds": 60,
    },
    "carry_over": FAST_ROUNDS["carry_over"],
    "uploads": FAST_ROUNDS["uploads"],
}


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=repo, capture_output=True, text=True, check=True
    ).stdout


def working_tree() -> list[str]:
    return working_tree_files(ROOT)


def _tracked() -> list[str]:
    return [
        p
        for p in working_tree()
        if (place(p).startswith(KEEP) or p in KEEP_FILES) and not SKIP_PARTS & set(p.split("/"))
    ]


def _bare_from(work: Path, target: Path) -> tuple[Path, str]:
    git(work, "init", "-q", "-b", "main")
    git(work, "add", "-A")
    git(work, "commit", "-q", "-m", "scenario base")
    bare = target / "main.git"
    git(target, "clone", "-q", "--bare", str(work), str(bare))
    shutil.rmtree(work)
    return bare, git(bare, "rev-parse", "main").strip()


def _pay(work: Path, shares: dict[str, float]) -> None:
    """Gives these projects of the scenario the emission, and the others none."""
    path = work / "product/projects.yaml"
    projects = yaml.safe_load(path.read_text())
    for project in projects["projects"]:
        project["emission_share"] = shares.get(project["id"], 0)
    path.write_text(yaml.safe_dump(projects, sort_keys=False))


def full_copy(work: Path) -> Path:
    """The whole working tree in `work`, with the practice apps in place."""
    for path in working_tree():
        destination = work / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, destination)
    put_in_place(work)
    return work


def build_full_repo(target: Path) -> tuple[Path, str]:
    """A bare repository with main holding the whole working tree, for the full harness.

    The round clock differs from the working tree, as full evaluations take minutes, and the PDF
    toolkit, which the simulated miners work on, has the whole emission.
    """
    if target.exists():
        shutil.rmtree(target)
    work = full_copy(target / "work")
    _pay(work, {"pdf-toolkit": 1})
    (work / "product/rounds.yaml").write_text(yaml.safe_dump(FULL_ROUNDS, sort_keys=False))
    return _bare_from(work, target)


def _owner_files(work: Path) -> None:
    """The loop tests' product settings: half the emission, a spec for the example tool, which
    lists one bug, the PDF toolkit's spec without dependencies, since scripted miners deliver one
    feature at a time, and a fast round clock."""
    _pay(work, {"pdf-toolkit": 0.5, "example": 0.5})
    pdf = work / "product/spec/pdf-toolkit.yaml"
    spec = yaml.safe_load(pdf.read_text())
    for feature in spec["features"]:
        feature.pop("depends_on", None)
    pdf.write_text(yaml.safe_dump(spec, sort_keys=False))
    (work / "product/spec/example.yaml").write_text(yaml.safe_dump(EXAMPLE_SPEC, sort_keys=False))
    (work / "product/rounds.yaml").write_text(yaml.safe_dump(FAST_ROUNDS, sort_keys=False))


def _copy(paths: list[str], work: Path) -> None:
    for path in paths:
        destination = work / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, destination)
    put_in_place(work)


def build_repo(target: Path) -> tuple[Path, str]:
    """A bare repository with main holding the trimmed tree. Returns (bare path, main commit)."""
    if target.exists():
        shutil.rmtree(target)
    work = target / "work"
    work.mkdir(parents=True)
    _copy(_tracked(), work)
    _owner_files(work)
    return _bare_from(work, target)


def build_operations_repo(target: Path) -> tuple[Path, str]:
    """A bare repository with main holding the whole working tree, as the public repository the
    guides clone, with the loop tests' product settings and rounds that outlast `miner submit`'s
    default margin."""
    if target.exists():
        shutil.rmtree(target)
    work = target / "work"
    work.mkdir(parents=True)
    _copy([p for p in working_tree() if not SKIP_PARTS & set(p.split("/"))], work)
    _owner_files(work)
    (work / "product/rounds.yaml").write_text(yaml.safe_dump(OPERATIONS_ROUNDS, sort_keys=False))
    return _bare_from(work, target)


def write_evidence(path: Path, failing: Sequence[str] = ()) -> Path:
    """The scripted harness's evidence file. A spec id passes on a tree that holds its
    `// meets:` marker, unless it is among `failing`."""
    path.write_text(json.dumps({"failing": list(failing)} if failing else {}))
    return path


# Each lexes as one token for copy detection, and each operand form has a different shape.
OPERATORS = ("+", "-", "*", "/", "%", "^", "|", "&", "**")
OPERANDS = ("{k}", "input.length", "({k})")


def _body(seed: str, lines: int) -> list[str]:
    """Distinct code per seed, so independent miners are not mistaken for copies of each other.
    Copy detection ignores names and numbers and compares 12-token windows, so each line chains
    operators and operand shapes chosen from the seed."""
    words = hashlib.sha256(seed.encode()).hexdigest()
    digest = hashlib.sha256(seed.encode()).digest()
    while len(digest) < 8 * lines:
        digest += hashlib.sha256(digest).digest()
    names = [f"v{words[i % 60 : i % 60 + 4]}{i}" for i in range(lines)]
    body = []
    for i, n in enumerate(names):
        picks = digest[8 * i : 8 * i + 8]
        operands = [
            OPERANDS[b // len(OPERATORS) % len(OPERANDS)].format(k=(i + j) % 9 + 1)
            for j, b in enumerate(picks)
        ]
        chain = operands[0] + "".join(
            f" {OPERATORS[b % len(OPERATORS)]} {operand}"
            for b, operand in zip(picks[1:], operands[1:], strict=True)
        )
        body.append(f"\tconst {n} = {chain};")
    return [*body, f"\treturn input.length + {' + '.join(names[:6])};"]


CLAIM = 0.3
"""What the test miners claim: less than any change they make is worth, as a claim that is not
true is punished. Tests of claims themselves name their own."""


def change_files(
    project: str,
    directory: str,
    meets: list[str],
    seed: str,
    base: str,
    name: str | None = None,
    lines: int = 24,
    winner_issue: str | None = None,
) -> tuple[dict[str, list[str]], dict[str, Any]]:
    """One logic file that meets the criteria and bugs in `meets`, as the scripted harness reads
    them: one `// meets: <id>` line each. With `winner_issue`, the file also asks the scripted
    winner check for an issue of that severity. Returns (lines per path, manifest)."""
    stem = name or f"step{hashlib.sha256(seed.encode()).hexdigest()[:6]}"
    function = "compute" + "".join(part.capitalize() for part in stem.split("-"))
    logic = f"tools/{project}/src/features/{directory}/logic/{stem}.ts"
    markers = [f"// meets: {item}" for item in meets]
    if winner_issue:
        markers.append(f"// winner-issue: {winner_issue}")
    code = [
        *markers,
        f"export function {function}(input: string): number {{",
        *_body(seed, lines),
        "}",
        "",
    ]
    return {logic: code}, {"project": project, "base_commit": base, "score": CLAIM}


def change(
    project: str,
    directory: str,
    meets: list[str],
    seed: str,
    base: str,
    name: str | None = None,
    lines: int = 24,
    winner_issue: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """`change_files` as a patch."""
    files, manifest = change_files(project, directory, meets, seed, base, name, lines, winner_issue)
    return "".join(_new_file(path, body) for path, body in files.items()), manifest


def _new_file(path: str, lines: list[str]) -> str:
    content = lines[:-1] if lines and lines[-1] == "" else lines
    hunk = "".join(f"+{line}\n" for line in content)
    return (
        f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n"
        f"@@ -0,0 +1,{len(content)} @@\n{hunk}"
    )
