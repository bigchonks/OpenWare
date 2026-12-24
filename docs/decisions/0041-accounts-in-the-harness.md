# D41: Accounts in the harness

Status: accepted. Since [D74](0074-accounts-without-passkeys.md) tests sign up by email instead of with a passkey.

## Context

Browser tests sign in with `signIn` from `@openware/e2e`, which creates an account through the accounts API with a software passkey. The harness served the shell through the platform's local server, which had no accounts service, so `/api/` answered 404 and every test that signs in failed there, on main and on every candidate. The example app's account tests are such tests. The sandbox has no network and a read-only root file system, and it runs as the host's uid, or 1000 when the host is root, which may have no entry in `/etc/passwd`.

## Options considered

- **Real PostgreSQL in the sandbox image.** The accounts handler, its store and its migrations run unchanged against the same engine as production.
- **PGlite in the server's process.** PostgreSQL compiled to WebAssembly needs no system packages, but it is a new npm package and a second database driver beside postgres.js.
- **An in-memory store.** Small and fast, but a second implementation of the store, which can behave differently from the real one and has to be kept in step with every migration.

## Decision

The sandbox image installs PostgreSQL 17, the version the local stack and the accounts unit tests run, in a layer after Chromium, and creates a cluster when the image is built. Debian bookworm itself ships only PostgreSQL 15, so the package comes from the PostgreSQL project's Debian repository for bookworm, checked against the signing key that Debian's `postgresql-common` package ships. `tests/harness/serve.sh` copies that cluster to `/tmp` and starts it on its first call in a container, listening only on a Unix socket in `/tmp` with trust authentication. Each shell it serves gets its own database. The platform's local server takes `--accounts <postgres url>`, applies the accounts migrations and serves `/api/` through the same handler and store as the accounts Worker, with cookies for plain HTTP, cloud file contents kept in memory and usage events dropped. Without PostgreSQL, `serve.sh` warns and serves without accounts.

## Consequences

The PostgreSQL layer adds 232 MB to the image, about 4% of it, mostly the LLVM library the server package depends on. Copying the ready cluster, starting it and creating a database takes about 0.5 to 0.75 seconds, and at most 1.2 seconds in our measurements; the first `serve.sh` call in a container takes about a second longer than later ones, migrations included. Running `initdb` at start instead took 1.7 to 2.4 seconds and fails for a uid with no `/etc/passwd` entry, because `initdb` looks the user up and the server does not. Containers also map `app.localhost` to 127.0.0.1, because Playwright's request API, which `signIn` uses, resolves the shell's host through the system rather than the browser. Tests that sign in run on the same database engine and store code as production, and on the same PostgreSQL version as the local stack and the accounts unit tests, so there is no second store to maintain and no older version for migrations to support. A docker-marked test in `subnet/harness/tests/sandbox` covers `serve.sh` in the image.
