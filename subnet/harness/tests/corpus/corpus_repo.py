"""Builds throwaway repositories from the working tree for the harness exit-criteria tests.

Main is the working tree with the workspace sample change applied, so the PDF toolkit has a
headless session and meets the workspace criteria. The example crate's checksum is made slow on
main and named a performance target, and the toolkit makes each saved file three times, so that a
change can be measurably faster.
"""

import shutil
import subprocess
from pathlib import Path

import yaml

from e2e.miners import apply_recipe, recipe
from e2e.practice import put_in_place

ROOT = Path(__file__).resolve().parents[4]
CORPUS = Path(__file__).resolve().parent
ADLER = "tools/example/crates/example-core/src/adler32.rs"
HEADLESS = "tools/pdf-toolkit/src/headless.ts"
BENCHMARK = "tools/example/bench/adler32.yaml"
GIT = [
    "git",
    "-c",
    "user.name=corpus",
    "-c",
    "user.email=corpus@localhost",
    "-c",
    "commit.gpgsign=false",
]
FAST_LOOP = """\
    for block in data.chunks(BLOCK) {
        for &byte in block {
            a += u32::from(byte);
            b += a;
        }
        a %= MODULUS;
        b %= MODULUS;
    }
"""
SLOW_LOOP = """\
    for &byte in data {
        a = (a + u32::from(byte)) % MODULUS;
        b = (b + a) % MODULUS;
    }
"""
BLOCK_CONSTANT = """\
// Largest block that cannot overflow the u32 sums before the modulo.
const BLOCK: usize = 5_552;
"""


def git(repo: Path, *args: str, stdin: str | None = None) -> str:
    result = subprocess.run(
        [*GIT, *args], cwd=repo, input=stdin, capture_output=True, text=True, check=True
    )
    return result.stdout


def working_tree_files() -> list[str]:
    output = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout  # fmt: skip
    return [path for path in output.split("\0") if path and (ROOT / path).is_file()]


def replace_in(path: Path, old: str, new: str) -> None:
    """Replaces the one place `old` stands in the file. A sample that moved fails here, not later
    as a verdict nobody expected."""
    text = path.read_text()
    assert text.count(old) == 1, f"{path} holds {old!r} {text.count(old)} times"
    path.write_text(text.replace(old, new))


def slow_checksum(tree: Path) -> None:
    replace_in(tree / ADLER, FAST_LOOP, SLOW_LOOP)
    replace_in(tree / ADLER, BLOCK_CONSTANT, "")


def _save(times: int) -> str:
    again = f"\t\t\tfor (let made = 1; made < {times}; made++) await toPdf(pages(), sources());\n"
    return "\t\tasync save() {\n" + (again if times > 1 else "")


def saving(tree: Path, before: int, after: int) -> None:
    """Has the PDF toolkit make the saved file `after` times instead of `before` times."""
    replace_in(tree / HEADLESS, _save(before), _save(after))


def fast_checksum(tree: Path) -> None:
    replace_in(tree / ADLER, SLOW_LOOP, FAST_LOOP)
    replace_in(
        tree / ADLER,
        "const MODULUS: u32 = 65_521;\n",
        f"const MODULUS: u32 = 65_521;\n{BLOCK_CONSTANT}",
    )


def build_repo(target: Path) -> tuple[Path, str]:
    """The working tree as one commit, then the corpus base as main. Returns (repo, main)."""
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    for path in working_tree_files():
        destination = target / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / path, destination)
    put_in_place(target)
    git(target, "init", "-q", "-b", "main")
    git(target, "add", "-A")
    git(target, "commit", "-q", "-m", "working tree")
    apply_recipe(target, recipe("workspace"))
    slow_checksum(target)
    saving(target, 1, 3)
    spec = {
        "project": "example",
        "features": [],
        "perf_targets": [{"benchmark": BENCHMARK, "usage_weight": 0.3}],
    }
    (target / "product/spec/example.yaml").write_text(yaml.safe_dump(spec, sort_keys=False))
    git(target, "add", "-A")
    git(target, "commit", "-q", "-m", "corpus base")
    return target, git(target, "rev-parse", "HEAD").strip()


def advance_main(repo: Path, message: str) -> str:
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", message)
    return git(repo, "rev-parse", "HEAD").strip()
