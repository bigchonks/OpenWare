# D58: The public subnet validates with code tests

Status: accepted. Extends [D50](0050-validation-runs-code.md) to the public subnet. Replaces the browser agent and the linked tests of [D9](0009-verifying-features.md), and the parts of [D22](0022-model-interface.md) that served validation.

## Context

D50 gave the development sim one code test per criterion and bug, run against the tool's headless session, and moved the browser to a winner check once per round. The public subnet's pipeline was left as it was: a submission claimed criteria in its manifest, linked browser tests it had written itself, and a pinned model drove a browser to confirm each claimed criterion. A second model call reviewed the code and set half of the quality factor.

That pipeline needed a model key on every validator and every miner. Without one, a working feature scored 0. With one, a model decided each criterion, its verdict could differ between runs, and validators paid for every call. Tests a miner wrote took part in the decision, and a submission that claimed more than it delivered was scored 0 for the claim, not for the code. The sim and the subnet also judged the same change by different rules, so passing one said little about the other.

## Decision

- **Validation tests decide.** Validators run the owner's validation tests of the project on main and on the candidate, in sandbox containers. A test that fails on main and passes on the candidate is what the change newly meets. Every test that passes on main must still pass; one that fails runs once more first. No browser runs and no model takes part.
- **A submission claims nothing.** The manifest holds the project and the base commit. The miner commands take the project and write it. The scope is the project's tool directory. The checks on claims, the limit on claimed criteria and the rule against inflated claims are gone, with their error codes.
- **Value is measured.** The features the tests newly complete, the bugs they newly fix, significant speedups on the spec's performance targets and maintenance shown by the metrics. Quality is the complexity component alone, measured from the functions a change adds or modifies. Copy detection is unchanged.
- **What main meets is read from main.** Main's own test outcomes, kept per commit, say which criteria are met and which bugs are fixed. The evaluation context no longer lists them.
- **The winner check runs on the coordinator.** The merge queue runs the interface check and the accessibility spec on a project's best submission, in Chromium, Firefox and WebKit, in sandbox containers, and compares the run with main's. A winner with a new issue is not merged, ends with `MINER_WINNER_CHECK` and is not carried over. The penalty of its worst issue goes into the round's ledger record and comes off its miner's result for that round, which can fall below 0.
- **No model in validation.** No validator and no miner needs a model key. The owner's security reviews are the only use of a model, in the winner check and before production ([D66](0066-ai-security-review-in-the-owner-checks.md)).
- **Loop tests.** Scripted evidence reads `// meets: <id>` lines from the trees in place of the sandbox, so main's outcomes follow what merged ([D27](0027-loop-tests.md)).

## Consequences

Every validator gets the same outcome for the same submission, from code alone. A miner's check needs Docker and nothing else, and it says which criteria a change meets and which are missing. Nothing a miner writes decides anything: not a claim, not a test.

A criterion can only be met once the owner has written its validation test, and a tool has to keep its logic behind the headless session, as in the sim. The interface is checked only for a round's winner, so a submission that does not win is scored without its interface being used.

The winner check's penalty is the coordinator's own record. Validators read it from the signed round record, as they read which submission merged, and cannot recompute it from their reports.

The sandbox image holds three browsers. The coordinator's server runs them once per project and round, and main's run is kept per commit.

A project's benchmarks are unchanged, so one with the `playwright` runner still drives Chromium in every evaluation. The Docker pipeline still does not evaluate native projects ([D49](0049-native-tools.md)).
