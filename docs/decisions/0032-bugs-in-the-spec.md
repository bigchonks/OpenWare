# D32: Bugs in the spec

Status: accepted. [D45](0045-claims-change-any-tool-code.md) replaces the scope of a fix.

## Context

The plan had anyone file bugs in an issue tracker, with a pinned model setting severity. In the first working version, the owner decides every task miners work on. Validators never choose tasks.

## Decision

Bugs are tasks the owner writes in `product/spec/<project>.yaml`, next to features. Each bug has an id, the feature it is in, a severity and Given, When and Then for the correct behaviour. A bug is open until a merged submission fixes it. A fix claims the bug by id, may change only the bug's feature, and needs a regression test that fails on the base and passes on the candidate. Its value is `bug_severity[severity]` from `product/scoring.yaml`. Fixed bugs are recorded like met criteria, and a revert reopens them.

## Consequences

There is no issue tracker, no public filing and no triage step. Bug changes follow spec changes: versioned in git and applied from the next round. Users and miners who find a bug tell the owner, who decides whether to list it.
