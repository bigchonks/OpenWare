# D19: Dependency references

Status: accepted

## Context

package.json files could reference versions, ranges, workspace protocols or catalog entries.

## Decision

Every package.json dependency, internal or external, uses catalog:. The pnpm catalog holds exact versions and workspace: entries.

## Consequences

One rule to enforce. Every version lives in pnpm-workspace.yaml.
