"""Benchmark runners against real containers. Run with `pytest -m docker`."""

import shutil
from pathlib import Path

import pytest

from suite_harness.bench.runner import BenchmarkError, BenchSession
from suite_harness.sandbox.docker import Container, Limits
from suite_harness.sandbox.image import ensure_image
from suite_harness.sandbox.trees import Tree
from suite_shared.benchmark import Benchmark
from suite_shared.repo import find_root
from suite_shared.scoring import PerfSettings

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


CRITERION = Benchmark(
    path="tools/example/bench/adler32.yaml",
    runner="criterion",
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


def cargo_tree(root: Path, name: str) -> Tree:
    repo = find_root(Path(__file__))
    for item in CARGO_FILES:
        source, target = repo / item, root / name / item
        if source.is_dir():
            shutil.copytree(source, target, ignore=shutil.ignore_patterns("pkg"))
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    (root / "deps").mkdir(exist_ok=True)
    return Tree(name, root / name, root / "deps", 1536)


def test_criterion_runner_catches_a_slower_crate(tmp_path: Path) -> None:
    base, cand = cargo_tree(tmp_path, "base"), cargo_tree(tmp_path, "cand")
    source = tmp_path / "cand/tools/example/crates/example-core/src/adler32.rs"
    source.write_text(
        source.read_text().replace(
            "            b += a;\n", "            b += a;\n            a %= MODULUS;\n"
        )
    )
    mounts = [m for t in (base, cand) for m in t.mounts()]
    image = ensure_image(find_root(Path(__file__)))
    with Container(
        image, Limits(4096, 1536, 2, 1024), mounts=mounts, tmpfs=[base.tmpfs(), cand.tmpfs()]
    ) as container:
        for t in (base, cand):
            assert container.run(t.copy_script(), 300).ok
        found = BenchSession(container, "example", PERF, 1800).run(CRITERION, [])
    result = found[0].comparison
    assert result.ratio < 0.95 and result.p_value < 0.01, result
