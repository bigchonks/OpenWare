# D43: Features count only when complete

Status: accepted. [D47](0047-priority-groups-and-dependencies.md) replaces the rank with priority groups, so a feature is worth `feature_base / priority`, and adds dependencies.

## Context

Each spec feature has a rank and a list of criteria. A feature's worth was split evenly among its criteria, so each criterion counted on its own. A rank-1 feature with six criteria gave about 17 per criterion, while a rank-8 feature with one criterion gave about 35. In the development sim's first rounds, a submission that completed the rank-8 feature outscored one that met two criteria of the rank-1 feature, so the owner's top priority would be merged last.

## Decision

A feature counts, with its full worth (`feature_base / sqrt(rank)`, or the spec's `weight`), only when every one of its criteria is met: by the submission, or by earlier merges. Meeting some of a feature's criteria is worth nothing. Criteria stay the checklist that defines when a feature is done, and each one is still verified separately. Bugs keep their severity points.

## Consequences

A higher-ranked feature is always worth more than a lower-ranked one. A large feature has to be finished in one submission, unless earlier merges already met some of its criteria. Partial work that merges alongside a completed feature still marks its criteria as met, so a later submission that completes the feature counts its full worth. Claim reports, the sim's score report and the miner's prompt list each feature's state and which criteria are still missing.
