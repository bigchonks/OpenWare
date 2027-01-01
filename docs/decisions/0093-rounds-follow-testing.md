# D93: A round opens when the last one's testing is nearly done

Status: accepted. Changes the round clock of [D10](../../PLAN.md#17-decisions).

## Context

Rounds followed each other without a break. While one was tested, the next took submissions, and when testing fell behind, the next round became twice as long. Validators and merges had an hour each, and what they did not reach in it waited. So testing raced the clock, and miners wrote work on a main that the waiting merges were about to change.

## Options considered

- **Longer rounds while testing is behind**, as before. Work piles up in front of the tests.
- **The next round only after the last is done.** Nothing piles up, but nobody can submit while the tests run.
- **The next round shortly before the last is done.**

## Decision

- A round takes submissions for an hour.
- All of its testing and merging is then done, without a time limit. Only a validator that sends nothing for an hour is no longer waited for.
- The next round opens when half an hour of that work is left, by how long the last rounds took, and at once when less is left. When nothing says how long it takes, as in the first round, the next opens at its end.

## Consequences

- At most one round waits for its tests. A slow server makes rounds rarer and loses no work.
- Between two rounds there can be a time without an open one. The miner's commands, the default miner and the subnet site say when the next is expected.
