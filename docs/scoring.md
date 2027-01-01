# Scoring

## Summary

A submission that is tested gets a score between 0 and 1. The score grows with the value of what the submission adds: spec features completed, bugs fixed, speedups and maintenance. All of it is measured. A submission also names the score its miner's own check gave, which decides when it is tested ([Claims](#claims)). The score shrinks when the work is low quality or copies recent high-scoring work. A submission that fails any gate scores 0.

Each validator tests submissions with the same harness, from the highest claim down, until nothing left can win. The coordinator takes the stake-weighted median of their reports. The highest score in each project is that round's winner, and the winner merges if it still passes every gate on current main and passes the owner's winner check.

How scores turn into emission is in [incentives.md](incentives.md).

## Gates

A submission that fails any gate scores 0 and is recorded with a `MINER_*` error code. The gates are listed in [PLAN.md section 7](../PLAN.md#7-scoring), and each is described in [harness.md](harness.md#what-happens-to-a-submission). Faults on the validator's side (`VALIDATOR_*`) are not the miner's fault: those reports are left out of the median. If no validator produces a usable report, the submission gets no score that round and is evaluated again in the next, without a score penalty; that round still counts as one of its carry-over rounds.

## Value

```
value = similarity_multiplier x quality x sum of what the change adds
```

The owner writes one validation test per spec criterion and one per bug ([validation.md](validation.md)). Validators run them on main and on the change. A test that fails on main and passes with the change is what the change newly meets.

| Adds | Value | Counts when |
|---|---|---|
| Spec feature | `feature_weight = feature_base / priority` (or the spec's `weight`) | Every criterion of the feature passes with the change, and not every one passed on main. Meeting only some of a feature's criteria is worth nothing ([D43](decisions/0043-features-count-when-complete.md)). Every feature it depends on must be complete too, on main or with the same change ([D47](decisions/0047-priority-groups-and-dependencies.md)) |
| Bug fix | `bug_severity[severity]` | The bug is listed in the spec with that severity, and its validation test fails on main and passes with the change |
| Performance | `perf_rate x log2(speedup) x usage_weight` | A benchmark the spec lists as a performance target is at least `min_speedup` faster, and the difference is significant: Mann-Whitney at `max_p_value` for timed benchmarks; any difference for Rust benchmarks, which count fuel ([D46](decisions/0046-rust-benchmarks-count-fuel.md)) |
| Faster command | `perf_rate x log2(speedup) / priority`, by the priority of the command's feature; opening and saving count as priority 1 | The command takes at least `perf.commands.min_speedup` times less processor time than on main, in repeated runs, at `max_p_value`. Each feature counts once, by its fastest command ([harness.md](harness.md#speed)) |
| Maintenance | `maintenance_per_line x duplicated lines removed + maintenance_per_baseline_fix x baseline entries cleared`, at most `maintenance_cap` | The metrics show it |

`quality` runs from `quality.min` to 1. It has one component, complexity: 1 less the share of the functions the change adds or modifies whose cognitive complexity is over `quality.complexity_limit`. With the settings as they are, a change with no function over the limit keeps all its value, and a change whose every function is over it keeps half.

An example. A change completes one feature of priority 1 and fixes one bug of medium severity. With `feature_base` at 100 and `bug_severity.medium` at 5, it adds 105. It adds or modifies 10 functions, and 2 of them are over the complexity limit, so the complexity component is 0.8 and quality is 0.5 + 0.5 x 0.8 = 0.9. It matches no earlier submission, so the multiplier is 1. Its value is 1 x 0.9 x 105 = 94.5.

All numbers are in [`product/scoring.yaml`](../product/scoring.yaml). Code: [`local/score.py`](../subnet/harness/src/openware_harness/local/score.py), [`scoring.py`](../subnet/harness/src/openware_harness/scoring.py), [`quality.py`](../subnet/harness/src/openware_harness/quality.py), [`pipeline.py`](../subnet/harness/src/openware_harness/pipeline.py).

## Submission score

```
submission_score = value / (value + half_value)
```

With `half_value` at 20, a submission worth 20 scores 0.5, one worth 60 scores 0.75, and one worth 180 scores 0.9.

## Claims

`miner check` prints the score of a change, and `miner submit` puts it in the submission's manifest. In each project, a round goes through the submissions from the highest claim down; on equal claims the earlier commitment comes first.

```
tested next = the highest claim not tested yet
done        = best score found so far >= that claim
```

The first submission usually has the score it claims. Nothing else can beat it then, so the round tests nothing more in that project. What is left is `untested`: it has no score for the round and stays in line for the next ones, as every submission that does not win.

A claim is false when the submission scores more than `claims.tolerance` (5%) below it, and still does when it is evaluated a second time, so that a slow moment of a validator makes nobody a liar. It then fails with `MINER_CLAIM` and scores 0 for the round. Without that, every miner would claim the most to be tested first. A claim lower than the real score is allowed, and only means a later turn.

Two things are not held against a miner:

- **What others merged.** When main has changed in anything the project's checks read since the commit the change was written on, the second evaluation runs on that commit, where its miner measured. A claim that was true there stands, and the submission earns what it is worth on main now.
- **A copy's deduction.** Its miner cannot know of it.

### Anti-cheat

One wrong claim proves nothing, so the anti-cheat counts all of them ([`anticheat.py`](../subnet/shared/src/openware_shared/anticheat.py)). Each tested submission changes the points of its miner's coldkey:

| The submission | Points |
|---|---|
| Scores what it claims or more, or at most `claims.honest_within` (1%) less | `claims.forgiven` (0.05) off, never below 0 |
| Scores less than that | The share by which the claim was too high, at most `claims.most_points` (0.3) |
| Fails a gate | It scored 0, so the most points |
| Runs over its time or memory, or cannot be judged | None: that can be the validator's machine |

At `claims.blacklist_points` (0.8) the coordinator blacklists the coldkey by itself. That takes 3 large lies, or about 8 claims that are each a tenth too high, or 20 that are 4% too high, which is within what a round lets pass. An occasional mistake is forgiven after a few honest submissions.

The rule is the same for everyone and nobody decides by hand. Each submission's record in the ledger holds its claim and the score measured, and a blacklisting is a `control` record with the claims it follows from, so anyone can work it out again. The subnet site lists each miner with more than one claim that was too high under **Scores**, with what it claimed and scored.

Code: [`claims.py`](../subnet/shared/src/openware_shared/claims.py), [`queues.py`](../subnet/validator/src/openware_validator/queues.py), [`anticheat.py`](../subnet/shared/src/openware_shared/anticheat.py), `evaluate` in [`pipeline.py`](../subnet/harness/src/openware_harness/pipeline.py).

## Copies

Similarity `s` is the share of a submission's added source lines whose fingerprints match one earlier submission from another coldkey. It is checked only for submissions scoring at least `similarity.min_score`, against submissions scoring at least that much, or claiming to while they wait for a test, revealed within `similarity.window_hours` before the commitment, or still in carry-over.

```
similarity_multiplier = 1                                      if s < reduce_from
                      = (1 - s) / (1 - reduce_from)            otherwise
```

Submissions in the same round are sealed until it closes, so they are never compared with each other. Code: [`similarity/`](../subnet/harness/src/openware_harness/similarity/).

## Agreeing on a score

For each submission, the coordinator combines the reports of the round's validators (permit holders with at least the minimum stake):

- **Untested:** when more stake says that nobody tested it than tested it.
- **Status:** otherwise scored if validators holding at least half the stake scored it, otherwise failed, with the error code backed by the most stake.
- **Value and score:** the stake-weighted median. This is the lowest reported value at which at least half the stake reported that value or less.
- **Met criteria and fixed bugs:** those that validators holding more than half the stake report as newly met or fixed. They close when the submission merges.

Every report is signed by its validator and published once the round is finalized. Each validator checks every ledger entry against the signed reports, and uses its own recomputed median where they differ. Code: [`consensus.py`](../subnet/shared/src/openware_shared/consensus.py), [`weights.py`](../subnet/validator/src/openware_validator/weights.py).

## Winners and merging

In each project, submissions are ranked by score, then by earliest commitment block. A submission that scores 0 is not ranked. The merge queue takes the best one and runs two things on current main: every gate with the validation tests, and the owner's winner check, which runs the interface check and the accessibility spec in Chromium, Firefox and WebKit, and compares anything that fails with main's own run ([validation.md](validation.md#the-winner-check)).

| Outcome for the best submission | What happens |
|---|---|
| Every gate and the winner check pass, and every changed file is under `tools/` | It merges |
| A gate fails | It is passed over, and the next best is tried |
| The winner check finds a new issue | It is not merged, and the next best is tried. Its miner's result for the round loses the penalty of the worst issue (`winner_check.penalty` in `product/scoring.yaml`: high 1.0, medium 0.5, low 0.1), which can take the result below 0 ([incentives.md](incentives.md#miner-score)). The submission ends with `MINER_WINNER_CHECK` and is not carried over |
| A check cannot run because of a fault on the coordinator's side (`VALIDATOR_*`) | It runs once more. If it cannot run then either, the project merges nothing that round, nobody is penalised and the submission carries over |
| The merge check runs over the submission's time limit (`MINER_TIMEOUT`) | It is not merged and not tried again. The next best submission is checked |
| The project has merged for `merge_seconds` this round | No further submission is checked. Those not reached carry over |

Projects merge side by side, as many at once as the coordinator's server has room for. Code: [`incentives.py`](../subnet/shared/src/openware_shared/incentives.py) (`ranked`), [`merging.py`](../subnet/coordinator/src/openware_coordinator/merging.py).

A valid submission that scores above 0 and does not merge stays eligible for `carry_over.rounds` more rounds ([`product/rounds.yaml`](../product/rounds.yaml)). Each round it is rebased and evaluated again against current main, and its score counts again. It is dropped once it fails a gate, for example by conflicting with a merge, or once it fails the winner check or runs over its time limit. One that scores 0 is not evaluated again. A new submission by the same miner to the project replaces it, and in a round whose places are all taken it waits ([incentives.md](incentives.md#rounds)).
