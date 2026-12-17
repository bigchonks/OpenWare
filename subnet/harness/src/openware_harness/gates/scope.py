from dataclasses import dataclass

from openware_harness.globs import matches
from openware_harness.patch import Patch
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.projects import Project
from openware_shared.scoring import Scoring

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
    "**/clippy.toml",
    "**/.clippy.toml",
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
    beyond = [p for p in paths if not scope.allows(p)]
    if beyond:
        raise HarnessError(
            ErrorCode.MINER_SCOPE,
            f"A change may not touch {', '.join(beyond)}. Allowed: {', '.join(scope.patterns)}",
        )
