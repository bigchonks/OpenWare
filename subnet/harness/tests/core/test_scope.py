from pathlib import Path

import pytest

from openware_harness.gates.scope import Scope, check_scope
from openware_harness.patch import parse_patch
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import load_project
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

ROOT = find_root(Path(__file__))
PROJECT = load_project(ROOT, "pdf-toolkit")
SCORING = load_scoring(ROOT)
TOOL = "tools/pdf-toolkit"


def patch_for(*paths: str, lines: int = 1) -> str:
    body = "".join(f"+line {i}\n" for i in range(lines))
    return "".join(
        f"diff --git a/{p} b/{p}\nnew file mode 100644\n--- /dev/null\n+++ b/{p}\n@@ -0,0 +1,{lines} @@\n{body}"
        for p in paths
    )


def gate(text: str) -> None:
    check_scope(parse_patch(text), PROJECT, Scope((f"{TOOL}/**",)), SCORING)


def test_a_change_of_any_number_of_lines_is_in_scope() -> None:
    gate(patch_for(f"{TOOL}/src/shared/big.ts", lines=20_000))


def test_a_change_may_touch_anything_of_its_tool() -> None:
    gate(
        patch_for(
            f"{TOOL}/src/features/merge/logic/merge-pdfs.ts",
            f"{TOOL}/src/features/split/logic/split.ts",
            f"{TOOL}/crates/pdf-core/src/lib.rs",
            f"{TOOL}/tool.yaml",
            f"{TOOL}/tests/e2e/merge/merge.spec.ts",
            f"{TOOL}/tests/e2e/split/split.spec.ts",
            f"{TOOL}/src/app/toolbar.tsx",
            f"{TOOL}/src/main.tsx",
            f"{TOOL}/index.html",
        )
    )


@pytest.mark.parametrize(
    ("path", "code"),
    [
        ("tools/example/src/main.tsx", ErrorCode.MINER_SCOPE),
        ("packages/tool-sdk/src/index.ts", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/package.json", ErrorCode.MINER_DEPENDENCY_CHANGE),
        ("pnpm-lock.yaml", ErrorCode.MINER_DEPENDENCY_CHANGE),
        (f"{TOOL}/vite.config.ts", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/tsconfig.json", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/clippy.toml", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/crates/core/.clippy.toml", ErrorCode.MINER_PROTECTED_FILE),
        ("tools/clippy.toml", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/bench/merge.yaml", ErrorCode.MINER_PROTECTED_FILE),
        ("product/scoring.yaml", ErrorCode.MINER_PROTECTED_FILE),
        ("tests/validation/pdf-toolkit/merge.test.ts", ErrorCode.MINER_PROTECTED_FILE),
    ],
)
def test_rejects_paths_a_change_may_not_touch(path: str, code: ErrorCode) -> None:
    with pytest.raises(HarnessError) as error:
        gate(patch_for(f"{TOOL}/src/main.tsx", path))
    assert error.value.code is code


def test_a_narrower_scope_refuses_the_rest_of_the_tool() -> None:
    patch = parse_patch(patch_for(f"{TOOL}/src/main.tsx", f"{TOOL}/tool.yaml"))
    with pytest.raises(HarnessError, match="may not touch") as error:
        check_scope(patch, PROJECT, Scope((f"{TOOL}/src/**",)), SCORING)
    assert error.value.code is ErrorCode.MINER_SCOPE


@pytest.mark.parametrize(
    "path",
    [
        f"{TOOL}/node_modules/@openware/tool-build/node_modules/@openware/structure/src/cli.ts",
        f"{TOOL}/node_modules/@openware/tool-build/src/index.ts",
        f"{TOOL}/node_modules/@openware/e2e/src/index.ts",
        f"{TOOL}/dist/downloads.json",
        f"{TOOL}/dist/version.txt",
        f"{TOOL}/src/features/merge/dist/worker.ts",
        f"{TOOL}/src/node_modules/helper/index.ts",
        f"{TOOL}/src/shared/vendor/copied.ts",
        f"{TOOL}/crates/pdf-core/pkg/pdf_core.js",
        f"{TOOL}/crates/pdf-core/src/target/hidden.rs",
        f"{TOOL}/.turbo/cache.ts",
        f"{TOOL}/.git/config",
        f"{TOOL}/dist",
        f"{TOOL}/node_modules",
        f"{TOOL}/crates/pdf-core/target",
    ],
)
def test_no_change_touches_a_path_inside_an_installed_or_built_folder(path: str) -> None:
    with pytest.raises(HarnessError, match="kept for installed and built files") as error:
        gate(patch_for(path))
    assert error.value.code is ErrorCode.MINER_PROTECTED_FILE


def test_a_file_may_be_named_like_a_built_folder() -> None:
    gate(patch_for(f"{TOOL}/src/shared/dist.ts", f"{TOOL}/src/features/merge/logic/target.ts"))
