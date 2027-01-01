# Incentives

## Summary

Miners are paid by weight, and weight follows each miner's moving-average score in each project. Every round a miner's work is tested, their score moves toward that work's submission score. A round tests the work that can win ([scoring.md](scoring.md#claims)). The merged winner of a project gets a boosted input, so a miner who wins consistently earns the largest share. A miner who stops submitting decays toward zero.

Each project has a fixed share of emission, split among its miners in proportion to their scores. More good miners in a project split the same budget.

Validators compute every score from the coordinator's public ledger, after checking it against the chain and the validators' signed reports. No owner decision changes a score.

How a single submission is scored is in [scoring.md](scoring.md).

## Rounds

| Setting | Default | In |
|---|---|---|
| Round length `R` | 3,600 seconds | [`product/rounds.yaml`](../product/rounds.yaml) |
| Longest `R` | 21,600 seconds | `product/rounds.yaml` |
| Carry-over | 6 rounds | `product/rounds.yaml` |
| Projects one miner submits to in a round | 1 | `product/rounds.yaml` |
| Miners a project takes in a round | 30 | `product/rounds.yaml` |

All projects share one round clock. A round closes exactly when a drand round is published, so a miner's commitment seals to it and the chain reveals it on its own. A round takes submissions for an hour (`length_seconds` in [`product/rounds.yaml`](../product/rounds.yaml)). Then everything that has to be tested is tested and every winner is checked and merged, however long that takes. The next round opens when half an hour of that work is left (`open_before_seconds`), and at once when there is less, so at most one round waits for its tests ([D93](decisions/0093-rounds-follow-testing.md)). How much is left is judged by the last five rounds with work in them ([`pace.py`](../subnet/coordinator/src/openware_coordinator/pace.py)).

Uploads are free. A miner's newest submission to a project replaces its earlier one, in the same round and from earlier rounds, so each miner has at most one submission per project in a round. When a project has all its miners for a round, the upload is refused and the miner picks another project. Places are given in the order miners upload. Submissions carried over take the places that new ones leave, highest claim first; one without a place waits, scores nothing that round, and the round counts as one of its carry-over rounds.

## Miner score

For each miner `i` and project `p`, after each round:

```
x    = best submission_score of miner i in project p this round, or 0 if none was tested
x    = x - penalty                     if a submission of miner i in project p failed the winner check this round
x    = x * (1 + winner_boost)          if that submission merged this round
a    = 1 - 0.5 ^ (round_length / half_life)
S_ip = max(0, a * x + (1 - a) * S_ip)
```

`round_length` is the actual length of that round, recorded in the ledger, so `a` stays correct when rounds lengthen. `winner_boost` and `half_life_hours` are in [`product/scoring.yaml`](../product/scoring.yaml), and each round record stores the values it used.

The penalty comes from the owner's winner check, which a round's best submission goes through before it merges ([scoring.md](scoring.md#winners-and-merging)). A winner with an issue is not merged, and the round record states what it loses: 1.0 for a high issue, 0.5 for a medium one and 0.1 for a low one (`winner_check.penalty`). With several such submissions of one miner in a project, the largest penalty counts. `x` can fall below 0, which takes from the miner's score; the score itself never goes below 0.

An example. A miner's best submission scores 0.6, wins the round and fails the winner check with a medium issue. Its result for the round is 0.6 - 0.5 = 0.1, without the winner boost, because it did not merge.

Code: [`incentives.py`](../subnet/shared/src/openware_shared/incentives.py) (`update_scores`), [`ledger.py`](../subnet/shared/src/openware_shared/ledger.py) (`round_penalties`, `round_results`, `replay_scores`).

## Weights

```
w_i = sum over projects of share_p * S_ip / sum_j S_jp
```

- `share_p` is the project's `emission_share` in [`product/projects.yaml`](../product/projects.yaml).
- A project where every eligible miner scores 0 passes its share to the other projects in proportion to their shares.
- Once at least `cap_min_miners` (8) miners hold weight, no miner holds more than `concentration_cap` (25%). The excess goes to the others in proportion to their weight.
- The owner hotkey and banned coldkeys get no weight.
- If a hotkey is deregistered, its scores move to another registered hotkey of the same coldkey, which keeps the higher score in each project. Otherwise they are dropped.

Validators set weights after every finalized round, with `version_key` set to `WEIGHTS_VERSION`, which changes with every change to the scoring code. Code: [`incentives.py`](../subnet/shared/src/openware_shared/incentives.py) (`miner_weights`, `follow_coldkeys`), [`validator/weights.py`](../subnet/validator/src/openware_validator/weights.py).

## The ledger

The coordinator writes one signed, hash-chained record for each:

| Kind | When | Holds |
|---|---|---|
| `submission` | A submission is rejected at intake, does not apply on main, or is scored or left untested in a round | Submission id, project, hotkey, coldkey, status, error code, value, submission score, similarity, the score claimed and the one measured, the criteria it newly meets and the bugs it fixes, the hashes of every validator report. A rejection at intake holds only the project, hotkey, status, error code and message, with no submission id |
| `merge` | A winner merges | Project, submission id, commit, criteria and bugs it closed |
| `round` | A round is finalized | Times, length, validators and stakes, main before and after, winners, merges, the next round's length, `half_life_hours`, `winner_boost`, and the refused merges: each submission the merge queue passed over, with the reason. One that failed the winner check also has the `severity` of its worst issue and the `penalty` its miner's result loses |
| `control` | The owner uses an emergency control, the [anti-cheat](scoring.md#anti-cheat) blacklists a coldkey (action `ban`, `by` `anti-cheat`, with its points and the claims behind them), or the owner makes an [owner merge](subnet.md#owner-merges) | Action, target, reason. An owner merge (action `owner_merge`, target the project) also has its id, the commit, main before it, and the criteria and bugs it met and opened again. It is no submission and changes no score. A count (action `count`) lists the criteria and bugs a native project meets as the owner measured it, with main's commit |

Each record's hash covers its sequence number, kind, round, body and the previous record's hash, and the coordinator's hotkey signs it. Validators check the whole chain, recompute each round's consensus from the signed reports, and use their own result wherever it differs. Merges and winner check penalties are the coordinator's own records: validators read them from the signed round and merge records. Code: [`ledger.py`](../subnet/shared/src/openware_shared/ledger.py), [`validator/loop.py`](../subnet/validator/src/openware_validator/loop.py).

## Anti-gaming rules

| Behaviour | What happens |
|---|---|
| Copying a revealed submission | Value falls in proportion to similarity above `reduce_from`, to 0 for an exact copy. Most copied work also meets criteria that already merged, which are worth nothing. |
| Resubmitting the same work forever | Criteria close when any submission meeting them merges, so the resubmitted work loses its value. |
| Spamming uploads | Only the newest submission of a miner to a project is evaluated, and a round takes a fixed number of miners per project. Junk submissions fail gates and score 0. |
| Holding back a weak submission | Not possible: the chain reveals every commitment at the round's close. |
| Reading others' work before the close | Not possible, including for the owner: commitments are timelocked. |
| A coordinator that misreports | Validators verify every record against the chain and the signed reports. |

## Simulator

The simulator replays synthetic miners through the production code: the harness's value and similarity functions, consensus, ranking, ledger records, moving averages and weights. Only the harness's measurements are simulated: a feature counts when the work implements it.

```sh
cd subnet && uv run openware-simulator --rounds 240
```

Results over 240 one-hour rounds, two projects with equal shares, seed 1 ([`population.py`](../subnet/simulator/src/openware_simulator/population.py)):

| Agent | Behaviour | Share of emission | Rounds won |
|---|---|---|---|
| duplicator | Honest-level work, submitted from 3 coldkeys in the same round | 24.3% | 36 |
| pair | Two coldkeys sharing one miner's output in the same round | 15.8% | 31 |
| frequent-winner | Twice the output at higher quality | 12.0% | 240 |
| twin and honest-0 to honest-3 | Honest work | 7.9% to 8.3% each | 29 to 44 |
| runner-up | Honest work at lower quality | 7.0% | 1 |
| stale | Resubmits its first work every round | 0.4% | 0 |
| copier, near-copier, spammer | Copy, copy with 25% changed, junk from 5 hotkeys | 0% | 0 |

What the results show, checked by [`test_simulator_criteria.py`](../subnet/simulator/tests/test_simulator_criteria.py):

- Copiers and spammers together earn under 5%.
- Near-copiers earn less than the miners they copy.
- Stale resubmitters decay to 0 once their criteria merge.
- A consistent runner-up keeps a score close to its submission scores.
- The frequent winner earns more than any honest miner.

Two Phase 3 criteria are not met by the current rules, and the tests record them as expected failures:

- **Same-round duplicators across coldkeys earn more than an honest miner of equal skill.** Submissions in the same round are not compared, so each duplicate keeps a full submission score (a mean of 0.190 per key, the same as the honest twin), and the duplicator collects it on every key. Only one copy can win, so winning is no more likely, but the non-winning copies still score every round.
- **A colluding pair sharing one output earns more than one honest miner.** This is the same effect with two coldkeys.

The cost of registering is not modelled, so these shares are before costs.
