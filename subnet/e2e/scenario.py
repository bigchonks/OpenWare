"""Test repositories and generated miner changes for the end-to-end tests.

The scripted loop uses a trimmed copy of the working tree: the owner's product and schema files and
the two tools. Its product files give the example tool a spec and half the emission, so rounds have
two projects, and the harness runs with scripted evidence, so no builds or browsers are needed.
The full loop uses the whole working tree, with real changes from `e2e/miners.py`.
"""

import hashlib
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import yaml

from suite_shared.repo import working_tree_files

ROOT = Path(__file__).resolve().parents[2]
KEEP = ("product/", "schemas/", "tools/pdf-toolkit/", "tools/example/")
KEEP_FILES = ("structure.yaml", "structure-baseline.yaml")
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

FAST_ROUNDS = {
    "round": {
        "length_seconds": 15,
        "max_length_seconds": 60,
        "reveal_grace_seconds": 30,
        "report_seconds": 60,
    },
    "carry_over": {"rounds": 6},
    "uploads": {
        "base_price_alpha": 0.01,
        "increase": 0.15,
        "half_life_minutes": 0.25,
        "max_blob_kb": 1024,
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
        if (p.startswith(KEEP) or p in KEEP_FILES) and not SKIP_PARTS & set(p.split("/"))
    ]


def _bare_from(work: Path, target: Path) -> tuple[Path, str]:
    git(work, "init", "-q", "-b", "main")
    git(work, "add", "-A")
    git(work, "commit", "-q", "-m", "scenario base")
    bare = target / "main.git"
    git(target, "clone", "-q", "--bare", str(work), str(bare))
    shutil.rmtree(work)
    return bare, git(bare, "rev-parse", "main").strip()


def build_full_repo(target: Path) -> tuple[Path, str]:
    """A bare repository with main holding the whole working tree, for the full harness.

    Only the round clock differs from the working tree: full evaluations take minutes.
    """
    if target.exists():
        shutil.rmtree(target)
    work = target / "work"
    for path in working_tree():
        destination = work / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, destination)
    (work / "product/rounds.yaml").write_text(yaml.safe_dump(FULL_ROUNDS, sort_keys=False))
    return _bare_from(work, target)


def _owner_files(work: Path) -> None:
    """The loop tests' product settings: half the emission, a spec for the example tool, which
    lists one bug, the PDF toolkit's spec without dependencies, since scripted miners deliver one
    feature at a time, and a fast round clock."""
    projects = yaml.safe_load((work / "product/projects.yaml").read_text())
    for project in projects["projects"]:
        project["emission_share"] = 0.5
    (work / "product/projects.yaml").write_text(yaml.safe_dump(projects, sort_keys=False))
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


def write_evidence(path: Path) -> Path:
    """Tests that a change adds fail on the base and pass on the candidate; agent runs pass."""
    path.write_text(json.dumps({"default_test": {"base": "failed", "candidate": "passed"}}))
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


def change_files(
    project: str,
    directory: str,
    criteria: list[str],
    seed: str,
    base: str,
    name: str | None = None,
    lines: int = 24,
    bug: str | None = None,
) -> tuple[dict[str, list[str]], dict[str, Any]]:
    """One logic file and its browser test, and the manifest claiming `criteria`, or fixing the
    spec bug `bug` with that test as its regression test. Returns (lines per path, manifest)."""
    stem = name or f"step{hashlib.sha256(seed.encode()).hexdigest()[:6]}"
    function = "compute" + "".join(part.capitalize() for part in stem.split("-"))
    logic = f"tools/{project}/src/features/{directory}/logic/{stem}.ts"
    test = f"tools/{project}/tests/e2e/{directory}/{stem}.spec.ts"
    code = [f"export function {function}(input: string): number {{", *_body(seed, lines), "}", ""]
    spec = [
        'import { expect, test } from "@playwright/test";',
        "",
        f'test("{stem}", async ({{ page }}) => {{',
        '\tawait page.goto("/");',
        f'\tawait expect(page.getByText("{stem}")).toBeVisible();',
        "});",
        "",
    ]
    manifest = {
        "project": project,
        "base_commit": base,
        "claims": [
            {"type": "bug", "bug": bug, "tests": [test]}
            if bug
            else {"type": "feature", "criteria": criteria, "tests": [test]}
        ],
    }
    return {logic: code, test: spec}, manifest


def change(
    project: str,
    directory: str,
    criteria: list[str],
    seed: str,
    base: str,
    name: str | None = None,
    lines: int = 24,
    bug: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """`change_files` as a patch."""
    files, manifest = change_files(project, directory, criteria, seed, base, name, lines, bug)
    return "".join(_new_file(path, body) for path, body in files.items()), manifest


def _new_file(path: str, lines: list[str]) -> str:
    content = lines[:-1] if lines and lines[-1] == "" else lines
    hunk = "".join(f"+{line}\n" for line in content)
    return (
        f"diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n"
        f"@@ -0,0 +1,{len(content)} @@\n{hunk}"
    )
