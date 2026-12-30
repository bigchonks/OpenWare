"""Benchmark runners against real containers. Run with `pytest -m docker`."""

import shutil
from pathlib import Path

import pytest

from e2e.practice import practice_root
from openware_harness.bench.runner import BenchmarkError, BenchSession, Measurement
from openware_harness.bench.session import HARNESS_PATH
from openware_harness.sandbox.docker import Container, Limits, Mount
from openware_harness.sandbox.image import ensure_image
from openware_harness.sandbox.source import harness_source
from openware_harness.sandbox.trees import Tree
from openware_shared.benchmark import Benchmark
from openware_shared.repo import find_root
from openware_shared.scoring import PerfSettings

pytestmark = pytest.mark.docker
PERF = PerfSettings(
    min_speedup=1.05,
    max_p_value=0.01,
    warmup_runs=1,
    measured_runs=10,
    regression_tolerance=0.05,
    inputs_per_benchmark=1,
)
COMMAND = Benchmark(
    path="tools/t/bench/work.yaml",
    runner="command",
    inputs_set=None,
    inputs_per_run=1,
    command=("bash", "work.sh"),
)


def tree(root: Path, name: str, script: str) -> Tree:
    tool = root / name / "tools/t"
    tool.mkdir(parents=True)
    (tool / "work.sh").write_text(script)
    (root / "deps").mkdir(exist_ok=True)
    return Tree(name, root / name, root / "deps", 64)


def session(root: Path, base: str, cand: str) -> tuple[Container, Tree, Tree]:
    trees = (tree(root, "base", base), tree(root, "cand", cand))
    mounts = [m for t in trees for m in t.mounts()]
    container = Container(
        ensure_image(find_root(Path(__file__))),
        Limits(512, 64, 1, 256),
        mounts=mounts,
        tmpfs=[t.tmpfs() for t in trees],
    )
    return container, *trees


def test_hyperfine_runner_measures_a_real_speedup(tmp_path: Path) -> None:
    container, base, cand = session(tmp_path, "sleep 0.2\n", "sleep 0.05\n")
    with container:
        for t in (base, cand):
            assert container.run(t.copy_script(), 60).ok
        found = BenchSession(container, "t", PERF, 600).run(COMMAND, [])
    assert len(found) == 1
    result = found[0].comparison
    # 0.2 s against 0.05 s, less the process start-up both sides pay
    assert 2.5 < result.ratio < 5 and result.p_value < 0.01


def test_a_command_that_fails_on_the_candidate_is_reported_as_the_candidate(tmp_path: Path) -> None:
    container, base, cand = session(tmp_path, "true\n", "exit 3\n")
    with container:
        for t in (base, cand):
            container.run(t.copy_script(), 60)
        with pytest.raises(BenchmarkError) as error:
            BenchSession(container, "t", PERF, 600).run(COMMAND, [])
    assert error.value.side == "candidate"


FUEL = Benchmark(
    path="tools/example/bench/adler32.yaml",
    runner="fuel",
    inputs_set=None,
    inputs_per_run=1,
    crate="example-core",
    bench="adler32",
)
CARGO_FILES = [
    "Cargo.toml",
    "Cargo.lock",
    "rust-toolchain.toml",
    ".cargo",
    "vendor",
    "tools/example/crates",
    "tools/example/bench",
]
ADLER = "tools/example/crates/example-core/src/adler32.rs"


def cargo_tree(root: Path, name: str, change: tuple[str, str] | None = None) -> Tree:
    """A copy of the example crate and its benchmark, with the root node_modules for wasm-opt."""
    repo = practice_root()
    for item in CARGO_FILES:
        source, target = repo / item, root / name / item
        if source.is_dir():
            shutil.copytree(source, target, ignore=shutil.ignore_patterns("pkg"))
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    if change is not None:
        source = root / name / ADLER
        source.write_text(source.read_text().replace(*change))
    return Tree(name, root / name, repo / "node_modules", 1536)


def fuel_run(tmp_path: Path, change: tuple[str, str] | None) -> list[Measurement]:
    base, cand = cargo_tree(tmp_path, "base"), cargo_tree(tmp_path, "cand", change)
    mounts = [m for t in (base, cand) for m in t.mounts()]
    mounts.append(Mount(harness_source(tmp_path / "cache"), "/harness"))
    image = ensure_image(find_root(Path(__file__)))
    with Container(
        image,
        Limits(4096, 1536, 2, 1024),
        mounts=mounts,
        tmpfs=[base.tmpfs(), cand.tmpfs()],
        env={"PYTHONPATH": HARNESS_PATH},
    ) as container:
        for t in (base, cand):
            assert container.run(t.copy_script(), 300).ok
        return BenchSession(container, "example", PERF, 1800).run(FUEL, [])


def test_fuel_counts_the_same_on_two_builds_of_the_same_code(tmp_path: Path) -> None:
    result = fuel_run(tmp_path, None)[0].comparison
    assert result.ratio == 1.0 and result.p_value == 1.0, result


def test_fuel_catches_a_slower_crate(tmp_path: Path) -> None:
    slower = ("            b += a;\n", "            b += a;\n            a %= MODULUS;\n")
    result = fuel_run(tmp_path, slower)[0].comparison
    assert result.ratio < 0.95 and result.p_value == 0.0, result


def test_fuel_rejects_a_crate_that_changes_the_result(tmp_path: Path) -> None:
    with pytest.raises(BenchmarkError, match="The output changed") as error:
        fuel_run(tmp_path, ("(b << 16) | a", "(b << 16) ^ a ^ 1"))
    assert error.value.side == "candidate"
