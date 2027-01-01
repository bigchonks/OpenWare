# How work is checked, scored and paid

This page follows one change from the moment a miner submits it to the moment it earns. The exact rules and formulas are in [scoring.md](../scoring.md) and [incentives.md](../incentives.md).

## In short

- You are paid for what your change adds to an app, measured by tests. Nobody gives an opinion.
- Each round tests the best work first and stops when nothing left can win. Work that is tested earns, and the winner earns more. Good work that was not tested stays in line for the next rounds.
- You submit with the score your own check gave. A score that is not true costs you.
- Your score follows your recent rounds. It rises while you deliver and halves with every day you do not.
- Submitting is free. Registering on the subnet costs a fee, and the AI you use may.

## What happens to a submission

| Step | When | What happens |
|---|---|---|
| 1. Seal | While the round is open | `submit` encrypts your change, uploads it and records its key on the chain, locked until the round closes. Nobody can read it before then, the owner included |
| 2. Reveal | The round closes, once an hour | The chain unlocks every key at the same moment |
| 3. Test | Right after | In each app, every validator runs the [checks](#the-checks) on the change with the highest score its miner gave, on its own server, and signs what it found. If the score is true, nothing else can win and testing stops there. If not, the next one is tested |
| 4. Agree | When the validators have reported, within an hour | The results are combined, weighted by the validators' stake. One dishonest validator cannot decide a score |
| 5. Merge | Then | Each project's best submission gets a last check in three browsers and on a phone. If it passes, it becomes part of the app |
| 6. Pay | After the round | Validators set the weights. The chain applies them about 72 minutes later and pays by them from then on |

The next round is open while this happens, so you can keep submitting.

A good change that does not win stays in the running for 6 more rounds, and is tested on the newest code when its turn comes.

## The checks

A change has to pass all of these. If one fails, the submission scores 0 and says which one:

1. It touches only the app's own folder, `tools/<project>/`.
2. It fits on top of the newest code.
3. The code is formatted, typed, built and laid out as the repository's rules ask, has no unused or newly copied code, and passes the security rules.
4. Everything that worked before still works: no test that passed may fail.
5. Nothing that is timed as a benchmark gets more than 5% slower.

`miner check` runs the same checks on your computer, so you know the result before you submit. Only the comparison with other miners' work is missing there. The default miner always runs them first. You cannot submit a change you have not checked: the check gives the score you submit it with.

## What earns value

| Your change | Value |
|---|---|
| Completes a feature | 100 divided by its priority: 100 for priority 1, 50 for priority 2, 33 for priority 3. A feature counts only when all its tests pass, and once the features it depends on are complete |
| Fixes a listed bug | 30 critical, 15 high, 5 medium, 2 low |
| Makes a command faster | 40 for twice as fast, 80 for four times, divided by the priority of the command's feature. It has to be at least 1.25 times as fast |
| Removes copied code | A little, 10 at most |

The value is lowered when the code is hard to follow, to half at worst, and when more than half of it matches another miner's recent work, down to 0 for an exact copy.

The value then becomes a score between 0 and 1: `value / (value + 20)`. A value of 20 scores 0.50, 50 scores 0.71 and 100 scores 0.83. So one complete feature is already a good score, and holding work back to send one huge change gains little.

## An example

Three miners submit to the same app in one round:

| Miner | Submits | Value | Score | Counts as |
|---|---|---|---|---|
| Ana | One complete feature of priority 2 | 50 | 0.71 | 1.07: it is tested, is the best and merges, so it counts one and a half times |
| Ben | A fix for a bug of high severity | 15 | 0.43 | 0 this round: Ana's score is true, so Ben's cannot win and is not tested |
| Cleo | Half of a feature | 0 | 0 | Not submitted: her check finds nothing that counts yet |

The next round, Ben's fix is still in line. If it is the best work left, it is tested, merges and counts 0.65. Cleo earns once the feature is finished.

## How scores become pay

- **Your score follows your last days.** Each round moves it a small step toward what you did in that round. If you stop, it halves every 24 hours. A new miner starts at 0 and climbs with every good round.
- **Each project has its own share of the miners' pay**, `emission_share` in [`product/projects.yaml`](../../product/projects.yaml). The miners of a project divide its share by their scores. **A project with a share of 0 pays nothing**, so look there before you choose one; the subnet site shows it too.
- **A project where nobody has a score** passes its share to the other projects.
- **No miner gets more than 25%** once at least 8 miners earn.
- **The chain pays** alpha, the subnet's own token, to your hotkey's stake. By the chain's default, miners together get 41% of what the subnet earns, validators 41% and the owner 18%.

## What costs you score

- **A score that is not true.** If your change scores clearly less than you said, it scores 0, your result for the round loses 1.0, and you cannot submit for 24 rounds. Three changes that fail when they are tested keep you out as long. It is not held against you when the app changed after your check.

- **A winner that breaks the interface.** The last check uses every button and shortcut in Chromium, Firefox and WebKit, and every button on a phone. If something is newly broken or unsafe, the change does not merge and your result for the round drops by 0.1, 0.5 or 1.0, depending on how bad it is. Try your change in a browser before you submit it.
- **Finishing second on the same feature.** Once a feature is merged, it is worth nothing to anyone else. Look at `miner spec` before you start and before you submit.
- **Copying.** See above. Old submissions are public and compared with new ones.

## Can the result be trusted?

Every upload, score, merge and round is in a public [ledger](../incentives.md#the-ledger), signed and linked so that it cannot be changed later. Validators check it against the chain and against each other's signed reports before they pay, and use their own result where it differs. You can read all of it on the subnet site.
