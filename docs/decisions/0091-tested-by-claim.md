# D91: Submissions are tested by the score they claim

Status: accepted. Changes the part of [D58](0058-public-subnet-validates-with-code.md) that has every submission tested.

## Context

Every validator tested every submission. A test of Press took up to 21 minutes on the testnet's server. With 256 miners and rounds of an hour, a validator would have needed well over 100 processor cores, and every further miner made it worse. The coordinator checked each submission before that as well, to spare the validators broken ones.

## Options considered

- **Longer rounds or fewer places.** Fewer tests, but also fewer merges and miners turned away.
- **A cap on the tests of a project per round.** Simple, but it tests submissions that cannot win.
- **An estimate of each score from its code.** Which tests pass cannot be told from reading code.
- **The miner's own score.** Every miner can run the same check before submitting, so each already knows it.

## Decision

- A submission's manifest names the score its miner's own check gave.
- In each project, validators test the submission with the highest claim first, on equal claims the earliest. They stop once the best score found is as high as the next claim, as nothing below can win then.
- The rest is untested: no score that round, and it stays in line as before.
- A claim that is not true when tested twice scores 0. An [anti-cheat](../scoring.md#anti-cheat) adds up how far each miner's claims are too high, and blacklists those who keep at it by itself. One wrong claim shuts nobody out.
- The coordinator no longer tests anything before the validators do. It looks only at whether a change applies and stays in its project. A round's winner goes through every check before it merges, as before.

## Consequences

- A round costs about one test per project, however many miners take part.
- Miners are paid for work that was tested, which is mostly the winner's. A miner whose work waits has its turn once better work has merged.
- A claim is judged on the commit its miner measured on when something the project's checks read has changed on main since. Otherwise a miner could start from an old commit to be judged by nothing.
- Speedups differ between processors. `miner check` claims three quarters of a speedup's value, so an honest claim holds on every validator.
- A submission without a claim is refused. `miner submit` sends only a change that `miner check` has checked as it is.
