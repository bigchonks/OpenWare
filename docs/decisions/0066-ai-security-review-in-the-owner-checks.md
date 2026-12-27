# D66: The AI security review is part of the owner's checks

Status: accepted. Replaces [D34](0034-audit-reports-to-the-owner.md); amends [D65](0065-audit-model-on-the-owner-page.md). [D68](0068-dev-sim-has-one-site.md) removes the dev sim's promotion and its review.

## Context

The security audit ran after a change was already on main and only reported to the owner page ([D34](0034-audit-reports-to-the-owner.md)): it could not stop a merge or change a score, and testnet's daily promotion to production ran no check at all. The owner wants two AI checks: one in the post-validation checks of every merge, able to affect the merge and the miner's score, and one on the final staging version before production.

## Decision

- **Winner check.** The AI model reviews each round winner's change as the last step of the winner check ([D50](0050-validation-runs-code.md)), once everything else in the check passed. A high or critical finding is a high issue: the winner is not merged, loses the penalty for a high issue, and the next best goes through the check. Medium and low findings are shown to the owner and block nothing. A model that cannot be reached is a check that cannot run. Validation stays code: only the owner's side runs the review, so no validator needs a model.
- **Before production.** Once before each scheduled promotion, the coordinator reviews each tool whose staging build is new to production, on what changed in the tool's paths since its last review, and stores a verdict with the release service. Until 2026-12-27 it reviewed every new staging build, on everything since production: with many merges a day that read the same code again and again, 15,000 requests in five days. A scheduled promotion takes a tool's new build only once its review passed; a held or waiting tool stays at production's build, and the other tools are promoted. Promote now on the owner page still sends staging as it is.
- **The dev sim** runs the same review in its winner check and in its promotion's bigger test, with a model set on its own owner page. A high or critical finding fails the project there, and the sim's promotion stays all or nothing.
- **One rubric.** `product/audit-rubric.md` covers browser and native tools, and is public, like every other check.
- **No model, no review.** Without an AI model, winners merge unreviewed and no changed tool is promoted on schedule, so a missing model holds production back rather than letting unreviewed code through.

## Consequences

- A model's judgement can now cost a miner the high penalty. Only high and critical findings do, so a disputed medium finding never blocks an honest change.
- The review adds 3 model requests per round winner that passes the rest of the check, and 3 per changed tool before production, more for a change too long for one request.
- Owner merges are reviewed before production, since they skip the winner check ([D59](0059-direct-merges.md)).
- A model outage stops merges of every project and the promotion of changed tools until it answers again.
