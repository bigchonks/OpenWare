# D31: Platform and development side

Status: accepted. Changes [D30](0030-release-uploads.md): uploads now go to the release service, not the site Worker.

## Context

The platform is the product users see. The subnet and its tooling are the development cycle that changes it. In Phase 5 the platform's site Worker also held the release admin API, the promotion cron and a release console, and the coordinator forwarded release controls to it. The front-facing product held operating controls over its own development, and it could not be reasoned about without the subnet.

## Decision

- The platform (site and tools Workers, the shell) only reads the releases bucket and serves what it holds. Its code has no write access to the bucket and no admin API.
- A separate release service Worker (`services/releases`) is the only writer of the bucket. It holds the release API, the promotion cron, rollback and turned-off tools. The releaser uploads to it.
- The subnet site (`apps/subnet-site`) is the one site for everything about the development cycle: public pages for the ledger, rounds, spec state, scores and guides, and the owner page with emergency and release controls. It calls the coordinator and the release service directly.
- The coordinator no longer forwards release controls, and turning off a tool is a release control, not a coordinator control.
- The bucket layout is the contract between the two sides; the platform package defines it and the read side.

## Consequences

If the subnet stopped, the platform would keep serving its current releases unchanged. Release actions are no longer recorded in the coordinator's ledger, which records only decisions that affect rewards; each release keeps its own history in the bucket. The owner page needs two tokens: the coordinator's and the release service's.
