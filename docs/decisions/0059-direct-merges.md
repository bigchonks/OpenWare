# D59: The owner's own work merges without a round

Status: accepted. Adds a path beside [D42](0042-development-sim.md), [D50](0050-validation-runs-code.md) and [D58](0058-public-subnet-validates-with-code.md), which stay as they are for every other miner.

## Context

Every change to a tool went through a round: a miner pushed, the round closed on its clock, the validator checked each submission, the winner check ran the interface in three browsers, and only then did the change merge and reach staging. That is right for work the owner did not write. For the owner's own miner it cost two things:

- **Time to see the output.** A change took a round, an evaluation and a winner check to appear on staging, so trying a spec, a prompt or a model took most of an hour for each look.
- **A foundation for a new app.** A tool that has just been added is an empty directory. The owner may want to build it out first, so that miners start from working software, and a round with one submitter and no competition decides nothing.

The owner could already push to the repository by hand, but nothing recorded it, the public spec did not learn which criteria the push met, and the default miner had no way to work without rounds.

## Options considered

- **Shorter rounds.** Still an evaluation and a winner check for every look, and the round length is one setting for every project and every miner.
- **A plain git push by the owner.** Exists. Nothing checks that the push stays in the tool directory or builds, nothing is recorded, and on the public subnet the spec keeps listing criteria as open after the push meets them.
- **Skip the server's build too.** Staging or main would hold a tool that cannot be published, for every project, until a later push repaired it. A change that does not build has no output to look at, so refusing it loses nothing.
- **Keep the static gates.** Lint, structure, types and unit tests would hold back output the owner wants to see, and take minutes longer. They are part of what the path is there to skip.

## Decision

A change of the owner's own reaches the repository at once. It is checked for two things only: it keeps to its project's tool directory, with no dependency, protected or binary file, and the tool builds. No round, no validation test or other gate, no validator, no winner check and no score take part.

- **Development sim.** The owner marks a miner as direct. That miner pushes to `refs/heads/direct/<miner>/<project>` at any time, and each push becomes one commit on staging, which is published as after any merge. A push that is refused leaves staging as it was and says why on the sim's pages. A later push holds the earlier ones, and only the work since the last merged one is applied, so the miner goes on from its own commits. The project's rounds run beside this as before, for every miner.
- **Agent miner.** A project set to direct work has no rounds for the miner. It pushes after every agent run, whether its own check passes or fails, and still runs the check and gives its findings back to the agent. Its work stays on one base through its own merges and moves only when something else changes the project on staging.
- **Public subnet.** `miner merge` sends the owner's change for a project, the same patch `miner submit` builds, with the admin token. The coordinator applies it to main as one commit. The ledger gets a `control` record with the action `owner_merge`, and the spec takes over which criteria and bugs main meets after it. An owner merge is no submission: it has no score and earns no weight.
- **Owner files stay on their own path.** The spec, the validation tests and dependency files reach staging through the owner update and main through the owner's push, as before. A direct merge that touches one is refused.

## Consequences

Staging and main can hold work that fails lint or a validation test. In the sim, a project whose base no longer passes its static steps opens no round until a later push repairs it, and the rounds page says so. The owner chooses when to use the path, and it is the owner's own miner that pays for it.

On the public subnet the owner can change a tool without validators. That was already so through the owner's push to main; the owner merge makes each such change public in the ledger, with its commit and what it met. Validators' scores and weights do not read the record.

A direct merge lists nothing under What's new, as an owner update does: no check ran that says which features it completed.

Not covered: native projects on the public subnet, whose Docker pipeline does not build them ([D49](0049-native-tools.md)), and a main that does not build by itself, which still needs the owner's push.
