# D30: Release uploads

Status: accepted

## Context

The releaser must put each new build into R2 and update the staging release. It runs from the subnet image, which has no Node. Wrangler's R2 commands upload one file per call, a few seconds each, and need a Cloudflare API token that can write anything in the bucket.

## Decision

The releaser uploads through the site Worker's admin API, which the dashboard's promotion and rollback controls need anyway:

- A build is sent in one `multipart/form-data` request. The Worker recomputes its build id from the files, refuses a mismatch, and never overwrites a stored build.
- A staging release is accepted only when every build it lists is already stored.
- The admin token cannot change production except through promotion and rollback.

## Consequences

Local and hosted uploads use the same code path, with no Node and no Cloudflare credentials on the releaser. Every stored build matches its name. The admin token is a secret of the site Worker, held by the releaser and the coordinator.
