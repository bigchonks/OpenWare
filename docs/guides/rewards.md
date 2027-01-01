# How work is checked, scored and paid

This page follows one change from the moment a miner submits it to the moment it earns. The exact rules and formulas are in [scoring.md](../scoring.md) and [incentives.md](../incentives.md).

## In short

- You are paid for what your change adds to an app, measured by tests. Nobody gives an opinion.
- Each round tests the best work for each app first and stops when nothing left can win. The winner is merged, and only merged work raises your weight.
- Work counts the same in every app. You can submit to three apps in a round, so pick where you can add the most.
- You submit with the score your own check gave. A score that is not true costs you.
- What you merged counts for half as much every three days, so your weight rises while you deliver and fades when you stop.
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

Every round starts fresh, on the code as it is then. A change that was not merged is over with its round and does nothing to your weight. If it still fits, submit it again: the default miner does so by itself. Everybody can read it by then, but a copy that somebody else sends within a day is worth nothing.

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

The value decides your pay. To rank submissions it is also written as a score between 0 and 1: `value / (value + 20)`. A value of 20 scores 0.50, 50 scores 0.71 and 100 scores 0.83. This is the score `miner check` gives you and you submit with.

An app whose features are all built still takes speedups and fixes, and they are worth as much there as anywhere. They are hard to find, and few others look for them.

## An example

Three miners merge one change each, in the same round or in different ones:

| Miner | Merges | Worth | Weight |
|---|---|---|---|
| Ana | A feature of priority 1 in Press | 100 | 58% |
| Ben | A command of priority 1, twice as fast, in an app that is finished | 40 | 23% |
| Cleo | A feature of priority 3 in Slides | 33 | 19% |

Dora's change to Press is worth 50. In the round she sent it in, Ana's was worth more and its score was true, so Dora's was not tested. Her weight stays as it was, and she submits it again in the next round.

Three days later Ana's feature counts as 50. If she merged nothing since and the others did, her weight is smaller.

## How merged work becomes pay

- **One pool pays for every app.** Your weight is what your merged work is worth at the moment, divided by what everybody's is worth. No app has a share of its own.
- **Work fades by half every three days**, by the time between rounds. This leaves room for work that takes days, such as a speedup in a finished app.
- **There is no bonus and no limit.** Twice the worth is twice the weight.
- **The chain pays** by weight every 72 minutes or so: alpha, the subnet's own token, to your hotkey's stake. By the chain's default, miners together get 41% of what the subnet earns, validators 41% and the owner 18%. What is paid is yours. Your weight decides what comes next.

## What costs you weight

- **A score that is not true.** If your change scores clearly less than you said, it fails and adds nothing. Each such claim also counts towards the [anti-cheat](../scoring.md#anti-cheat), which blacklists a miner who keeps making them: about 3 large lies, or many small ones. It is not held against you when the app changed after your check.
- **A change that fails the tests.** It adds nothing, and counts towards the anti-cheat as well, since your own check runs the same tests.
- **A winner that fails the last check.** It uses every button and shortcut that the change can affect in Chromium, Firefox and WebKit, and every button on a phone, and reviews the code for security. If something is newly broken or unsafe, the change does not merge, and your weight goes down by part of what it was worth:

| What was found | Your weight goes down by |
|---|---|
| A security problem | All of what the change was worth |
| Something that worked and now does not | Half of it |
| A small fault, such as one for people who use a screen reader | A tenth of it |

  Try your change in a browser before you submit it.
- **Finishing second on the same feature.** Once a feature is merged, it is worth nothing to anyone else. Look at `miner spec` before you start and before you submit.
- **Copying.** See above. Old submissions are public and compared with new ones.

## Can the result be trusted?

Every upload, score, merge and round is in a public [ledger](../incentives.md#the-ledger), signed and linked so that it cannot be changed later. Validators check it against the chain and against each other's signed reports before they pay, and use their own result where it differs. You can read all of it on the subnet site.
