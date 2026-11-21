from dataclasses import dataclass

from suite_harness.globs import matches
from suite_harness.patch import Patch
from suite_shared.benchmark import Benchmark
from suite_shared.context import EvaluationContext
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.manifest import BugClaim, FeatureClaim, MaintenanceClaim, Manifest, PerfClaim
from suite_shared.projects import Project
from suite_shared.scoring import Scoring
from suite_shared.spec import Feature, Spec

DEPENDENCY_FILES = (
    "**/package.json",
    "**/Cargo.toml",
    "pnpm-lock.yaml",
    "Cargo.lock",
    "**/Cargo.lock",
    "pnpm-workspace.yaml",
    "vendor/**",
    ".cargo/**",
    "**/.cargo/**",
)

PROTECTED_FILES = (
    "structure.yaml",
    "structure-baseline.yaml",
    "biome.json",
    "clippy.toml",
    "deny.toml",
    "rust-toolchain.toml",
    "renovate.json",
    "turbo.json",
    "playwright.config.ts",
    "**/tsconfig*.json",
    "**/vite.config.ts",
    ".github/**",
    "apps/**",
    "services/**",
    "packages/**",
    "subnet/**",
    "product/**",
    "schemas/**",
    "scripts/**",
    "infra/**",
    "tests/**",
    "tools/*/bench/**",
)

GENERATED_FOLDERS = frozenset({"node_modules", "dist", "pkg", "target", "vendor", ".git", ".turbo"})
"""Folder names that hold installed or built files wherever they appear. The structure check and
the security scan skip them where the build tools put them, directly in a tool or a crate, and
installed packages are links into owner code. The names are kept for installed and built files at
any depth, so a submission may not touch a path below one. Nor may it submit a file of such a
name: the built base holds a folder where that file would go."""


@dataclass(frozen=True, slots=True)
class Scope:
    patterns: tuple[str, ...]

    def allows(self, path: str) -> bool:
        return matches(path, self.patterns)


def _feature_scope(tool: str, feature: Feature) -> list[str]:
    """Any of the tool's source, and the feature's own browser tests. Other features' tests stay
    as they are: main's tests are how the harness checks that a change loses nothing."""
    return [f"{tool}/tests/e2e/{feature.directory}/**", *_tool_source(tool)]


def _tool_source(tool: str) -> list[str]:
    return [
        f"{tool}/src/**",
        f"{tool}/locales/*.json",
        f"{tool}/tool.yaml",
        f"{tool}/crates/*/src/**",
    ]


def _features_of(claim: FeatureClaim, spec: Spec) -> list[Feature]:
    features = []
    for criterion in claim.criteria:
        feature = spec.feature_of(criterion)
        if feature is None:
            raise HarnessError(ErrorCode.MINER_CLAIM_INVALID, f"Unknown criterion {criterion}")
        features.append(feature)
    return features


@dataclass(frozen=True, slots=True)
class ClaimInputs:
    spec: Spec
    context: EvaluationContext
    benchmarks: dict[str, Benchmark]


def _bug_feature(claim: BugClaim, project: Project, inputs: ClaimInputs) -> Feature:
    bug = inputs.spec.bug(claim.bug)
    if bug is None:
        raise HarnessError(
            ErrorCode.MINER_CLAIM_INVALID, f"Bug {claim.bug} is not in the {project.id} spec"
        )
    if bug.id in inputs.context.fixed_bugs:
        raise HarnessError(ErrorCode.MINER_CLAIM_INVALID, f"Bug {claim.bug} is already fixed")
    feature = inputs.spec.feature(bug.feature)
    assert feature is not None, "load_spec checks every bug names a feature"
    return feature


def _perf_scope(claim: PerfClaim, project: Project, inputs: ClaimInputs) -> list[str]:
    tool = project.tool_dir
    if (
        not claim.benchmark.startswith(f"{tool}/")
        or inputs.spec.perf_target(claim.benchmark) is None
    ):
        raise HarnessError(
            ErrorCode.MINER_CLAIM_INVALID, f"{claim.benchmark} is not a perf target of {project.id}"
        )
    benchmark = inputs.benchmarks.get(claim.benchmark)
    if benchmark is None:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{claim.benchmark} does not exist on main")
    feature = inputs.spec.feature(benchmark.feature) if benchmark.feature else None
    return _feature_scope(tool, feature) if feature else _tool_source(tool)


def claim_scope(manifest: Manifest, project: Project, inputs: ClaimInputs) -> Scope:
    """The paths a submission may change, derived from what it claims."""
    tool = project.tool_dir
    patterns: list[str] = []
    for claim in manifest.claims:
        if isinstance(claim, FeatureClaim):
            for feature in _features_of(claim, inputs.spec):
                patterns += _feature_scope(tool, feature)
        elif isinstance(claim, BugClaim):
            patterns += _feature_scope(tool, _bug_feature(claim, project, inputs))
        elif isinstance(claim, PerfClaim):
            patterns += _perf_scope(claim, project, inputs)
        elif isinstance(claim, MaintenanceClaim):
            patterns.append(f"{tool}/**")
    return Scope(tuple(dict.fromkeys(patterns)))


def check_claims(manifest: Manifest, patch: Patch, scoring: Scoring) -> None:
    criteria = manifest.criteria
    if len(criteria) > scoring.claims.max_criteria:
        raise HarnessError(
            ErrorCode.MINER_CLAIM_INVALID,
            f"{len(criteria)} criteria claimed; the limit is {scoring.claims.max_criteria}",
        )
    if len(criteria) != len(set(criteria)):
        raise HarnessError(ErrorCode.MINER_CLAIM_INVALID, "A criterion is claimed twice")
    touched = set(patch.touched_paths)
    for test in manifest.tests:
        change = patch.file(test)
        if test not in touched or change is None or change.status == "deleted":
            raise HarnessError(
                ErrorCode.MINER_CLAIM_INVALID, f"Claimed test {test} is not added or changed"
            )


def check_scope(patch: Patch, project: Project, scope: Scope, scoring: Scoring) -> None:
    paths = patch.touched_paths
    dependency = [p for p in paths if matches(p, DEPENDENCY_FILES)]
    if dependency:
        raise HarnessError(
            ErrorCode.MINER_DEPENDENCY_CHANGE,
            f"{', '.join(dependency)}: dependencies are owner-managed. File a package request.",
        )
    generated = [p for p in paths if GENERATED_FOLDERS.intersection(p.split("/"))]
    if generated:
        raise HarnessError(
            ErrorCode.MINER_PROTECTED_FILE,
            f"{', '.join(generated)}: a path may not be, or lie in, a folder named "
            f"{', '.join(sorted(GENERATED_FOLDERS))}. Those names are kept for installed and "
            "built files. Keep source files out of them.",
        )
    protected = [p for p in paths if matches(p, PROTECTED_FILES)]
    if protected:
        raise HarnessError(ErrorCode.MINER_PROTECTED_FILE, f"Protected: {', '.join(protected)}")
    outside = [p for p in paths if not matches(p, project.paths)]
    if outside:
        raise HarnessError(
            ErrorCode.MINER_SCOPE, f"Outside project {project.id}: {', '.join(outside)}"
        )
    unclaimed = [p for p in paths if not scope.allows(p)]
    if unclaimed:
        raise HarnessError(
            ErrorCode.MINER_SCOPE,
            f"No claim covers {', '.join(unclaimed)}. Allowed: {', '.join(scope.patterns)}",
        )
