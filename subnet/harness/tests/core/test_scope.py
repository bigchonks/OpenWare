from datetime import UTC, datetime
from pathlib import Path

import pytest

from suite_harness.gates.scope import ClaimInputs, check_claims, check_scope, claim_scope
from suite_harness.patch import parse_patch
from suite_shared.benchmark import Benchmark
from suite_shared.context import EvaluationContext
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.manifest import BugClaim, FeatureClaim, MaintenanceClaim, Manifest, PerfClaim
from suite_shared.projects import load_project
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import Bug, PerfTarget, Spec, load_spec

ROOT = find_root(Path(__file__))
PROJECT = load_project(ROOT, "pdf-toolkit")
SCORING = load_scoring(ROOT)
TOOL = "tools/pdf-toolkit"
BENCH = f"{TOOL}/bench/merge.yaml"


def inputs() -> ClaimInputs:
    context = EvaluationContext(
        submission_id="s",
        coldkey="c",
        committed_at=datetime.now(UTC),
        fixed_bugs=frozenset({"pdf.split.bug-fixed"}),
    )
    benchmarks = {
        BENCH: Benchmark(
            path=BENCH,
            runner="playwright",
            inputs_set=None,
            inputs_per_run=1,
            feature="pdf.merge",
            flow="merge.spec.ts",
        )
    }
    loaded = load_spec(ROOT, "pdf-toolkit")
    bugs = tuple(
        Bug(
            bug_id,
            "pdf.split",
            "high",
            "Pages go missing",
            "a PDF",
            "the user splits",
            "pages stay",
        )
        for bug_id in ("pdf.split.bug-open", "pdf.split.bug-fixed")
    )
    spec = Spec(loaded.project, loaded.features, (PerfTarget(BENCH, 0.3),), bugs)
    return ClaimInputs(spec=spec, context=context, benchmarks=benchmarks)


def patch_for(*paths: str, lines: int = 1) -> str:
    body = "".join(f"+line {i}\n" for i in range(lines))
    return "".join(
        f"diff --git a/{p} b/{p}\nnew file mode 100644\n--- /dev/null\n+++ b/{p}\n@@ -0,0 +1,{lines} @@\n{body}"
        for p in paths
    )


def test_a_change_of_any_number_of_lines_is_in_scope() -> None:
    gate(manifest(MaintenanceClaim()), patch_for(f"{TOOL}/src/shared/big.ts", lines=20_000))


def manifest(*claims: object) -> Manifest:
    return Manifest(project="pdf-toolkit", base_commit="abcdef0", claims=claims)  # type: ignore[arg-type]


FEATURE = FeatureClaim(
    criteria=("pdf.merge.add",), tests=(f"{TOOL}/tests/e2e/merge/merge.spec.ts",)
)


def gate(m: Manifest, text: str) -> None:
    patch = parse_patch(text)
    check_claims(m, patch, SCORING)
    check_scope(patch, PROJECT, claim_scope(m, PROJECT, inputs()), SCORING)


def test_feature_claim_covers_its_tests_and_all_the_tool_source() -> None:
    gate(
        manifest(FEATURE),
        patch_for(
            f"{TOOL}/src/features/merge/logic/merge-pdfs.ts",
            f"{TOOL}/src/features/split/logic/split.ts",
            f"{TOOL}/crates/pdf-core/src/lib.rs",
            f"{TOOL}/tool.yaml",
            f"{TOOL}/tests/e2e/merge/merge.spec.ts",
            f"{TOOL}/src/shared/read-pdf.ts",
            f"{TOOL}/src/shared/ui/page-thumbnail.tsx",
            f"{TOOL}/src/app/toolbar.tsx",
            f"{TOOL}/src/model/document.ts",
            f"{TOOL}/src/main.tsx",
        ),
    )


@pytest.mark.parametrize(
    ("path", "code"),
    [
        (f"{TOOL}/tests/e2e/split/split.spec.ts", ErrorCode.MINER_SCOPE),
        (f"{TOOL}/index.html", ErrorCode.MINER_SCOPE),
        ("tools/example/src/main.tsx", ErrorCode.MINER_SCOPE),
        ("packages/tool-sdk/src/index.ts", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/package.json", ErrorCode.MINER_DEPENDENCY_CHANGE),
        ("pnpm-lock.yaml", ErrorCode.MINER_DEPENDENCY_CHANGE),
        (f"{TOOL}/vite.config.ts", ErrorCode.MINER_PROTECTED_FILE),
        (f"{TOOL}/bench/merge.yaml", ErrorCode.MINER_PROTECTED_FILE),
        ("product/scoring.yaml", ErrorCode.MINER_PROTECTED_FILE),
    ],
)
def test_rejects_paths_outside_the_claims(path: str, code: ErrorCode) -> None:
    with pytest.raises(HarnessError) as error:
        gate(manifest(FEATURE), patch_for(f"{TOOL}/tests/e2e/merge/merge.spec.ts", path))
    assert error.value.code is code


def test_bug_claim_covers_its_feature_tests_and_the_tool_source() -> None:
    claim = BugClaim(bug="pdf.split.bug-open", tests=(f"{TOOL}/tests/e2e/split/bug.spec.ts",))
    gate(
        manifest(claim),
        patch_for(f"{TOOL}/tests/e2e/split/bug.spec.ts", f"{TOOL}/src/features/merge/ui/x.tsx"),
    )
    with pytest.raises(HarnessError) as error:
        gate(manifest(claim), patch_for(*claim.tests, f"{TOOL}/tests/e2e/merge/merge.spec.ts"))
    assert error.value.code is ErrorCode.MINER_SCOPE


@pytest.mark.parametrize("bug", ["pdf.split.bug-fixed", "pdf.split.bug-unknown"])
def test_bug_claim_needs_an_open_spec_bug(bug: str) -> None:
    claim = BugClaim(bug=bug, tests=(f"{TOOL}/tests/e2e/split/a.spec.ts",))
    with pytest.raises(HarnessError) as error:
        gate(manifest(claim), patch_for(f"{TOOL}/tests/e2e/split/a.spec.ts"))
    assert error.value.code is ErrorCode.MINER_CLAIM_INVALID


def test_perf_claim_covers_the_benchmark_feature() -> None:
    gate(
        manifest(PerfClaim(benchmark=BENCH, claimed_speedup=1.5)),
        patch_for(f"{TOOL}/src/features/merge/logic/x.ts"),
    )
    with pytest.raises(HarnessError):
        gate(
            manifest(PerfClaim(benchmark=f"{TOOL}/bench/other.yaml", claimed_speedup=1.5)),
            patch_for(f"{TOOL}/src/shared/x.ts"),
        )


def test_maintenance_covers_the_tool_but_not_protected_files() -> None:
    gate(manifest(MaintenanceClaim()), patch_for(f"{TOOL}/src/features/split/logic/x.ts"))
    with pytest.raises(HarnessError):
        gate(manifest(MaintenanceClaim()), patch_for(f"{TOOL}/tsconfig.json"))


@pytest.mark.parametrize(
    "path",
    [
        f"{TOOL}/node_modules/@suite/tool-build/node_modules/@suite/structure/src/cli.ts",
        f"{TOOL}/node_modules/@suite/tool-build/src/index.ts",
        f"{TOOL}/node_modules/@suite/e2e/src/index.ts",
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
def test_no_claim_covers_a_path_inside_an_installed_or_built_folder(path: str) -> None:
    with pytest.raises(HarnessError, match="kept for installed and built files") as error:
        gate(manifest(MaintenanceClaim()), patch_for(path))
    assert error.value.code is ErrorCode.MINER_PROTECTED_FILE


def test_a_file_may_be_named_like_a_built_folder() -> None:
    gate(
        manifest(MaintenanceClaim()),
        patch_for(f"{TOOL}/src/shared/dist.ts", f"{TOOL}/src/features/merge/logic/target.ts"),
    )


def test_claim_rules() -> None:
    with pytest.raises(HarnessError, match="Unknown criterion"):
        gate(
            manifest(FeatureClaim(criteria=("pdf.merge.nope",), tests=FEATURE.tests)),
            patch_for(*FEATURE.tests),
        )
    with pytest.raises(HarnessError, match="not added or changed"):
        gate(manifest(FEATURE), patch_for(f"{TOOL}/src/features/merge/x.ts"))
    many = tuple(c.id for f in inputs().spec.features for c in f.criteria)[:11]
    with pytest.raises(HarnessError, match="limit is 10"):
        gate(manifest(FeatureClaim(criteria=many, tests=FEATURE.tests)), patch_for(*FEATURE.tests))
