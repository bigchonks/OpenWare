# D68: The dev sim has one site

Status: accepted. Amends [D42](0042-development-sim.md) and the dev sim's part of [D66](0066-ai-security-review-in-the-owner-checks.md).

## Context

The dev sim copied the public platform's two steps: merges went to staging, shown on dev-staging.openware.app, and the owner promoted staging to production, shown on dev.openware.app, after a bigger test and an AI security review. The owner never promoted, so dev.openware.app showed the apps as they were when the sim started. Nothing else read the sim's production: testnet takes the sim's staging, and the testnet's own promotion is separate code in the release service and the coordinator, so the sim's button rehearsed nothing. Two sites made it unclear which one showed the latest work.

## Decision

- **One site.** The sim publishes each staging head and promotes it at once, so `https://dev.openware.app` always shows staging. dev-staging.openware.app is retired. The release service keeps its staging and production releases, as the public platform needs both; on this server no host shows the staging release.
- **No production branch.** The sim's repository has `staging` and the miners' refs only. Built trees of older staging heads are not kept for publishing again.
- **The full test, on demand.** What the promotion ran first, every check, the repository's own checks and each project's browser tests in three browsers on a clean build, stays as the full test. The owner runs it from the owner page or with `openware-devsim full-test`; it reports and changes nothing.
- **No release-time AI review in the sim.** The AI security review stays in the winner check of every merge. The public platform's review before production is unchanged.

## Consequences

- Desktop apps packaged by the sim have the Stable update channel only, since the environments file lists one site.
- Owner updates and direct merges, which skip the winner check, are no longer reviewed by a model on the sim.
- The full test does not stop anything from reaching the site: a failure is for the owner to act on.
