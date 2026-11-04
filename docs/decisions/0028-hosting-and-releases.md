# D28: Hosting and releases

Status: accepted

## Context

Miners merge tool changes continuously. Each tool must run on its own origin, update without redeploying the shell, go to staging on every merge and reach production on a schedule, with instant rollback. Hosting must cost as little as possible and scale with demand. Everything is built and tested locally before anything is hosted.

## Decision

Cloudflare for all hosting:

- After each merge, the changed tool is built from source in the offline sandbox image and stored in R2 under its content hash. Builds never change once stored.
- One Worker serves every tool origin (`*.<tools-domain>`), mapping the subdomain to the tool's build and adding the CSP and headers from `packages/tool-build`.
- Each environment has a release manifest listing each tool and its build hash. The shell reads it at runtime. Staging's manifest changes on every merge. Promotion copies it to production, and rollback restores an earlier manifest.
- The shell is a static site. APIs for accounts, storage and billing are Workers, with Postgres on a serverless provider and user files in R2.
- Locally, the same stack runs under Cloudflare's local runtime.

## Consequences

Serving tools costs storage and requests only, with no egress fees. Releasing, promoting and rolling back are each a manifest change. The build that ships is made from the merged source in the same sandbox the harness uses. The platform depends on one provider; builds and manifests are plain files, so moving elsewhere means replacing the Worker.
