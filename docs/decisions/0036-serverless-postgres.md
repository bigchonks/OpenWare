# D36: Neon Postgres through Hyperdrive

Status: accepted.

## Context

Accounts, passkeys, sessions and file metadata need a database the Workers can reach. The roadmap names serverless Postgres; Cloudflare's own D1 is SQLite.

## Decision

Production uses Neon, reached from the Workers through Cloudflare Hyperdrive. Local development and tests use plain Postgres in Docker through the same Hyperdrive binding, which wrangler points at a local connection string. File contents go to R2; Postgres holds only metadata.

## Consequences

The schema and queries are standard Postgres, testable on this machine. A second provider besides Cloudflare is needed at launch.
