# D1: Where code runs

Status: accepted

## Context

Tool software needs a default runtime that keeps hosting costs low and user data local.

## Decision

Code runs in the browser. A feature runs on a server only when it has a real reason, such as full-quality video export.

## Consequences

Serving a user costs almost nothing. Heavy features need server render workers (Phase 7).
