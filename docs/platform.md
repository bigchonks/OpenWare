# Platform

The platform is the product: the shell and every tool, served to users. It only reads releases and serves them. Releases are made on the development side: each merge is built from source by the releaser, published to staging by the release service with no manual step, and promoted to production on a schedule the owner sets. Rolling back is one step. Everything runs locally on Cloudflare's local runtime, the same stack production will use ([D28](decisions/0028-hosting-and-releases.md), [D31](decisions/0031-platform-and-development.md)).

## Summary

- **Builds.** After each merge, the releaser builds main in the offline harness sandbox image and publishes every tool whose build changed. A build is named by a hash of its files and never changes once stored.
- **Releases.** A release lists every tool and the build to load. Staging gets a new release after each merge. Production gets a copy of staging when promoted.
- **Serving.** The site Worker serves the shell and the current release. The tools Worker serves each tool on its own origin, from storage, with the strict headers from `packages/tool-build`.
- **Updates.** The shell reads the release at runtime. An open tool keeps its build. Opening the tool again loads the newest build.
- **Control.** Releases are managed outside the platform, by the release service, the only writer of the releases bucket. The owner promotes, rolls back, sets the schedule and turns tools off from the subnet site's owner page. The platform's Workers only read the bucket and serve what it holds, so the platform keeps serving its current releases whatever happens to the subnet.

## Parts

| Part | Code | Role |
|---|---|---|
| Site Worker (platform) | `services/platform/src/workers/site.ts` | Shell files and `/releases/current.json`, read from the bucket |
| Tools Worker (platform) | `services/platform/src/workers/tools.ts` | Every tool origin in every environment, read from the bucket |
| Shell (platform) | `apps/shell` | Reads the release, hosts tool frames, catalog, tool pages, files, settings |
| Local server (platform) | `services/platform/src/local/server.ts` | The same request handlers on Node, for the harness sandbox |
| Release service | `services/releases/src/worker.ts` | The release API and the hourly promotion cron; the only writer of the bucket |
| Releaser | `subnet/releaser` | Watches main, builds it, uploads changed builds, publishes staging |
| Subnet site | `apps/subnet-site` | Release state, promotion, rollback, the schedule and turned-off tools, on the owner page |

The platform's Workers and the local server share one set of request handlers (`site-handler.ts`, `tools-handler.ts`), so the harness tests tools with the routing and headers production uses. The platform reads the bucket through `ReleaseReader` (`services/platform/src/store.ts`), which has no write methods; the bucket layout below is the contract between the release service and the platform.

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

Paths are ASCII and no segment starts with a dot. `services/platform/src/build-id.ts` and `subnet/releaser/src/suite_releaser/build_id.py` both compute it, and both check the same test vector. The release service recomputes the id of every upload and refuses files that do not match.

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

The release service writes every key. The platform reads only builds, `releases/<env>/history`, `releases/<env>/current` and `config/disabled.json`.

Release manifests follow [`schemas/release.schema.json`](../schemas/release.schema.json). A release id is the creation time in UTC followed by a hash of the tool list, so ids sort in creation order.

## Release flow

1. A merge moves main.
2. The releaser fetches main and builds it in the sandbox image with the same base build the harness uses (`ensure_built`). It reads each tool's manifest with `suite registry`.
3. For each tool, the releaser computes the build id of `tools/<id>/dist`. A new id is uploaded. An unchanged id keeps the commit it was first built from.
4. The releaser posts the tool list as the new staging release. A list equal to the current one makes no new release.
5. Every hour, the release service's cron checks the schedule. In a listed hour, it copies staging to production, unless that staging release was already promoted.
6. A rollback points an environment back at an earlier release. A scheduled promotion does not re-promote the staging release that was rolled back, so production stays on the restored release until staging changes. A promotion the owner starts always runs.

A tool the owner turns off disappears from the shell and its origin answers 404, in every environment, without changing any release.

## Updates in the shell

The shell fetches `/releases/current.json` on load, and again on focus or navigation when the last fetch is more than 10 seconds old. An open tool frame stays on the build it opened with, because every stored build of a served tool remains reachable. When a newer build exists, the tool page offers **Load new version**. Opening the tool again loads the newest build. A tool that is turned off is removed from the page.

## Release API

Served by the release service under `/admin/`, with `Authorization: Bearer <ADMIN_TOKEN>`. The releaser and the subnet site use it. The site calls it from the browser, so the service answers CORS requests from the origins in its `ALLOWED_ORIGINS` setting.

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

## Run locally

Build first (`pnpm build`), then:

```sh
pnpm stack
```

This starts the release service and both platform Workers under Cloudflare's local runtime, sharing one local bucket, publishes the working tree's builds to staging and production, and fires the promotion cron at the top of every hour, which local development does not do on its own. Open http://app.localhost:4173 or http://staging.app.localhost:4173. The release service listens on http://127.0.0.1:4176 with the token `local-admin`; the subnet site's owner page uses both by default. State persists in `services/releases/.wrangler/state`; pass `--fresh` to start empty.

To publish again after rebuilding a tool, run `pnpm --filter @suite/releases publish:local` (add `--promote` to update production too).

To trigger the cron by hand: `curl "http://127.0.0.1:4176/cdn-cgi/local/scheduled?time=<epoch ms>"`.

`stack.ts` (`services/releases/src/local/stack.ts`) also takes `--environments <file>` (a JSON list replacing the local environments), `--allowed-origins` (subnet site origins, comma separated), `--site-port`, `--tools-port` and `--release-port`, to serve other hostnames, for example behind a Cloudflare Tunnel.

## Tests

| Test | Covers | Run |
|---|---|---|
| `services/platform/test` | Serving rules, environments, build id vector | `pnpm --filter @suite/platform test` |
| `services/releases/test` | Release API, promotion, rollback, schedule, history, schema | `pnpm --filter @suite/releases test` |
| `subnet/releaser/tests` | Build ids, the release loop | `uv run pytest releaser/tests` |
| `subnet/releaser/tests/test_reproducible.py` | Release builds are byte-identical to harness builds of the same commit | `uv run pytest -m docker releaser/tests/test_reproducible.py` |
| `tests/security`, `tests/accessibility`, `tests/platform` | Phase 1 security tests and update handling, against the Workers | `pnpm e2e` |
| `subnet/e2e/test_platform.py` | A merge on the local chain reaches staging and loads in the shell; scheduled promotion; rollback | `uv run pytest -m full e2e/test_platform.py -s` |

## Hosting

Nothing is hosted before mainnet ([ROADMAP.md](../ROADMAP.md)). To host, each platform Worker needs its `ENVIRONMENTS` set to the real origins and the `suite-releases` bucket, and the tool origin pattern needs a wildcard route to the tools Worker. The release service needs the same bucket, the `ADMIN_TOKEN` secret and the subnet site's origin in `ALLOWED_ORIGINS` ([operations guide](guides/operations.md#5-release-service-and-releaser)).
