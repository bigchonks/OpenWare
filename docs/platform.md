# Platform

The platform hosts the shell and every tool. Each merge is built from source, published to staging with no manual step, and promoted to production on a schedule the owner sets. Rolling back is one step. Everything runs locally on Cloudflare's local runtime, the same stack production will use ([D28](decisions/0028-hosting-and-releases.md)).

## Summary

- **Builds.** After each merge, the releaser builds main in the offline harness sandbox image and publishes every tool whose build changed. A build is named by a hash of its files and never changes once stored.
- **Releases.** A release lists every tool and the build to load. Staging gets a new release after each merge. Production gets a copy of staging when promoted.
- **Serving.** The site Worker serves the shell and the current release. The tools Worker serves each tool on its own origin, from storage, with the strict headers from `packages/tool-build`.
- **Updates.** The shell reads the release at runtime. An open tool keeps its build. Opening the tool again loads the newest build.
- **Control.** The owner promotes, rolls back and sets the schedule from the dashboard. Turning off a tool on the coordinator removes it from every environment within seconds.

## Parts

| Part | Code | Role |
|---|---|---|
| Site Worker | `services/platform/src/workers/site.ts` | Shell files, `/releases/current.json`, the admin API, the hourly promotion cron |
| Tools Worker | `services/platform/src/workers/tools.ts` | Every tool origin in every environment |
| Releaser | `subnet/releaser` | Watches main, builds it, uploads changed builds, publishes staging |
| Shell | `apps/shell` | Reads the release, hosts tool frames, catalog, tool pages, files, settings |
| Local server | `services/platform/src/local/server.ts` | The same request handlers on Node, for the harness sandbox |
| Dashboard | `apps/dashboard` | Release state, promotion, rollback and schedule, through the coordinator |
| Release console | `apps/shell/public/console` | The same controls at `/console/` on the site, straight through the admin API, for deployments without the coordinator |

Both Workers and the local server share one set of request handlers (`site-handler.ts`, `tools-handler.ts`), so the harness tests tools with the routing and headers production uses.

## Environments

Each environment has a shell origin and a tool origin pattern, set in `ENVIRONMENTS` in both `wrangler.site.jsonc` and `wrangler.tools.jsonc`. The local values are:

| Environment | Shell | Tools |
|---|---|---|
| production | `http://app.localhost:4173` | `http://<tool>.tools.localhost:4174` |
| staging | `http://staging.app.localhost:4173` | `http://<tool>.staging-tools.localhost:4174` |

The site Worker picks the environment from the request's host. Hosts are compared without the scheme, because a tunnel or proxy that ends TLS hands the runtime plain HTTP; response headers always use the configured origins. A tool frame loads `<tool origin>/<build id>/`, and the tool's `frame-ancestors` allows only its own environment's shell. Opening a bare tool origin redirects to the tool's page in the shell.

The shell's `frame-src` uses a wildcard when `{tool}` is a whole leftmost label, as in `https://{tool}.tools.example`. A pattern such as `https://tool-{tool}.example` has no valid CSP wildcard, so `frame-src` lists each tool in the current release instead; a newly added tool then opens after the shell page reloads.

## Build ids

A build id is the first 32 hex characters of a SHA-256 over one line per file, sorted by path:

```
<sha256 of the file> <path relative to dist/>\n
```

Paths are ASCII and no segment starts with a dot. `services/platform/src/build-id.ts` and `subnet/releaser/src/suite_releaser/build_id.py` both compute it, and both check the same test vector. The Worker recomputes the id of every upload and refuses files that do not match.

## Storage layout

One R2 bucket, `suite-releases`:

| Key | Holds |
|---|---|
| `builds/<tool>/<build>/files/<path>` | Build output, never changed once stored |
| `builds/<tool>/<build>/build.json` | File list with hashes; written last, so a build exists once this does |
| `releases/<env>/history/<id>.json` | Every release made for the environment |
| `releases/<env>/current` | Id of the release the environment serves |
| `releases/production/promoted` | Id of the staging release last promoted |
| `config/schedule.json` | Promotion schedule |
| `config/disabled.json` | Turned-off tools |

Release manifests follow [`schemas/release.schema.json`](../schemas/release.schema.json). A release id is the creation time in UTC followed by a hash of the tool list, so ids sort in creation order.

## Release flow

1. A merge moves main.
2. The releaser fetches main and builds it in the sandbox image with the same base build the harness uses (`ensure_built`). It reads each tool's manifest with `suite registry`.
3. For each tool, the releaser computes the build id of `tools/<id>/dist`. A new id is uploaded. An unchanged id keeps the commit it was first built from.
4. The releaser posts the tool list as the new staging release. A list equal to the current one makes no new release.
5. Every hour, the site Worker's cron checks the schedule. In a listed hour, it copies staging to production, unless that staging release was already promoted.
6. A rollback points an environment back at an earlier release. A scheduled promotion does not re-promote the staging release that was rolled back, so production stays on the restored release until staging changes. A promotion the owner starts always runs.

The releaser also copies the coordinator's turned-off tools (`GET /v1/controls`) to the platform. A turned-off tool disappears from the shell and its origin answers 404, in every environment, without changing any release.

## Updates in the shell

The shell fetches `/releases/current.json` on load, and again on focus or navigation when the last fetch is more than 10 seconds old. An open tool frame stays on the build it opened with, because every stored build of a served tool remains reachable. When a newer build exists, the tool page offers **Load new version**. Opening the tool again loads the newest build. A tool that is turned off is removed from the page.

## Admin API

Served by the site Worker under `/admin/`, with `Authorization: Bearer <ADMIN_TOKEN>`. The releaser and the coordinator use it.

| Request | Does |
|---|---|
| `GET /admin/state` | Each environment's current release and last 20 release ids, the schedule, the last promoted id and turned-off tools |
| `GET /admin/builds/<tool>/<build>` | The build's file list, or 404 |
| `PUT /admin/builds/<tool>/<build>` | Uploads a build as `multipart/form-data`, one part per file named by its path. Refused unless the files hash to `<build>`. Never overwrites |
| `POST /admin/releases` | `{commit, tools}`: a new staging release. Every build must already be uploaded |
| `POST /admin/promote` | Copies staging to production now |
| `POST /admin/environments/<env>/rollback` | `{release?}`: points the environment at `release`, or at the release before the current one |
| `PUT /admin/schedule` | `{enabled, hours_utc}`: hours (0 to 23, UTC) at which the cron promotes |
| `PUT /admin/disabled` | `{tools}`: tools to stop serving |

The coordinator forwards promotion, rollback and schedule changes from the dashboard (`POST /v1/admin/releases/promote`, `/rollback`, `/schedule`) and records each one, with its reason, in the public ledger. It reads `SUITE_RELEASE_API` and `SUITE_RELEASE_TOKEN`.

## Run locally

Build first (`pnpm build`), then:

```sh
pnpm stack
```

This starts both Workers under Cloudflare's local runtime, publishes the working tree's builds to staging and production, and fires the promotion cron at the top of every hour, which local development does not do on its own. Open http://app.localhost:4173 or http://staging.app.localhost:4173. The admin token is `local-admin`. State persists in `services/platform/.wrangler/state`; pass `--fresh` to start empty.

To publish again after rebuilding a tool, run `pnpm --filter @suite/platform publish:local` (add `--promote` to update production too).

To trigger the cron by hand: `curl "http://127.0.0.1:4173/cdn-cgi/local/scheduled?time=<epoch ms>"`.

The release console is at http://app.localhost:4173/console/ (token `local-admin`).

`stack.ts` also takes `--environments <file>` (a JSON list replacing the local environments), `--site-port` and `--tools-port`, to serve other hostnames, for example behind a Cloudflare Tunnel.

## Tests

| Test | Covers | Run |
|---|---|---|
| `services/platform/test` | Admin API, promotion, rollback, schedule, serving rules, schema, build id vector | `pnpm --filter @suite/platform test` |
| `subnet/releaser/tests` | Build ids, the release loop, turned-off tools | `uv run pytest releaser/tests` |
| `subnet/releaser/tests/test_reproducible.py` | Release builds are byte-identical to harness builds of the same commit | `uv run pytest -m docker releaser/tests/test_reproducible.py` |
| `tests/security`, `tests/accessibility`, `tests/platform` | Phase 1 security tests and update handling, against the Workers | `pnpm e2e` |
| `subnet/e2e/test_platform.py` | A merge on the local chain reaches staging and loads in the shell; scheduled promotion; rollback | `uv run pytest -m full e2e/test_platform.py -s` |

## Hosting

Nothing is hosted before mainnet ([ROADMAP.md](../ROADMAP.md)). To host, each Worker needs its `ENVIRONMENTS` set to the real origins, the site Worker needs the `ADMIN_TOKEN` secret, both need the `suite-releases` bucket, and the tool origin pattern needs a wildcard route to the tools Worker.
