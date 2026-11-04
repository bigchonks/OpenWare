# D12: Copies

Status: accepted

## Context

Miners can read submissions once their round closes, and could resubmit that work as their own. Checking every pair of submissions would be expensive.

## Decision

Similarity is checked only for submissions above a score threshold, against high-scoring submissions from other coldkeys revealed within a configurable window. Above `reduce_from`, value falls in proportion to similarity, reaching 0 for an exact copy. Similarity never sets a score to 0 or adds a penalty on its own. Submissions in the same round are sealed until it closes, so miners who reach the same solution in one round are all its original authors and are not compared with each other.

## Consequences

Checks stay cheap, and copying earlier work earns little or nothing. One miner can submit the same work in one round through several coldkeys; each extra coldkey costs a registration, and winners take the largest share, so this does not pay well. A miner trust score that falls with repeated similar submissions may address it later.
