from pathlib import Path

from openware_harness.gates.build import DOCKER_PATHS, candidate_steps
from openware_harness.local.commands import local_steps, step_paths

# What the Docker harness ran before the steps became argument lists, apart from Biome now running
# through `pnpm exec`.
BEFORE = {
    "lint": "pnpm exec biome check --vcs-enabled=false tools/pdf-toolkit",
    "structure": "node packages/structure/src/cli.ts check --changed .harness/changed.txt tools/pdf-toolkit",
    "imports": "node packages/structure/src/cli.ts check:deps tools/pdf-toolkit && node packages/structure/src/cli.ts check:policy",
    "unused-code": "node packages/structure/src/cli.ts check:knip tools/pdf-toolkit",
    "security": "node packages/structure/src/cli.ts check:security --changed .harness/changed.txt tools/pdf-toolkit",
    "metrics": "node packages/structure/src/cli.ts metrics --json pdf-toolkit > .harness/metrics.json",
    "typecheck": "pnpm --filter @tools/pdf-toolkit typecheck",
    "unit-tests": "pnpm --filter @tools/pdf-toolkit test --fsModuleCachePath=/tmp/vitest-cache",
    "build": "pnpm --filter @tools/pdf-toolkit build && pnpm --filter @openware/shell build",
}
RUST = {
    "wasm": "pnpm --filter @tools/t build:wasm",
    "rust-lint": "cargo clippy --offline -p a -p b --all-targets -- -D warnings && cargo fmt --check -p a -p b",
    "unit-tests": "pnpm --filter @tools/t test --fsModuleCachePath=/tmp/vitest-cache && cargo test --offline -p a -p b",
}


def test_docker_scripts_render_the_same_commands_as_before() -> None:
    steps = candidate_steps("pdf-toolkit", [], False, DOCKER_PATHS)
    assert {step.name: step.script for step in steps} == BEFORE
    assert [step.name for step in steps] == list(BEFORE)


def test_only_the_unit_tests_that_load_a_changed_file_run_when_the_change_is_known() -> None:
    related = ["tools/t/src/a.ts", "tools/t/src/a.css"]
    steps = candidate_steps("t", [], False, DOCKER_PATHS, related=related)
    unit = next(step for step in steps if step.name == "unit-tests")
    assert unit.script.startswith("pnpm --filter @tools/t exec vitest related --run")
    assert unit.script.endswith(" src/a.ts")


def test_rust_steps_appear_only_when_crates_change() -> None:
    changed = {s.name: s.script for s in candidate_steps("t", ["a", "b"], True, DOCKER_PATHS)}
    assert {name: changed[name] for name in RUST} == RUST
    unchanged = [s.name for s in candidate_steps("t", ["a", "b"], False, DOCKER_PATHS)]
    assert "wasm" not in unchanged and "rust-lint" not in unchanged


def test_local_steps_keep_security_and_leave_out_the_shell_build(tmp_path: Path) -> None:
    steps = local_steps("pdf-toolkit", [], False, step_paths(tmp_path))
    names = [step.name for step in steps]
    assert "security" in names
    build = next(step for step in steps if step.name == "build")
    assert build.commands == (("pnpm", "--filter", "@tools/pdf-toolkit", "build"),)
    metrics = next(step for step in steps if step.name == "metrics")
    assert metrics.stdout == str(tmp_path / "metrics.json")
    structure = next(step for step in steps if step.name == "structure")
    assert str(tmp_path / "changed.txt") in structure.commands[0]


def test_the_full_test_steps_keep_security_and_the_shell_build(tmp_path: Path) -> None:
    steps = local_steps("pdf-toolkit", [], False, step_paths(tmp_path), full=True)
    assert "security" in [step.name for step in steps]
    assert len(next(step for step in steps if step.name == "build").commands) == 2
