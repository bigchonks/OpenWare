import os
import subprocess
import sys

import pytest
from similarity_samples import (
    CSS_ORIGINAL,
    CSS_UNRELATED,
    GRID_ORIGINAL,
    GRID_RENAMED,
    LABEL_LOOP,
    LABEL_REDUCE,
    PAGES_EDITED,
    PAGES_ORIGINAL,
    PAGES_RENAMED,
    PICKER_INDEPENDENT,
    RUST_ORIGINAL,
    RUST_RENAMED,
    added,
    prints,
)

from openware_harness.similarity.fingerprint import fingerprint, similarity
from openware_harness.similarity.tokens import IDENT, NUMBER, STRING, tokenize

FIXED_INPUT = "export const total = pages.filter((page) => page.rotation !== 0).length + 1;"
FIXED_HASHES = frozenset({589068380564364425, 718186087739774864, 877794726996526508})


def both_ways(path: str, first: str, second: str) -> tuple[float, float]:
    a, b = prints(path, first), prints(path, second)
    return similarity(a, b.hashes), similarity(b, a.hashes)


def kinds(path: str, text: str) -> list[str]:
    return [token.kind for token in tokenize(path, added(path, text)[path])]


@pytest.mark.parametrize(
    ("path", "original", "copy"),
    [
        ("src/features/organize/logic/pages.ts", PAGES_ORIGINAL, PAGES_RENAMED),
        ("src/features/organize/ui/page-grid.tsx", GRID_ORIGINAL, GRID_RENAMED),
        ("crates/pages/src/ranges.rs", RUST_ORIGINAL, RUST_RENAMED),
        (
            "src/features/organize/ui/page-grid.css",
            CSS_ORIGINAL,
            CSS_ORIGINAL.replace("page-grid", "sheet-board").replace("\n    ", " "),
        ),
    ],
)
def test_renamed_and_reformatted_copy_is_caught(path: str, original: str, copy: str) -> None:
    assert min(both_ways(path, original, copy)) >= 0.9


def test_copy_with_small_edits_is_caught() -> None:
    assert min(both_ways("src/pages.ts", PAGES_ORIGINAL, PAGES_EDITED)) > 0.9


@pytest.mark.parametrize(
    ("path", "first", "second"),
    [
        ("src/label.ts", LABEL_LOOP, LABEL_REDUCE),
        ("src/page-grid.tsx", GRID_ORIGINAL, PICKER_INDEPENDENT),
    ],
)
def test_independent_solutions_are_not_copies(path: str, first: str, second: str) -> None:
    assert max(both_ways(path, first, second)) < 0.5


@pytest.mark.parametrize(
    ("path", "first", "second"),
    [
        ("src/a.tsx", PAGES_ORIGINAL, GRID_ORIGINAL),
        ("src/a.ts", PAGES_ORIGINAL, LABEL_REDUCE),
        ("src/a.tsx", PICKER_INDEPENDENT, LABEL_LOOP),
        ("src/a.css", CSS_ORIGINAL, CSS_UNRELATED),
    ],
)
def test_unrelated_files_are_not_copies(path: str, first: str, second: str) -> None:
    assert max(both_ways(path, first, second)) < 0.5


def test_identifiers_literals_and_formatting_do_not_change_tokens() -> None:
    first = "const label = `Page ${index + 1}`;\nconst size = 1.5e3; // bytes\n"
    second = "let   name = 'x' /* note */\nlet n = 0x10\n"
    assert kinds("a.ts", first) == ["const", IDENT, "=", STRING, "const", IDENT, "=", NUMBER]
    assert kinds("a.ts", second) == ["let", IDENT, "=", STRING, "let", IDENT, "=", NUMBER]
    assert kinds("a.ts", "f(a, b,);") == kinds("a.ts", "f(\n  a,\n  b\n)")


def test_rust_lifetimes_and_chars() -> None:
    assert kinds("a.rs", "fn f<'a>(c: char) -> bool { c == '-' }") == [
        "fn", IDENT, "<", IDENT, ">", "(", IDENT, ":", IDENT, ")", "->", IDENT,
        "{", IDENT, "==", STRING, "}",
    ]  # fmt: skip


def test_imports_and_reexports_are_skipped() -> None:
    ts = (
        'import { For } from "solid-js";\n'
        "import {\n  createMemo,\n  Index,\n} from 'solid-js'\n"
        'import "./grid.css";\n'
        'export { PageGrid } from "./ui/page-grid.tsx";\n'
        'export * from "./logic.ts";\n'
    )
    rust = "use std::fmt;\npub use crate::pages::{parse, Range};\npub(crate) use super::x;\n"
    assert kinds("a.ts", ts) == []
    assert kinds("a.rs", rust) == []
    assert kinds("a.ts", "export function f() {}") != []
    assert kinds("a.ts", 'const m = await import("./m.ts");') != []


def test_import_and_brace_only_changes_do_not_count() -> None:
    patch = added("src/a.ts", 'import { For } from "solid-js";\nexport { x } from "./x.ts";\n')
    patch |= added("src/b.ts", "}\n  });\n{\n")
    patch |= added("src/c.rs", "use std::fmt;\n}\n")
    result = fingerprint(patch)
    assert result.lines == {}
    assert result.hashes == frozenset()
    assert similarity(result, frozenset({1, 2, 3})) == 0.0


def test_lone_braces_are_not_counted_but_keep_kgrams_whole() -> None:
    allman = PAGES_ORIGINAL.replace(") {\n", ")\n{\n")
    original, reformatted = prints("a.ts", PAGES_ORIGINAL), prints("a.ts", allman)
    assert len(reformatted.lines) == len(original.lines)
    assert similarity(reformatted, original.hashes) == 1.0


def test_empty_submission_scores_zero() -> None:
    assert similarity(fingerprint({}), frozenset({1})) == 0.0


def test_exclude_removes_code_already_on_main() -> None:
    main = prints("src/pages.ts", PAGES_ORIGINAL)
    patch = added("src/pages.ts", PAGES_ORIGINAL)
    patch |= added("src/label.ts", LABEL_LOOP)
    label_only = prints("src/label.ts", LABEL_LOOP)

    full = fingerprint(patch)
    trimmed = fingerprint(patch, exclude=main.hashes)

    assert similarity(full, main.hashes) > 0.5
    assert similarity(trimmed, main.hashes) == 0.0
    assert trimmed.hashes == full.hashes - main.hashes
    assert all(path == "src/label.ts" for path, _ in trimmed.lines)
    assert similarity(trimmed, label_only.hashes) == 1.0


def test_exclude_keeps_lines_with_other_fingerprints() -> None:
    patch = added("src/pages.ts", PAGES_ORIGINAL)
    full = fingerprint(patch)
    one = next(iter(sorted(full.hashes)))
    trimmed = fingerprint(patch, exclude=frozenset({one}))
    shared = [key for key, hashes in full.lines.items() if one in hashes and len(hashes) > 1]
    assert all(key in trimmed.lines for key in shared)
    assert one not in trimmed.hashes


def test_fingerprints_are_stable() -> None:
    assert fingerprint({"src/a.ts": [(1, FIXED_INPUT)]}).hashes == FIXED_HASHES


def test_fingerprints_are_stable_across_processes() -> None:
    script = (
        "from openware_harness.similarity.fingerprint import fingerprint\n"
        f"print(sorted(fingerprint({{'src/a.ts': [(1, {FIXED_INPUT!r})]}}).hashes))\n"
    )
    env = {**os.environ, "PYTHONHASHSEED": "12345"}
    out = subprocess.run(
        [sys.executable, "-c", script], capture_output=True, text=True, check=True, env=env
    )
    assert out.stdout.strip() == str(sorted(FIXED_HASHES))


def test_hashes_fit_a_json_integer() -> None:
    assert all(0 <= value < 2**63 for value in prints("a.ts", PAGES_ORIGINAL).hashes)
