from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from openware_harness.bench.runner import BenchSession
from openware_harness.gates.build import sandbox_limits
from openware_harness.sandbox.budget import TimeBudget
from openware_harness.sandbox.docker import Container, Mount
from openware_harness.sandbox.trees import Tree
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.scoring import Scoring

HARNESS_PATH = "/harness/shared/src:/harness/harness/src"
PREPARE = """
(cd /w/base && tests/harness/serve.sh 4173 4174)
(cd /w/cand && tests/harness/serve.sh 5173 5174)
"""


@contextmanager
def bench_session(
    image: str,
    trees: tuple[Tree, Tree],
    tool: str,
    scoring: Scoring,
    inputs: list[Mount],
    harness: Path,
    owner: str = "",
    budget: TimeBudget | None = None,
) -> Iterator[BenchSession]:
    """Both builds served side by side: base on ports 4173/4174, the candidate on 5173/5174.
    `harness` holds the harness's Python packages, for counting fuel."""
    base, candidate = trees
    container = Container(
        image,
        sandbox_limits(scoring.limits),
        mounts=[*base.mounts(), *candidate.mounts(), *inputs, Mount(harness, "/harness")],
        tmpfs=[base.tmpfs(), candidate.tmpfs()],
        env={"PYTHONPATH": HARNESS_PATH},
        owner=owner,
    )
    with container:
        for tree in (base, candidate):
            copied = container.run(tree.copy_script(), timeout=600)
            if not copied.ok:
                raise HarnessError(
                    ErrorCode.VALIDATOR_DOCKER, f"Cannot copy {tree.name}: {copied.output}"
                )
        started = container.run(PREPARE, timeout=600)
        if not started.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot serve the builds: {started.output}"
            )
        timeout = scoring.limits.step_seconds["benchmark"]
        yield BenchSession(container, tool, scoring.perf, timeout, budget)
