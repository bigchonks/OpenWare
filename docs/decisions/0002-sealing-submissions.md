# D2: Sealing submissions

Status: accepted

## Context

Submissions must stay unreadable, including by the owner, until a round closes, and miners must not be able to withhold weak ones.

## Decision

Chain timelock commitments that the chain decrypts on its own when the round closes. The bundle is AES-256-GCM encrypted; the commitment holds the key.

## Consequences

No party can peek or withhold. Commitment space limits the round length floor.
