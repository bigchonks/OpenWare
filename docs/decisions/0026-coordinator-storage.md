# D26: Coordinator storage

Status: accepted

## Context

The coordinator holds rounds, uploads, submissions, reports, spec state, controls and the ledger, and the indexer records chain events. Blobs can be up to 1 MB each.

## Decision

One Postgres database shared by the coordinator and the indexer, with alembic migrations owned by the coordinator. Blobs in an S3-compatible bucket, or a directory for development. SQLite works for development and tests. Main lives in a bare git repository that only the coordinator pushes to.

## Consequences

The coordinator and indexer are stateless processes around one database. The same code runs the unit tests on SQLite and the end-to-end test on Postgres.
