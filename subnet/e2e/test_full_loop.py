"""Phase 4 exit criteria on a local chain with the full harness: real PDF toolkit changes from
simulated miners merge through the screener, two validators and the merge queue with its winner
check, and the merged tool builds, passes its unit tests and meets the merged criteria.

Run with `uv run pytest -m full e2e/test_full_loop.py -s`. It builds the subnet image and, once per
set of lockfiles, the sandbox image, then runs for about 40 minutes; it is for phase sign-off.
Both steps run by default and cover every event the loop checks; `OPENWARE_FULL_STEPS=1` runs one
step, about 15 minutes. Only `rotate` and `reverse` complete a feature; the other recordings meet
some of a feature's criteria, which is worth nothing, so they never merge.
For harness or recipe changes, `e2e/test_recipes.py` is faster.
"""

import json
import os
import statistics
from collections import defaultdict
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from e2e.miners import build_change, recipe
from e2e.stack import COORDINATOR_URL, MINERS, Stack, running
from e2e.waiting import wait_for
from openware_chain.coordinator_client import CoordinatorClient
from openware_chain.keys import dev_keys
from openware_harness.gates.build import VITEST_FLAGS, sandbox_limits
from openware_harness.gates.validation import run_validation
from openware_harness.gates.verify import serving_tree
from openware_harness.local.base import acceptance_outcomes
from openware_harness.local.validation import validation_files
from openware_harness.sandbox.base import ensure_built, ensure_clone
from openware_harness.sandbox.docker import Container
from openware_harness.sandbox.image import ensure_image
from openware_harness.sandbox.trees import Tree
from openware_miner.submit import submit
from openware_shared.projects import load_project
from openware_shared.scoring import load_scoring
from openware_shared.sealing import Bundle
from openware_shared.spec import load_spec

pytestmark = pytest.mark.full
MARGIN = 5.0
TOOL = "pdf-toolkit"
UNIT_TESTS = f"pnpm --filter @tools/{TOOL} exec vitest run {VITEST_FLAGS}"
# What each miner submits at each step. A recipe whose criteria are all met is skipped. Two recipes
# for one miner: the second replaces the first commitment in the same round.
# Step 1: rotate (priority 1) beats reverse (priority 2) and merges; reverse carries over; bad types fail
# the screener. Both bring the workspace. Step 2: the carried reverse conflicts with the
# merged rotate in the toolbar, M1 resubmits its reverse on the new main and it merges, and split and
# merge-core, which meet some of their feature's criteria, score 0. A miner resubmits its own work:
# another miner sending the same code would be a copy.
STEPS: list[dict[str, list[str]]] = [
    {"//M1": ["reverse"], "//M2": ["rotate"], "//M3": ["merge-bad-types"]},
    {"//M1": ["reverse"], "//M2": ["split"], "//M3": ["split", "merge-core"]},
]
STEPS = STEPS[: max(1, int(os.environ.get("OPENWARE_FULL_STEPS", "2")))]


@pytest.fixture(scope="module")
def stack(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Stack]:
    with running(tmp_path_factory.mktemp("full"), full=True) as started:
        yield started


def seconds_left(round_info: dict[str, Any]) -> float:
    return (datetime.fromisoformat(round_info["closes_at"]) - datetime.now(UTC)).total_seconds()


def settled_round(client: CoordinatorClient, after: int) -> dict[str, Any] | None:
    """The open round after round `after`, once every earlier round is finalized and it has time
    left to submit. The open round is read first: the coordinator closes a round and opens the
    next in one transaction, so a round that closed before it shows up in the checks after it."""
    current: dict[str, Any] = client.get("/v1/rounds/current")
    if current["number"] <= after or seconds_left(current) <= MARGIN + 15:
        return None
    if client.get("/v1/rounds", status="closed") or client.get("/v1/rounds", status="evaluating"):
        return None
    return current


def open_criteria(client: CoordinatorClient) -> set[str]:
    features = client.get("/v1/spec")["projects"][TOOL]["features"]
    return {c["id"] for f in features for c in f["criteria"] if not c["met"]}


def submit_step(stack: Stack, step: dict[str, list[str]], base: str, open_now: set[str]) -> int:
    rounds = set()
    repo = stack.scenario / "repo/main.git"
    for miner, planned in step.items():
        names = [n for n in planned if open_now & set(recipe(n).meets)]
        keys = dev_keys(miner)
        client = CoordinatorClient(COORDINATOR_URL, keys)
        for index, name in enumerate(names):
            patch, manifest = build_change(repo, base, name)
            result = submit(
                client,
                stack.chain,
                keys,
                [Bundle(TOOL, manifest, patch)],
                replace=index > 0,
                margin_seconds=MARGIN,
            )
            rounds.add(result["round"])
    assert len(rounds) <= 1, f"a step's submissions span rounds {rounds}"
    return rounds.pop() if rounds else 0


def run_steps(stack: Stack) -> list[int]:
    client = CoordinatorClient(COORDINATOR_URL)
    for keys in map(dev_keys, MINERS):
        stack.chain.burn_alpha(keys, 2_000_000_000)
    submitted: list[int] = []
    for step in STEPS:
        after = submitted[-1] if submitted else 0
        wait_for(
            lambda after=after: settled_round(client, after),
            3600,
            "a settled round to submit into",
            every=5,
        )
        base = client.get("/v1/info")["main_commit"]
        number = submit_step(stack, step, base, open_criteria(client))
        if number:
            submitted.append(number)
    after_last = submitted[-1] + 1
    wait_for(
        lambda: any(
            r["number"] == after_last and r["status"] == "finalized"
            for r in client.get("/v1/rounds", limit=200)
        ),
        3600,
        "the last round and its carry-overs to finalize",
        every=5,
    )
    return submitted


def reports_by_round(client: CoordinatorClient, numbers: list[int]) -> dict[int, list[Any]]:
    return {n: client.get(f"/v1/rounds/{n}/reports") for n in numbers}


def score_agreement(published: dict[int, list[Any]]) -> tuple[int, int]:
    """(evaluations whose every validator score is within 10% of the median, evaluations). An
    evaluation is one submission in one round: a carried-over submission can score in one round
    and conflict with main in the next."""
    by_submission: dict[tuple[int, str], list[float]] = defaultdict(list)
    for number, reports in published.items():
        for item in reports:
            key = (number, item["submission_id"])
            by_submission[key].append(item["report"]["submission_score"])
    close = 0
    for scores in by_submission.values():
        median = statistics.median(scores)
        close += all(abs(s - median) <= 0.1 * median for s in scores)
    return close, len(by_submission)


def winner_agreement(published: dict[int, list[Any]]) -> tuple[int, int]:
    """(rounds where every validator ranks the same submission first, rounds with a scored one)."""
    agreeing = contested = 0
    for reports in published.values():
        best: dict[str, tuple[float, str]] = {}
        for item in reports:
            if item["report"]["status"] != "scored":
                continue
            entry = (item["report"]["submission_score"], item["submission_id"])
            best[item["validator"]] = max(best.get(item["validator"], entry), entry)
        if best:
            contested += 1
            agreeing += len({sid for _, sid in best.values()}) == 1
    return agreeing, contested


def check_merged_tool(bare: Path, commit: str, cache: Path) -> set[str]:
    """Builds main as merged and runs the tool's unit tests and the project's validation tests.
    Returns the criteria and bugs that pass."""
    base = ensure_clone(bare, commit, cache)
    image = ensure_image(base.repo)
    scoring_limits = load_scoring(base.repo).limits
    limits = sandbox_limits(scoring_limits)
    ensure_built(base, image, limits)
    project, spec = load_project(base.repo, TOOL), load_spec(base.repo, TOOL)
    source = serving_tree(base, cache / "merged-check", None, {})
    tree = Tree("repo", source, base.node_modules, scoring_limits.disk_mb)
    with Container(image, limits, mounts=tree.mounts(), tmpfs=[tree.tmpfs()]) as box:
        box.run(tree.copy_script(), timeout=600)
        unit = box.run(f"cd {tree.path} && {UNIT_TESTS}", timeout=600)
    assert unit.ok, unit.output[-3000:]
    files = validation_files(base.repo, project)
    found = run_validation(tree, image, scoring_limits, project, spec, files)
    assert found.ran, found.log
    outcomes = acceptance_outcomes(found.outcomes, TOOL)
    return {item for item, outcome in outcomes.items() if outcome == "passed"}


def test_full_loop_on_a_local_chain(stack: Stack) -> None:
    client = CoordinatorClient(COORDINATOR_URL)
    submitted = run_steps(stack)
    finalized = [
        r["number"] for r in client.get("/v1/rounds", limit=200) if r["status"] == "finalized"
    ]
    ledger = client.get("/v1/ledger", limit=10_000)
    published = reports_by_round(client, sorted(finalized))
    merges = [r["body"] for r in ledger if r["kind"] == "merge"]
    submissions = [r["body"] for r in ledger if r["kind"] == "submission"]

    close, total = score_agreement(published)
    agreeing, contested = winner_agreement(published)
    main = client.get("/v1/info")["main_commit"]
    passing = check_merged_tool(
        stack.scenario / "repo/main.git", main, stack.scenario / "harness/cache"
    )
    summary = {
        "submitted_rounds": submitted,
        "merged": [(m["submission_id"][:8], m["criteria"]) for m in merges],
        "merged_tool_passes": sorted(passing),
        "score_agreement": [close, total],
        "winner_agreement": [agreeing, contested],
        "codes": sorted({s.get("code") for s in submissions if s.get("code")}),
    }
    (stack.scenario / "summary.json").write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary, indent=1))

    modes = {
        item["report"]["harness"]["mode"] for reports in published.values() for item in reports
    }
    assert modes == {"full"}, modes
    assert len(merges) >= len(STEPS), "real changes merge through the full harness"
    assert not any("pdf.split.extract" in m["criteria"] for m in merges), (
        "partial work never merges"
    )
    merged_criteria = {criterion for m in merges for criterion in m["criteria"]}
    assert merged_criteria and merged_criteria <= passing, "the merged tool meets what merged"
    assert any(s.get("screened") and s.get("code") == "MINER_TYPECHECK" for s in submissions)
    assert any(s.get("carry_over") for s in submissions), "non-winning submissions carry over"
    assert any(s.get("code") == "MINER_REBASE_CONFLICT" for s in submissions)
    if len(submitted) > 1:
        third = dev_keys("//M3").hotkey_ss58
        replacing = {
            s["submission_id"]: s
            for s in submissions
            if s["hotkey"] == third and s["round_submitted"] == submitted[1]
        }
        assert len(replacing) == 1, "only the replacing commitment counts"
        assert not any("pdf.split.extract" in s.get("criteria", []) for s in replacing.values())

    assert close >= 0.9 * total, summary
    assert agreeing >= 0.95 * contested, summary


def test_validators_set_matching_weights(stack: Stack) -> None:
    def matching() -> dict[int, float] | None:
        found = []
        for keys in map(dev_keys, ["//V1", "//V2"]):
            uid = next(n.uid for n in stack.chain.neurons() if n.hotkey == keys.hotkey_ss58)
            raw = stack.chain.weights_of(uid)
            total = sum(raw.values())
            found.append({k: v / total for k, v in raw.items() if v} if total else {})
        return found[0] if found[0] and found[0] == pytest.approx(found[1], abs=2e-4) else None

    assert wait_for(matching, 300, "both validators to set matching weights")
