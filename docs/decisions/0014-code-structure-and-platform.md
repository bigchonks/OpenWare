# D14: Code structure and platform

Status: accepted

## Context

Instructions alone do not keep a code base tidy.

## Decision

structure.yaml rules enforced as gates. The owner provides only the platform (shell, services, SDK) with stable, additive-only interfaces. Miners write all tool code; projects keep their own helpers.

## Consequences

Every file has one correct place. The SDK cannot break tools.
