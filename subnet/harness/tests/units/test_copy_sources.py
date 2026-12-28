"""Which files copy detection reads: every file with the tool's code, whatever it is called."""

import pytest

from openware_harness.pipeline import compared_source

TOOL = "tools/pdf-toolkit"


@pytest.mark.parametrize(
    "path",
    [
        "src/features/merge/state.ts",
        "src/features/tests/state.ts",
        "src/features/tests/ui/tests.tsx",
        "src/model/document.spec.ts",
        "src/app/frame.test/frame.tsx",
        "crates/tests/src/lib.rs",
    ],
)
def test_a_word_in_a_name_does_not_make_code_a_test(path: str) -> None:
    assert compared_source(f"{TOOL}/{path}")


@pytest.mark.parametrize(
    "path",
    [
        "src/features/merge/logic/join.test.ts",
        "src/app/frame.test.tsx",
        "tests/e2e/merge/merge.spec.ts",
        "bench/merge.rs",
        "src/main.css",
        "node_modules/x/index.ts",
        "crates/core/pkg/index.d.ts",
    ],
)
def test_tests_benchmarks_styles_and_built_files_are_left_out(path: str) -> None:
    assert not compared_source(f"{TOOL}/{path}")
