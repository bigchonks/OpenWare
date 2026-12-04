# D24: Shared fixtures

Status: accepted

## Context

Criteria name input files, such as alpha.pdf. Miner tests, the browser agent and benchmarks need the same files. Binary files in patches are rejected, so miners cannot add their own.

## Decision

Each project has owner-maintained input files in `product/fixtures/<project>/`. Miner tests load them with `fixtureFile()` from `@openware/e2e`, the browser agent offers them in file pickers, and benchmarks fall back to them when no hidden input set is configured.

## Consequences

Criteria and tests refer to the same named files. Hidden benchmark inputs stay with validators, so miners cannot tune for them.
