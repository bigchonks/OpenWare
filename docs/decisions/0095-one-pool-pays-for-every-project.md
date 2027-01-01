# D95: One pool pays for every project, by what merged work is worth

Status: accepted. Replaces the pay rules of PLAN.md section 9 and the carry-over of [D91](0091-tested-by-claim.md).

## Context

Each project had a share of the emission that the owner set by hand, and all shares added up to 1. A new project meant setting them all again, and a share was paid in full whatever was done for it: one small job could hold a project's whole share for weeks. Pay followed a score from 0 to 1, so a feature worth three times as much earned a third more. And since a round tests only the best submission of each project, nearly all others earned nothing anyway.

## Options considered

- **Shares by hand**, as before.
- **Shares by the work that is left in a project.** They follow the spec on their own, but a small job can still take a project's whole share.
- **No shares: one pool, paid by the worth of merged work.**
- **Shares by how much an app is used.** There is nothing to measure yet, and use can be faked.

## Decision

- All projects are paid from one pool. A miner's weight is its share of what all merged work is worth.
- Merged work counts with its plain value, and by half as much every three days. There is no winner bonus and no limit to one miner's weight.
- Only merged work raises a weight. A winner that fails the winner check lowers its miner's by all, half or a tenth of what it was worth, by its worst issue.
- A submission competes in its own round only. What was never tested is compared with later submissions of others for a day, so a copy of it is worth nothing.

## Consequences

- Nothing has to be set for a new project, and one that is finished costs nothing. Speedups and fixes there count as anywhere else, with few others looking for them.
- A miner who does most of the valuable work gets most of the pay. In the simulator one who wins every round of two projects gets about two thirds.
- Sending the same work from several keys no longer brings more. Under the old rules three keys took 24% in the simulator, where one honest miner got 8%.
- A miner submits work again that was not tested. The default miner does this by itself when its project has not changed, and moves the work and checks it again when it has.
- Every validator has to run the new code at once: `WEIGHTS_VERSION` is 4.
