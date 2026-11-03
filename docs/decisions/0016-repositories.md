# D16: Repositories

Status: accepted

## Context

Product, platform and subnet code could live in one or several repositories.

## Decision

One monorepo. Miners change only tools/**, enforced by the scope gate and checked again at merge.

## Consequences

Changes across the SDK, schemas and harness land in one commit. Two independent checks keep miner code away from scoring code.
