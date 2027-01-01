"""Phase 3 exit criteria on a local chain: 20 consecutive rounds with parallel merges and a
resubmission, and both validators setting the weights that one pool for all projects gives.

Run with `uv run pytest -m e2e e2e/test_round_loop.py`. It builds the subnet image, starts the
stack in Docker, and takes about 15 minutes. `OPENWARE_E2E_ROUNDS=5` runs a shorter loop, and
`OPENWARE_E2E_ROUND_SECONDS=45` gives a busy machine longer rounds.
"""

import json
import os
from collections import deque
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from functools import partial
from pathlib import Path
from typing import Any

import pytest
from bittensor import timelock

from e2e import waiting
from e2e.scenario import change
from e2e.stack import COORDINATOR_URL, MINERS, Stack, running
from openware_chain.coordinator_client import CoordinatorClient
from openware_chain.keys import dev_keys
from openware_miner.submit import submit
from openware_shared.incentives import miner_weights
from openware_shared.ledger import Record, replay_worth
from openware_shared.sealing import (
    Bundle,
    CommitmentEntry,
    decode_commitment,
    encode_commitment,
    new_key,
)

pytestmark = pytest.mark.e2e
# 20 for the Phase 3 exit criteria; fewer for a quick check, at least 5 so the conflict (third
# round) and the resubmission (fifth round) still happen.
ROUNDS = max(5, int(os.environ.get("OPENWARE_E2E_ROUNDS", "20")))
MARGIN = 5.0
# The rounds here are seconds long.
wait_for = partial(waiting.wait_for, every=1)


@pytest.fixture(scope="module")
def stack(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Stack]:
    with running(tmp_path_factory.mktemp("e2e")) as started:
        yield started


def open_features(
    spec: dict[str, Any], project: str, taken: set[str]
) -> list[tuple[str, list[str]]]:
    """(feature directory, its open criteria), most important first, for features none of whose open
    criteria is taken yet this round. A feature counts only when all its criteria are met, so a
    miner takes all of them."""
    features = sorted(spec["projects"][project]["features"], key=lambda f: f["priority"])
    found = []
    for feature in features:
        open_ids = [c["id"] for c in feature["criteria"] if not c["met"]]
        if open_ids and not taken & set(open_ids):
            found.append((feature["id"].split(".", 1)[1], open_ids))
    return found


def plan(
    round_index: int, spec: dict[str, Any], recent: set[str]
) -> dict[str, list[tuple[str, str, list[str], str | None]]]:
    """What each miner submits: (project, feature directory, criteria, file name).

    Features taken in recent rounds are skipped: a submission that did not merge carries over
    and may still merge them, which would leave new work on them worth nothing.
    """
    taken: set[str] = set(recent)
    work: dict[str, list[tuple[str, str, list[str], str | None]]] = {m: [] for m in MINERS}

    def take(miner: str, project: str, skip: int = 0, name: str | None = None) -> None:
        options = open_features(spec, project, taken)
        if len(options) <= skip:
            return
        directory, chosen = options[skip]
        taken.update(chosen)
        work[miner].append((project, directory, chosen, name))

    pdf_open = bool(open_features(spec, "pdf-toolkit", taken))
    take(
        "//M1",
        "pdf-toolkit" if pdf_open else "example",
        name="clash" if round_index == 2 else None,
    )
    take("//M2", "example")
    if round_index == 2 and work["//M1"] and work["//M1"][0][0] == "pdf-toolkit":
        # The same feature and file as M1: one of them merges.
        project, directory, criteria, _ = work["//M1"][0]
        work["//M3"].append((project, directory, criteria, "clash"))
    else:
        take("//M3", "example", skip=1)
    return work


def submit_all(
    stack: Stack, round_index: int, base: str, spec: dict[str, Any], recent: deque[set[str]]
) -> dict[str, Any]:
    results: dict[str, Any] = {}

    def run(miner: str, items: list[tuple[str, str, list[str], str | None]]) -> None:
        chain = stack.chain
        keys = dev_keys(miner)
        client = CoordinatorClient(COORDINATOR_URL, keys)
        bundles = []
        for project, directory, criteria, name in items:
            patch, manifest = change(
                project, directory, criteria, f"{miner}-{round_index}-{project}", base, name=name
            )
            bundles.append(Bundle(project, manifest, patch))
        if not bundles:
            return
        if miner == "//M2" and round_index == 4:
            results["first"] = submit(client, chain, keys, bundles[:1], margin_seconds=MARGIN)
            options = open_features(spec, "pdf-toolkit", set())
            if options:
                directory, free = options[-1]
                patch, manifest = change("pdf-toolkit", directory, free, f"{miner}-resubmit", base)
                bundles.append(Bundle("pdf-toolkit", manifest, patch))
            results["resubmit"] = submit(client, chain, keys, bundles, margin_seconds=MARGIN)
            return
        results[miner] = submit(client, chain, keys, bundles, margin_seconds=MARGIN)

    work = plan(round_index, spec, set().union(*recent))
    recent.append({c for items in work.values() for _, _, criteria, _ in items for c in criteria})
    with ThreadPoolExecutor(len(MINERS)) as pool:
        for future in [pool.submit(run, m, items) for m, items in work.items()]:
            future.result()
    return results


def test_twenty_rounds_on_a_local_chain(stack: Stack) -> None:
    client = CoordinatorClient(COORDINATOR_URL)
    rounds: list[int] = []
    resubmission: dict[str, Any] = {}
    # The last round may still be tested while the next takes submissions.
    recent: deque[set[str]] = deque(maxlen=2)
    for index in range(ROUNDS):
        current = wait_for(
            lambda: (
                (c := client.get("/v1/rounds/current"))["number"] > (rounds[-1] if rounds else 0)
                and (datetime.fromisoformat(c["closes_at"]) - datetime.now(UTC)).total_seconds()
                > MARGIN + 3
                and c
            ),
            120,
            "a new round",
        )
        base = client.get("/v1/info")["main_commit"]
        results = submit_all(stack, index, base, client.get("/v1/spec"), recent)
        assert {r["round"] for r in results.values()} == {current["number"]}, results
        resubmission |= {k: v for k, v in results.items() if k in ("first", "resubmit")}
        rounds.append(current["number"])

    last = rounds[-1]
    wait_for(
        lambda: client.get(f"/v1/rounds/{last}")["status"] == "finalized",
        300,
        f"round {last} to finalize",
    )
    ledger = client.get("/v1/ledger", limit=10_000)
    (stack.scenario / "ledger.json").write_text(json.dumps(ledger, indent=1))
    round_records = {r["round"]: r["body"] for r in ledger if r["kind"] == "round"}
    assert set(rounds) <= set(round_records), "every submitted round is finalized"
    assert rounds == list(range(rounds[0], rounds[0] + ROUNDS)), "the rounds are consecutive"

    both = [n for n in rounds if set(round_records[n]["merged"]) == {"pdf-toolkit", "example"}]
    assert len(both) >= ROUNDS // 2, "both projects merge in the same round"
    seen = [r["body"]["submission_id"] for r in ledger if r["kind"] == "submission"]
    named = [submission for submission in seen if submission]
    assert len(named) == len(set(named)), "a submission competes in its own round only"
    assert any(r["body"].get("status") == "untested" for r in ledger), "the best is tested first"
    assert len(resubmission["resubmit"]["submissions"]) == 2
    resubmitted = [
        r
        for r in ledger
        if r["kind"] == "submission"
        and r["round"] == resubmission["resubmit"]["round"]
        and r["body"]["hotkey"] == dev_keys("//M2").hotkey_ss58
    ]
    assert {r["body"]["project"] for r in resubmitted} == {"example", "pdf-toolkit"}, (
        "the replacing commitment counts"
    )

    def matching_weights() -> dict[int, float] | None:
        found = []
        for keys in map(dev_keys, ["//V1", "//V2"]):
            uid = next(n.uid for n in stack.chain.neurons() if n.hotkey == keys.hotkey_ss58)
            raw = stack.chain.weights_of(uid)
            total = sum(raw.values())
            found.append({k: v / total for k, v in raw.items() if v} if total else {})
        return found[0] if found[0] and found[0] == pytest.approx(found[1], abs=2e-4) else None

    weights = wait_for(matching_weights, 120, "both validators to set matching weights")
    records = [Record.from_json(r) for r in client.get("/v1/ledger", limit=10_000)]
    finalized = sorted(r.round for r in records if r.kind == "round")
    uid_of = {n.hotkey: n.uid for n in stack.chain.neurons()}

    def ledger_weights(through: int) -> dict[int, float]:
        worth = replay_worth(r for r in records if r.round <= through)
        found = miner_weights(worth, set(uid_of) - {stack.subnet.owner})
        return {uid_of[h]: w for h, w in found.items() if w > 1e-4}

    candidates = [ledger_weights(n) for n in finalized[-6:]]
    assert any(weights == pytest.approx(c, abs=2e-3) for c in candidates), (weights, candidates[-1])
    assert uid_of[stack.subnet.owner] not in weights


def test_rounds_had_one_length_and_followed_testing(stack: Stack) -> None:
    """Every round takes submissions for as long, and at most one waited while another was tested."""
    rounds = CoordinatorClient(COORDINATOR_URL).get("/v1/rounds", limit=40)
    done = sorted((r for r in rounds if r["status"] == "finalized"), key=lambda r: r["number"])
    lengths = [r["length_seconds"] for r in done]
    assert max(lengths) <= min(lengths) + 3
    details = [CoordinatorClient(COORDINATOR_URL).get(f"/v1/rounds/{r['number']}") for r in done]
    for before, after in zip(details, details[2:], strict=False):
        finished, opened = (
            datetime.fromisoformat(at) for at in (before["finalized_at"], after["opens_at"])
        )
        # The clock reads the time just before it looks whether the round is finished.
        assert finished <= opened + timedelta(seconds=1)


@pytest.fixture
def scenario_dir(stack: Stack) -> Path:
    return stack.scenario


def test_timelock_commitment_is_revealed_and_read_back(stack: Stack) -> None:
    keys = dev_keys("//M3")
    chain = stack.chain
    wait_for(lambda: chain.pending_reveal_round(keys.hotkey_ss58) is None, 60, "earlier reveals")
    entry = CommitmentEntry("example", new_key(), new_key(), new_key())
    fields = encode_commitment(999, [entry])
    reveal_round = timelock.current_round() + 4
    chain.commit(keys, fields, reveal_round)
    assert chain.pending_reveal_round(keys.hotkey_ss58) == reveal_round
    revealed = wait_for(
        lambda: [d for d, _ in chain.revealed(keys.hotkey_ss58) if d in fields], 90, "the reveal"
    )
    assert decode_commitment(revealed) == (999, [entry])
