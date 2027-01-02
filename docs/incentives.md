# Incentives

## Summary

Miners are paid by weight. A miner's weight is their share of what all miners' merged work is worth, in every project together ([D95](decisions/0095-one-pool-pays-for-every-project.md)). Only merged work adds to it, by its plain value, and it fades by half every three days. A winner that fails the winner check lowers its miner's weight.

Nothing is set by project: a project with more to build, or where fewer miners work, is where more can be won. A new project takes part as soon as it is in `product/projects.yaml`.

Validators compute every weight from the coordinator's public ledger, after checking it against the chain and the validators' signed reports. No owner decision changes one.

How a single submission is scored is in [scoring.md](scoring.md).

## Rounds

| Setting | Default | In |
|---|---|---|
| Time a round takes submissions | 3,600 seconds | [`product/rounds.yaml`](../product/rounds.yaml) |
| Projects one miner submits to in a round | 3 | `product/rounds.yaml` |
| Miners a project takes in a round | 30 | `product/rounds.yaml` |

All projects share one round clock. A round closes exactly when a drand round is published, so a miner's commitment seals to it and the chain reveals it on its own. A round takes submissions for an hour (`length_seconds` in [`product/rounds.yaml`](../product/rounds.yaml)). Then everything that has to be tested is tested and every winner is checked and merged, however long that takes. The next round opens when half an hour of that work is left (`open_before_seconds`), and at once when there is less, so at most one round waits for its tests ([D93](decisions/0093-rounds-follow-testing.md)). How much is left is judged by the last five rounds with work in them ([`pace.py`](../subnet/coordinator/src/openware_coordinator/pace.py)).

Uploads are free. A miner's newest submission to a project replaces its earlier one in the same round, so each miner has at most one submission per project in a round. When a project has all its miners for a round, the upload is refused and the miner picks another project. Places are given in the order miners upload.

Every round starts fresh: a submission competes in the round it was made in, on main as it is when that round closes, and in no other. One that did not merge changes nothing, and its miner can submit it again.

## What a miner's work is worth

For each miner `i`, after each round:

```
kept = 0.5 ^ (time since the last round closed / half_life)
W_i  = max(0, kept * W_i + worth merged this round - worth lost this round)
```

- **Merged:** the submission's `value` in the ledger, as the validators' signed reports give it ([scoring.md](scoring.md#value)). Merges in several projects add up.
- **Lost:** for a round's best submission that failed the winner check, `value * penalty`, by its worst issue: 1.0 for a high one, 0.5 for a medium one and 0.1 for a low one (`winner_check.penalty` in [`product/scoring.yaml`](../product/scoring.yaml), [scoring.md](scoring.md#winners-and-merging)).
- **Anything else** changes nothing: a submission that was not tested, was refused or failed.

`half_life` is `score.half_life_hours`, 72. Each round record stores the value it used, and the fading follows the closing times in the records, so it stays correct however long testing takes. What is left below 0.01 is forgotten.

An example. Two features worth 100 and 50 and a speedup worth 40 merged in one round give their miners 100, 50 and 40. After three days without other merges that is 50, 25 and 20, and the weights are as they were. If the first miner then merges a fix worth 30, it has 80.

Code: [`incentives.py`](../subnet/shared/src/openware_shared/incentives.py) (`update_worth`), [`ledger.py`](../subnet/shared/src/openware_shared/ledger.py) (`round_changes`, `replay_worth`).

## Weights

```
w_i = W_i / sum_j W_j
```

- The owner hotkey and banned coldkeys get no weight.
- If a hotkey is deregistered, its worth moves to another registered hotkey of the same coldkey, which keeps the higher of the two. Otherwise it is dropped.
- When no miner has any worth, no weights are set, and those on the chain stay.

Validators set weights after every finalized round, with `version_key` set to `WEIGHTS_VERSION`, which changes with every change to the scoring code. The chain keeps new weights hidden until the next epoch. When two rounds finish within one epoch, the validator seals the newer weights to open no earlier than the older ones, so the newest always count last. Code: [`incentives.py`](../subnet/shared/src/openware_shared/incentives.py) (`miner_weights`, `follow_coldkeys`), [`validator/weights.py`](../subnet/validator/src/openware_validator/weights.py).

## The ledger

The coordinator writes one signed, hash-chained record for each:

| Kind | When | Holds |
|---|---|---|
| `submission` | A submission is rejected at intake, does not apply on main, or is scored or left untested in a round | Submission id, project, hotkey, coldkey, status, error code, value, submission score, similarity, the score claimed and the one measured, the criteria it newly meets and the bugs it fixes, the hashes of every validator report. A rejection at intake holds only the project, hotkey, status, error code and message, with no submission id |
| `merge` | A winner merges | Project, submission id, commit, criteria and bugs it closed |
| `round` | A round is finalized | Times, length, validators and stakes, main before and after, winners, merges, `half_life_hours`, and the refused merges: each submission the merge queue passed over, with the reason. One that failed the winner check also has the `severity` of its worst issue and the `penalty`, the share of its value that its miner loses |
| `control` | The owner uses an emergency control, the [anti-cheat](scoring.md#anti-cheat) blacklists a coldkey (action `ban`, `by` `anti-cheat`, with its points and the claims behind them), or the owner makes an [owner merge](subnet.md#owner-merges) | Action, target, reason. An owner merge (action `owner_merge`, target the project) also has its id, the commit, main before it, and the criteria and bugs it met and opened again. It is no submission and changes no weight. A count (action `count`) lists the criteria and bugs a native project meets as the owner measured it, with main's commit |

Each record's hash covers its sequence number, kind, round, body and the previous record's hash, and the coordinator's hotkey signs it. Validators check the whole chain, recompute each round's consensus from the signed reports, and use their own result wherever it differs. Merges and winner check penalties are the coordinator's own records: validators read them from the signed round and merge records. Code: [`ledger.py`](../subnet/shared/src/openware_shared/ledger.py), [`validator/loop.py`](../subnet/validator/src/openware_validator/loop.py).

## Anti-gaming rules

| Behaviour | What happens |
|---|---|
| Copying a revealed submission | Value falls in proportion to similarity above `reduce_from`, to 0 for an exact copy. Most copied work also meets criteria that already merged, which are worth nothing. |
| Resubmitting the same work forever | Criteria close when any submission meeting them merges, so the resubmitted work loses its value. |
| Copying work that was never tested | It is compared by what it claimed, so a copy within a day is worth nothing, while its own miner can submit it again. |
| Sending the same work from several hotkeys | One of them merges and the others change nothing, so it brings no more than one hotkey does. |
| Spamming uploads | Only the newest submission of a miner to a project is evaluated, and a round takes a fixed number of miners per project. Junk submissions fail gates and score 0. |
| Holding back a weak submission | Not possible: the chain reveals every commitment at the round's close. |
| Reading others' work before the close | Not possible, including for the owner: commitments are timelocked. |
| A coordinator that misreports | Validators verify every record against the chain and the signed reports. |

## Simulator

The simulator replays synthetic miners through the production code: the harness's value and similarity functions, consensus, ranking, ledger records, worth and weights. Only the harness's measurements are simulated: a feature counts when the work implements it.

```sh
cd subnet && uv run openware-simulator --rounds 240
```

Results over 240 one-hour rounds of two projects, seed 1 ([`population.py`](../subnet/simulator/src/openware_simulator/population.py)):

| Agent | Behaviour | Share of emission | Rounds won |
|---|---|---|---|
| frequent-winner | Twice the output at higher quality | 68.8% | 240 |
| honest-0 to honest-3 and twin | Honest work | 2.8% to 6.0% each | 28 to 44 |
| pair | Two coldkeys sharing one miner's output in the same round | 3.8% | 37 |
| duplicator | Honest-level work, submitted from 3 coldkeys in the same round | 2.4% | 27 |
| runner-up | Honest work at lower quality | 2.1% | 3 |
| stale | Resubmits its first work every round | 0% | 0 |
| copier, near-copier, spammer | Copy, copy with 25% changed, junk from 5 hotkeys | 0% | 0 |

[`test_simulator_criteria.py`](../subnet/simulator/tests/test_simulator_criteria.py) checks what they show:

- Copiers and spammers earn nothing, and neither does work sent again after it merged.
- The same work from several keys brings no more than from one.
- Pay follows what merged work is worth. A miner who wins every round of one of the two projects with twice the work gets most of it. With more projects, one miner can win a smaller part of them.

The cost of registering is not modelled, so these shares are before costs.
