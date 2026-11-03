# D12: Copies

Status: accepted

## Context

Miners may copy revealed submissions.

## Decision

Similarity checked only above a score threshold, against high-scoring submissions from a configurable window. Blatant copies score 0 with a penalty; similar work is scaled down; same-round duplicates keep only the earliest.

## Consequences

Checks stay cheap; copying does not pay.
