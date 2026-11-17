# Scoring

## Summary

Every valid submission gets a score between 0 and 1. The score grows with the value of what the submission verifiably adds: spec features completed, bugs fixed, speedups and maintenance. It shrinks when the work is low quality or copies recent high-scoring work. A submission that fails any gate scores 0.

Each validator scores every submission with the same harness. The coordinator takes the stake-weighted median of their reports. The highest score in each project is that round's winner, and the winner merges if it still passes every gate on current main.

How scores turn into emission is in [incentives.md](incentives.md).

## Gates

A submission that fails any gate scores 0 and is recorded with a `MINER_*` error code. The gates are listed in [PLAN.md section 7](../PLAN.md#7-scoring), and each is described in [harness.md](harness.md#what-happens-to-a-submission). Faults on the validator's side (`VALIDATOR_*`) are not the miner's fault: those reports are left out of the median. If no validator produces a usable report, the submission gets no score that round and is evaluated again in the next, without a score penalty; that round still counts as one of its carry-over rounds.

## Value

```
value = similarity_multiplier x quality x sum of verified claim values
```

| Claim | Value when verified | Verified when |
|---|---|---|
| Spec feature | `feature_weight = feature_base / priority` (or the spec's `weight`) | Every criterion of the feature is either already met or verified in the claim: the linked tests fail on the base and pass on the candidate, and the browser agent confirms the criterion in a majority of runs. Meeting only some of a feature's criteria is worth nothing ([D43](decisions/0043-features-count-when-complete.md)). Every feature it depends on must be complete too: already met, or verified in any feature claim of the same submission ([D47](decisions/0047-priority-groups-and-dependencies.md)) |
| Bug | `bug_severity[severity]` | The bug is listed in the spec with that severity and not yet fixed, and the regression test fails on the base and passes on the candidate |
| Performance | `perf_rate x log2(speedup) x usage_weight` | The speedup is at least `min_speedup` and significant: Mann-Whitney at `max_p_value` for timed benchmarks; any difference for Rust benchmarks, which count fuel ([D46](decisions/0046-rust-benchmarks-count-fuel.md)) |
| Maintenance | `maintenance_per_line x duplicated lines removed + maintenance_per_baseline_fix x baseline entries cleared`, at most `maintenance_cap` | The metrics show it and the full suite passes |

`quality` runs from `quality.min` to 1. It combines the median of the LLM reviews against [rubric.md](../product/rubric.md), whether each changed hunk serves a claim, and the change in complexity and duplication.

All numbers are in [`product/scoring.yaml`](../product/scoring.yaml). Code: [`scoring.py`](../subnet/harness/src/suite_harness/scoring.py), [`claims/evaluate.py`](../subnet/harness/src/suite_harness/claims/evaluate.py), [`quality.py`](../subnet/harness/src/suite_harness/quality.py).

## Submission score

```
submission_score = value / (value + half_value)
```

With `half_value` at 20, a submission worth 20 scores 0.5, one worth 60 scores 0.75, and one worth 180 scores 0.9.

## Copies

Similarity `s` is the share of a submission's added source lines whose fingerprints match one earlier submission from another coldkey. It is checked only for submissions scoring at least `similarity.min_score`, against submissions scoring at least that much, revealed within `similarity.window_hours` before the commitment, or still in carry-over.

```
similarity_multiplier = 1                                      if s < reduce_from
                      = (1 - s) / (1 - reduce_from)            otherwise
```

Submissions in the same round are sealed until it closes, so they are never compared with each other. Code: [`similarity/`](../subnet/harness/src/suite_harness/similarity/).

## Inflated claims

If the verified value is under `claims.min_verified_ratio` (half) of the claimed value, the submission scores 0 with `MINER_CLAIMS_INFLATED`.

## Agreeing on a score

For each submission, the coordinator combines the reports of the round's validators (permit holders with at least the minimum stake):

- **Status:** scored if validators holding at least half the stake scored it, otherwise failed, with the error code backed by the most stake.
- **Value and score:** the stake-weighted median. This is the lowest reported value at which at least half the stake reported that value or less.
- **Met criteria and fixed bugs:** those verified by validators holding more than half the stake. They close when the submission merges.

Every report is signed by its validator and published once the round is finalized. Each validator checks every ledger entry against the signed reports, and uses its own recomputed median where they differ. Code: [`consensus.py`](../subnet/shared/src/suite_shared/consensus.py), [`weights.py`](../subnet/validator/src/suite_validator/weights.py).

## Winners and merging

In each project, submissions are ranked by score, then by earliest commitment block. The merge queue checks the best one on current main with the full harness, and merges it if every gate still passes and every changed file is under `tools/`. Otherwise it tries the next one. A check that cannot run because of a fault on the coordinator's side (`VALIDATOR_*`) is not a failed check: it runs once more, and if it cannot run then either, the project merges nothing that round and the submission carries over. Projects merge in parallel. Code: [`incentives.py`](../subnet/shared/src/suite_shared/incentives.py) (`ranked`), [`merging.py`](../subnet/coordinator/src/suite_coordinator/merging.py).

A valid submission that does not merge stays eligible for `carry_over.rounds` more rounds ([`product/rounds.yaml`](../product/rounds.yaml)). Each round it is rebased and evaluated again against current main, and its score counts again. It is dropped once it fails a gate, for example by conflicting with a merge.
