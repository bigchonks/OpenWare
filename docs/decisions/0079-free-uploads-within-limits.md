# D79: Uploads are free, within limits on a round's submissions

Status: accepted.

## Context

Every upload was paid with alpha the miner burned. The price rose 15% with each upload by anyone and halved every 30 minutes, to keep validators from being flooded. A flood was never possible: submissions stay sealed until the round closes, and only a miner's last commitment is revealed. The rising price made the fiftieth submission of a busy hour cost hundreds of times what the first did.

Two things could still add up. A submission carried over was evaluated beside the same miner's newer one, up to seven for one project. And with 256 miners on every project, a round could hold more work than validators finish.

## Options considered

- **A flat fee.** Junk costs something, but miners need alpha before they can start, and the coordinator has to follow burns on the chain.
- **Limits and no fee.** Nothing to pay or to follow. One person with several registered hotkeys can take several places, for the price of registering them.

## Decision

- **No fee.** Registering on the subnet is the only cost.
- **One submission per miner and project.** A new one replaces the earlier one, also one carried over from an earlier round.
- **Few projects per miner a round** (`uploads.projects_per_miner`): one at first, three since 2027-01-01, when the subnet went to fewer places.
- **30 miners per project a round** (`uploads.miners_per_project`). The coordinator refuses an upload to a full project at once, so the miner can pick another. Submissions carried over fill the places that new ones leave, best score first.
- **Replaced uploads are deleted.** The newest three stay until the round closes, because a commitment that names one may still be on its way to the chain.

## Consequences

- `miner submit` no longer signs with the coldkey.
- An upload takes a place even when its commitment never arrives.
- Both numbers are first guesses, to be set from the stress tests.
