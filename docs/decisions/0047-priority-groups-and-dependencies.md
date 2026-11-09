# D47: Features in priority groups, with dependencies

Status: accepted.

## Context

Each spec feature had a unique rank, so the owner had to put every feature in one line even when several mattered equally. The rank set the feature's worth, `feature_base / sqrt(rank)`. Features also build on each other in ways the rank did not show. In the PDF toolkit, the Document menu came with Reverse page order (rank 10), while watermark, page numbers and resize add items to that menu and ranked lower. A miner who built one of them first had to invent the menu, and the next miner had to fit around it. Undo's acceptance tests delete a page, so undo could not pass before delete existed. With miners working in parallel on the same base, work done before what it builds on is awkward to merge and to extend.

## Decision

- **Priority groups.** Each feature has a `priority`, 1 the most important. Any number of features can share a group. A feature is worth `feature_base / priority` (100, 50, 33 for the first three groups with the default base), or the spec's `weight`.
- **Dependencies.** A feature can list `depends_on`, the features it builds on. It counts only when each of them is complete: already on main, or completed in the same submission. A feature completed before what it depends on is worth nothing.
- **Checks.** The spec loader rejects a dependency on an unknown feature and features that depend on each other in a loop.
- **Reports.** The miner prompt, the miner CLI, the sim's pages and API, the coordinator's spec endpoint and the subnet site list features by group, with their dependencies. Claim reports and the sim's score report name what a complete feature is still waiting on.

This replaces the unique rank, and the worth formula in [D43](0043-features-count-when-complete.md).

## Consequences

The owner states what matters and what builds on what, and miners build in that order. Building a feature and what it depends on in one submission counts both, so nothing has to wait a round. A feature that was complete before its dependencies landed, for example because it merged alongside other work, never counts later, since it is not newly complete when they land. So out-of-order work never scores. `rank` is no longer accepted in spec files or returned by the APIs, so miners need an updated client.
