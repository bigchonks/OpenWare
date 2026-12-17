"""The commands of the local check, shared by the development sim's validator and its miners."""

from pathlib import Path

from openware_harness.gates.build import (
    OPENWARE,
    Command,
    Step,
    StepPaths,
    candidate_steps,
    native_build,
    native_headless,
    native_steps,
)
from openware_shared.devsim import load_devsim
from openware_shared.errors import ErrorCode
from openware_shared.projects import load_projects

PLAYWRIGHT = (
    "node",
    "node_modules/@playwright/test/cli.js",
    "test",
    "-c",
    "tests/harness/playwright.config.ts",
)
SERVER = ("node", "services/platform/src/local/server.ts")
METRICS = (*OPENWARE, "metrics", "--json")
REGISTRY = (*OPENWARE, "registry")

# The sim's full test adds the repository-wide checks of `pnpm check`, without the accounts tests,
# which start their own Postgres in Docker. One package's tests run at a time, so jsdom tests are not
# starved into Vitest's time limit on a small host.
REPOSITORY_STEPS = [
    Step("repo-lint", (("pnpm", "lint"),), ErrorCode.MINER_LINT, "checks"),
    Step("repo-typecheck", (("pnpm", "typecheck"),), ErrorCode.MINER_TYPECHECK, "checks"),
    Step(
        "repo-tests",
        (
            (
                "pnpm",
                "turbo",
                "run",
                "test",
                "--filter=!@openware/accounts",
                "--concurrency=1",
                "--output-logs=errors-only",
            ),
        ),
        ErrorCode.MINER_UNIT_TESTS,
        "unit_tests",
    ),
]


def step_paths(work: Path) -> StepPaths:
    return StepPaths(
        str(work / "changed.txt"), str(work / "metrics.json"), str(work / "vitest-cache")
    )


def local_steps(
    tool: str,
    crates: list[str],
    crates_changed: bool,
    paths: StepPaths,
    *,
    full: bool = False,
    native: bool = False,
) -> list[Step]:
    """The harness's candidate steps. The shell build is left out, except in the sim's full test:
    the shell is protected, so a candidate carries the base's build. The security scan runs in
    every check, so nothing that fails it reaches staging and then fails the full test. A native tool
    has its own steps, with no shell to build."""
    if native:
        return native_steps(tool, paths)
    return candidate_steps(tool, crates, crates_changed, paths, security=True, shell=full)


def static_jobs(jobs: int, *, native: bool) -> int:
    """How many of a project's static steps run at once. A native tool's run one at a time: its
    lint and its unit tests compile into one Cargo build directory, which Cargo locks, so side
    by side one would spend its own time limit waiting for the other."""
    return 1 if native else jobs


def install_command(store: Path | None, *, copy: bool = False) -> Command:
    """Installs from the lockfile, with the packages in `store`. With `copy`, the installed files
    are copies, not links to the store's own files, so a tree's dependencies can be made
    read-only without making the store's files so."""
    store_args = (f"--store-dir={store}",) if store else ()
    copy_args = ("--package-import-method=copy",) if copy else ()
    return ("pnpm", "install", "--frozen-lockfile", "--prefer-offline", *store_args, *copy_args)


def build_command(repo: Path, turbo_cache: Path | None, *, force: bool = False) -> Command:
    """Builds what the check serves: the shell and the sim's tools. Other tools are left out, so a
    miner needs no Rust toolchain for a project that has no crates."""
    projects = load_projects(repo)
    tools = (
        f"--filter=./{projects[name].tool_dir}"
        for name in load_devsim(repo).projects
        if not projects[name].native
    )
    cache_args = (f"--cache-dir={turbo_cache}",) if turbo_cache else ()
    force_args = ("--force",) if force else ()
    return (
        "pnpm",
        "turbo",
        "run",
        "build",
        "--filter=@openware/shell",
        *tools,
        "--output-logs=errors-only",
        "--env-mode=loose",
        *cache_args,
        *force_args,
    )


def native_projects(repo: Path, projects: tuple[str, ...] | None = None) -> list[str]:
    """The native tools among `projects`, by default the sim's. The turbo build leaves them out."""
    known = load_projects(repo)
    names = load_devsim(repo).projects if projects is None else projects
    return [name for name in names if name in known and known[name].native]


def native_build_commands(
    repo: Path, projects: tuple[str, ...] | None = None, *, release: bool = False
) -> list[Command]:
    """Builds the headless binaries of the native tools among `projects`, by default the sim's, or
    with `release` their release binaries for the interface check."""
    known = load_projects(repo)
    build = native_build if release else native_headless
    return [
        command
        for name in native_projects(repo, projects)
        for command in build(known[name].tool_dir.removeprefix("tools/"))
    ]


def serve_command(ports: tuple[int, int]) -> Command:
    return (*SERVER, "--shell-port", str(ports[0]), "--tools-port", str(ports[1]))
