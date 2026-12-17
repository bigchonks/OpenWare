# D42: Development sim

Status: accepted. [D50](0050-validation-runs-code.md) replaces the browser acceptance tests with code tests, and adds the winner check. [D68](0068-dev-sim-has-one-site.md) drops promotion: the sim has one site, and the bigger test runs on demand.

## Context

The subnet's round loop needs the chain, wallets, the coordinator and the Docker sandbox, and its value checks use a browser agent and an LLM review. To find out whether the development process itself (an owner's spec and docs, miners with coding agents, automated validation, staging and promotion) produces good, working, professional software, the owner needs something smaller: one server, a miner on the owner's own PC, and validation that is fast, open and the same on both sides.

## Options considered

- **The full subnet on a local chain.** Tests everything at once, but every round pays for chain setup, sealing and the sandbox, and the AI-based checks hide whether the deterministic rules alone are good enough.
- **Submissions as uploaded bundles.** Needs a custom format and endpoint, and a second way to fetch the base.
- **Pipelined rounds like the subnet.** Faster when many submissions arrive, but stale bases and rebase conflicts become part of every result, and builds compete with evaluations for the host's CPUs.
- **One round clock for every project, as in the subnet ([D10](0010-merges-per-round.md)).** Simple, but each project's next round waits for every project's evaluation and base tests, and each new project makes every project's wait longer.

## Decision

A separate package, `openware-devsim`, runs sequential rounds on one bare git repository built from the owner's working tree. Each project has rounds of its own, on its own clock (added 2026-11-12): a project's next round opens as soon as its own evaluation is done and its results on the staging head are ready, whatever other projects are doing. A project's results stand while staging changes only other projects' files, and a merged project's base takes the winning check's first run, so a round waits only for tests its own code needs. Miners push commits to their own refs over git smart HTTP; a pre-receive hook keeps each miner to its own refs while that project's round is open. Every route, git included, needs a key. The agent miner's work goes on through a project's later rounds while their base stays the same, and each passing state goes into whichever round is open, so the round length does not cap the agent's time (added 2026-11-12).

Validation is deterministic. Owner-written acceptance tests, one Playwright test per spec criterion or bug and titled with its id, decide which criteria a change meets. The gates are the harness's own steps, rendered as argument lists and run without Docker by `openware_harness.local`, so the miner's local check and the validator run the same commands. The value is the harness's criterion and bug values for newly passing acceptance tests, times a quality factor from the complexity of the functions the change adds or modifies, new axe-core violations and the miner's own proving tests; duplicated code is already a hard gate through the ratchet. One winner per project merges into staging. Promotion runs a bigger test on a clean build in three browsers, then promotes through the platform's release service.

## Consequences

No chain, wallet, coordinator, sandbox or model is needed to try the process, and every result can be reproduced from the repository and the report. Miners can fit a change to the visible acceptance tests; the bigger test, the quality components and the owner's look at staging catch some of this, and AI checks can later cover edge cases on top. Unit tests and builds run miners' code on the server without a sandbox, which is accepted while the only miners are the owner's. Existing browser test files change only where the same change makes an acceptance test of that feature newly pass, or when the owner retires them, so that "every test that passed on the base still passes" keeps its meaning without freezing a miner's mistake. Bases run in Firefox and WebKit as well as Chromium, so a criterion broken in one browser stays open and rounds can fix it before promotion.
