# D34: Audit findings go to the owner

Status: replaced by [D66](0066-ai-security-review-in-the-owner-checks.md), which makes the review part of the winner check and of the promotion to production. Refines [D4](0004-human-review.md).

## Context

The plan had the continuous post-merge security audit file its findings as bugs automatically. With the owner deciding every task ([D32](0032-bugs-in-the-spec.md)), a model should not add tasks on its own.

## Decision

After each merge, the coordinator runs the pinned model over the merged diff 3 times against `product/audit-rubric.md`. The audit's severity is the median of the runs' highest findings. Findings appear on the subnet site's owner page and raise the merge's risk; they never block a merge and never become tasks. The owner decides whether to list a bug, revert the merge or turn off the tool.

## Consequences

A finding costs nothing until the owner acts on it. No merge waits for the owner, as D4 requires.
