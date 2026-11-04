# D27: Loop tests with scripted evidence

Status: accepted

## Context

A full harness evaluation builds and runs browsers for minutes per submission. The round loop needs many rounds with several submissions each, on a 4-CPU machine, and no model key is configured.

## Decision

The harness has a scripted mode: test outcomes and agent verdicts come from a JSON file, and every other stage runs as usual, including rebase, scope, similarity and scoring. Loop tests and the end-to-end test use it. Phase 2 tests cover the sandbox and agent stages.

## Consequences

The coordinator loop tests run in seconds and the 20-round end-to-end test in minutes. Reports say which mode produced them, so scripted results cannot pass as real ones.
