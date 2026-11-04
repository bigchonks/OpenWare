# D23: Ratchet metrics

Status: accepted

## Context

The ratchet fails a submission that makes an architecture metric worse than main. Some metrics, such as the largest file, the deepest import chain, exports in `shared/` and average complexity, grow with almost any new feature, so gating on them would fail most feature work.

## Decision

`product/scoring.yaml` lists the gated metrics under `ratchet.gated`. The default gates duplicated lines, import cycles and baseline entries. The other metrics feed the quality factor: complexity and duplication changes are two of its four components.

## Consequences

Feature work is not blocked by growth that comes with any new code. The owner can gate more metrics by editing one list, with no code change.
