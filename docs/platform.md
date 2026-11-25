# Platform

The platform is the product: the shell, every tool and the accounts behind them, served to users. It only reads releases and serves them. Releases are made on the development side: each merge is built from source by the releaser, published to staging by the release service with no manual step, and promoted to production on a schedule the owner sets. Rolling back is one step. Everything runs locally on Cloudflare's local runtime, the same stack production will use ([D28](decisions/0028-hosting-and-releases.md), [D31](decisions/0031-platform-and-development.md)).

## Summary

- **Builds.** After each merge, the releaser builds main in the offline harness sandbox image and publishes every tool whose build changed. A build is named by a hash of its files and never changes once stored.
- **Releases.** A release lists every tool and the build to load. Staging gets a new release after each merge. Production gets a copy of staging when promoted.
- **Serving.** The site Worker serves the shell and the current release. The tools Worker serves each tool on its own origin, from storage, with the strict headers from `packages/tool-build`.
- **Updates.** The shell reads the release at runtime. An open tool keeps its build. Opening the tool again loads the newest build.
- **Accounts.** The accounts Worker signs users in with passkeys and keeps their cloud files and usage events. The site Worker forwards `/api/` on every shell origin to it, so tools never reach it directly.
- **Control.** Releases are managed outside the platform, by the release service, the only writer of the releases bucket. The owner promotes, rolls back, sets the schedule and turns tools off from the subnet site's owner page. The platform's Workers only read the releases bucket and serve what it holds, so the platform keeps serving its current releases whatever happens to the subnet.

## Parts

| Part | Code | Role |
|---|---|---|
| Site Worker (platform) | `services/platform/src/workers/site.ts` | Shell files and `/releases/current.json`, read from the bucket |
| Tools Worker (platform) | `services/platform/src/workers/tools.ts` | Every tool origin in every environment, read from the bucket |
| Accounts Worker (platform) | `services/accounts/src/worker.ts` | `/api/` on every shell origin: passkeys, sessions, recovery codes, cloud files and usage events |
| Shell (platform) | `apps/shell` | Reads the release and hosts tool frames; landing page, app catalog, app details, files, settings and account |
| Suite app (platform) | `apps/desktop` | The desktop program that installs every desktop app; reads `/releases/apps.json` |
| Local server (platform) | `services/platform/src/local/server.ts` | The same request handlers on Node, for the harness sandbox. With `--accounts <postgres url>` it also serves `/api/` through the accounts handler, from that database |
| Release service | `services/releases/src/worker.ts` | The release API and the hourly promotion cron; the only writer of the bucket |
| Releaser | `subnet/releaser` | Watches main, builds it, uploads changed builds, publishes staging |
| Subnet site | `apps/subnet-site` | Release state, promotion, rollback, the schedule and turned-off tools, on the owner page |

The platform's Workers and the local server share one set of request handlers (`site-handler.ts`, `tools-handler.ts`), so the harness tests tools with the routing and headers production uses. The platform reads the bucket through `ReleaseReader` (`services/platform/src/store.ts`), which has no write methods; the bucket layout below is the contract between the release service and the platform.

The tools Worker keeps the current release and the turned-off tools in memory for 5 seconds, so a change reaches tool origins within that time. After those 5 seconds one request reads the bucket again, and the requests that arrive while it does, for up to 2 seconds, are answered from what was read last. While the bucket cannot be read the Worker answers from what it read last, and tries the bucket again on every request. The site Worker reads which release is current on every request and the release itself once, because a stored release never changes; it reads the release for the page's `frame-src` only, not for the page's scripts and styles.

## Environments

Each environment has a shell origin and a tool origin pattern, set in `ENVIRONMENTS` in both `wrangler.site.jsonc` and `wrangler.tools.jsonc`. The local values are:

| Environment | Shell | Tools |
|---|---|---|
| production | `http://app.localhost:4173` | `http://<tool>.tools.localhost:4174` |
| staging | `http://staging.app.localhost:4173` | `http://<tool>.staging-tools.localhost:4174` |

The site Worker picks the environment from the request's host. Hosts are compared without the scheme, because a tunnel or proxy that ends TLS hands the runtime plain HTTP; response headers always use the configured origins. A tool frame loads `<tool origin>/<build id>/`, and the tool's `frame-ancestors` allows only its own environment's shell. Opening a bare tool origin, or any tool page in a tab of its own (the browser sends `Sec-Fetch-Dest: document`), redirects to the tool's workspace in the shell, `/t/<tool>`, so tool code never runs on its own origin outside the shell's frame. The shell's files under `/assets/` have a hash of their content in their names, so the site Worker lets browsers keep them for a year; the shell's page and `/releases/current.json` are checked on every visit. `/robots.txt` lets crawlers in on production only; every other environment answers with `Disallow: /`.

The shell's files carry `Cross-Origin-Opener-Policy: same-origin`. The shell opens no windows, and with this header a page that opened the shell keeps no reference to its window, so a tool's frame cannot post data to that page through `opener`. When an environment's configured origins are `https`, the shell's files and every tool file also carry `Strict-Transport-Security: max-age=31536000`, so a browser that has visited them uses only HTTPS for those hosts for a year. The header names no subdomains, because a deployment may share its domain with other services, and a local stack on `http` origins sends none. `/api/`, the manifest and the update feeds are answered before these headers are added.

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

A tool's entry may carry its `version` and `changes`: its latest versions, newest first, each with a `date` and what it `added` and `fixed` ([D52](decisions/0052-versions-and-in-app-updates.md)). The publisher writes both; the platform stores and shows them. A version is `major.minor` from the tool's manifest, then the number of commits that changed what the tool is built from.

## Desktop tools

A desktop tool is released like a browser tool ([D51](decisions/0051-desktop-downloads.md)). Its build holds one file per system and `downloads.json`, written by `scripts/native-package.sh <tool>`:

| File | System |
|---|---|
| `<tool>-windows-x86_64.exe` | Windows, 64-bit. Not signed yet. |
| `<tool>-linux-x86_64.tar.gz` | Linux, 64-bit: the app's binary in an archive, which keeps it executable |
| `downloads.json` | Each download's `os`, `arch`, `file`, `size` and `sha256`, and its `signature` when packaging had a key |
| `version.txt` | The version compiled into the downloads, when packaging was given one |

A publisher copies `downloads.json` into the tool's release entry as `downloads`, and `version.txt` as `version`, for a desktop tool it has packaged itself; in a browser tool's build the two files mean nothing. The releaser that builds main does not package desktop tools and leaves them out of its releases. The release service refuses a download that is not a file of the uploaded build with that size and hash, and a signed download without a version. The tool origin answers a download with `Content-Disposition: attachment`, also when a tab opens it. Every file of a tool origin carries `Accept-Ranges: bytes` and its build id as `ETag`, and a request with one `Range` is answered with that part of the file (206), so a browser can resume a download that broke off. A request whose `If-None-Match` names the build id is answered with 304 and no file. In the shell, the tool's page at `/apps/<id>` has the downloads.

### Versions and updates

A desktop tool shows its version and updates from inside ([D52](decisions/0052-versions-and-in-app-updates.md)). Both come from the `suite-native` crate ([`packages/native-sdk`](../packages/native-sdk/README.md)), which packaging configures through the environment:

| Variable | Compiled in as |
|---|---|
| `SUITE_APP_VERSION` | The version the tool shows. Without it the tool reports `0.0.0-dev` |
| `SUITE_UPDATE_STABLE`, `SUITE_UPDATE_PREVIEW` | The shell origins of the Stable and Preview update channels: production and staging |
| `SUITE_UPDATE_KEY` | A file with the Ed25519 private key, in PEM. Its public half is compiled in, and each download is signed |

A signature covers the text `suite-update-v1`, the tool's id, the version, the system, the architecture and the file's SHA-256, one per line, and is written in hex.

Each shell origin answers `GET /releases/apps/<tool>.json` for a tool of its current release, without a cache, and 404 for any other tool:

```json
{
  "id": "audio-editor-native",
  "name": "Audio editor (desktop)",
  "version": "0.1.47",
  "page": "https://<shell origin>/apps/audio-editor-native",
  "changes": [{ "version": "0.1.47", "date": "2026-11-14T18:35:20+00:00", "added": ["..."], "fixed": [] }],
  "downloads": [{ "os": "windows", "arch": "x86_64", "url": "https://<tool origin>/<build>/<file>", "size": 123, "sha256": "...", "signature": "..." }]
}
```

`version` is `null` for an entry without one. A tool offers the feed's version when it is greater than its own. It installs a download only after checking its signature with the compiled-in key and its SHA-256, and otherwise offers the app's page. A feed read over HTTPS can name only HTTPS addresses for `page` and a download's `url`; plain HTTP is for a site on the same computer, as the local stack is. Installed tools read this address for as long as they exist, so its fields are only ever added to.

Packaging for Windows needs the `x86_64-pc-windows-gnu` Rust target and the MinGW compiler (`gcc-mingw-w64-x86-64`). Without them the script packages Linux alone. `scripts/native-package.sh <tool> windows` packages one system. The script removes the tool's `dist` folder before it builds, so the folder only ever holds what the last run packaged, and a run that packages no system leaves none. It signs each download for the tool's folder name, which is its id.

## The Suite app

The Suite app is the desktop program that installs, opens, updates and removes every desktop app ([D56](decisions/0056-suite-app.md), [`apps/desktop`](../apps/desktop/README.md)). It is owner code, as the shell is. Its window is dark only and wears the shell's look, and its search finds apps as the shell's does, from the same topics file ([D57](decisions/0057-dark-shell-and-similar-search.md)).

A release carries it as the entry `suite` in its list of tools, with downloads, a version and signatures, exactly as a desktop tool's. The registry refuses a tool with that id. Its downloads are served from the tool origin of `suite`, and its own update feed is `/releases/apps/suite.json`.

Each shell origin answers `GET /releases/apps.json`, without a cache, for the Suite app to list the apps:

```json
{
  "environment": "production",
  "apps": [
    {
      "id": "audio-editor-native",
      "name": "Audio editor (desktop)",
      "description": "...",
      "project": "audio-editor-native",
      "version": "0.1.47",
      "page": "https://<shell origin>/apps/audio-editor-native",
      "changes": [],
      "downloads": [{ "os": "windows", "arch": "x86_64", "url": "...", "size": 123, "sha256": "...", "signature": "..." }]
    },
    {
      "id": "pdf-toolkit",
      "name": "PDF toolkit",
      "description": "...",
      "project": "pdf-toolkit",
      "version": "0.4.8",
      "page": "https://<shell origin>/apps/pdf-toolkit",
      "open": "https://<shell origin>/t/pdf-toolkit",
      "changes": [],
      "downloads": []
    }
  ]
}
```

Each app is its update feed with its `description` and `project`. A browser app has `open`, the address it opens at, and no downloads. The Suite app and turned-off tools are left out. Installed copies read this address for as long as they exist, so its fields are only ever added to.

In the shell, the Suite app is not one of the apps: the catalog, the featured apps and **Open with** leave it out. The landing page has **Suite for desktop** with the download for the visitor's system, `/apps/suite` has every download and what is new, and a desktop app's page names the Suite app under its downloads.

Packaging and publishing are two commands, run where the signing key is:

```sh
scripts/suite-package.sh --environments <environments.json> --key <update-key.pem>
pnpm --filter @suite/releases publish:local --only suite
```

`scripts/suite-package.sh` works out the version, takes the production shell as the Stable update site and the staging shell as Preview, and runs `scripts/native-package.sh suite`, which writes `apps/desktop/dist`. `--only suite` uploads that build and adds the entry to the staging release, keeping every other entry whoever published it; `--api` and `--token` name another release service than the local one. The entry reaches production with the next promotion. `pnpm stack --publish` includes a packaged Suite app with the working tree's builds. The releaser and the development sim do not package it and keep the entry they find.

## Release flow

1. A merge moves main.
2. The releaser fetches main and builds it in the sandbox image with the same base build the harness uses (`ensure_built`). It reads each tool's manifest with `suite registry`.
3. For each tool, the releaser computes the build id of `tools/<id>/dist`. A new id is uploaded. An unchanged id keeps the commit it was first built from, when that commit is in main's history; a staging entry published by hand from another commit takes the built commit. Build output that holds a link, or that the release service refuses, is not released: that tool stays at the build staging has and the other tools go ahead ([subnet.md](subnet.md#releaser)).
4. The releaser posts the tool list as the new staging release. A list equal to the current one makes no new release.
5. Every hour, the release service's cron checks the schedule. In a listed hour, it copies staging to production, unless that staging release was already promoted.
6. A rollback points an environment back at an earlier release. A scheduled promotion does not re-promote the staging release that was rolled back, so production stays on the restored release until staging changes. A promotion the owner starts always runs.

A tool the owner turns off disappears from the shell and its origin answers 404, in every environment, without changing any release.

## The shell

The shell (`apps/shell`) is a single-page app that the site Worker serves on every shell origin. Its pages:

| Address | Page |
|---|---|
| `/` | Landing page: what Suite is, featured apps from the current release, and links to the catalog and to an account |
| `/apps` | The app catalog, with a search, one filter per project and **Recently used**. The search and filter stay in the address as `?q=` and `?category=` |
| `/apps/suite` | The Suite app's downloads and what is new ([The Suite app](#the-suite-app)) |
| `/apps/<id>` | An app's details: what it can do, a privacy note, its version, build, source commit and release date, and a button that opens it. A desktop app has its downloads instead: a button for the visitor's system, and every download with its size and SHA-256. **What's new** lists what each version added and fixed, the newest open and earlier versions folded |
| `/t/<id>` | The app workspace: a compact app bar above the app's frame. Tool origins redirect here and the harness opens it, so this address does not change. A desktop app's address here leads to its details |
| `/files` | Files in two tabs: **On this device**, each app's scratch files in this browser, and **Cloud**, the signed-in account's cloud files |
| `/settings` | The language of the apps, the storage each app uses in this browser, and the environment and release the site serves |
| `/account` | Sign up or sign in with a passkey, or sign in with a recovery code. Signed in, it shows the profile, cloud storage use, passkeys, recovery codes and **Sign out** |

`/tools/<id>`, the old address of an app's page, redirects to `/apps/<id>`. Any other address shows **Page not found**. Each page sets the document title and, after a navigation, moves focus to its heading, or to the app area in the workspace. Focus is also moved when an action removes the control that had it: after a file is deleted, an app's storage is cleared or a passkey is removed, it goes to the same button of the next row, or to the panel, the card's heading or **Add a passkey** when no row is left; after **Try again** loads files, storage or passkeys that could not be loaded, it goes to the Files panel or the card's heading; after signing in or out it goes to the Account page's heading; and new recovery codes, which are shown once, take focus themselves. Every page except the workspace has the same header, with links to Apps, Files and Settings, **Search** and the account link, and a footer with the release id. Under 720px wide the links are a tab bar along the bottom edge, with a Home tab, and Search is an icon. On a staging site the header says **Staging**.

- **Desktop apps.** An app with downloads runs on the computer, not in the browser. Its card says **Desktop app** and its name opens its details.
- **App tiles.** Each app appears as a two-letter tile made from its name, in a colour chosen by a hash of its project id ([D40](decisions/0040-landing-catalog-and-app-tiles.md)).
- **Recently used.** Opening an app records it in this browser. The catalog shows the last 6 opened, newest first, that are still in the release.
- **Workspace.** The app bar holds the app's tile and name, a **Details** link, **Focus mode**, **Search**, the Language select and the account link. Focus mode shrinks the bar to a slim strip with the app's name and the way out, so the app gets almost the whole window. A loading screen covers the app until its `connect()` reaches the shell. After 15 seconds it says the app did not start and offers **Reload**.
- **Files.** Every file has **Download**, **Delete** and **Open with** (see [Files between apps](#files-between-apps)). Deleting asks first. The Cloud tab asks a signed-out visitor to sign in.
- **Toasts.** Notices from the shell and from apps appear at the bottom right. An app's notice carries the app's tile and name, which the shell draws; the shell's own notices carry neither, so an app cannot pass for the shell by the name it chooses. Two of the shell's notices for **Open with** stay for as long as what they are about: "Getting <file>..." until the file has arrived, and "<file> is ready to open in <app>", with its **Open <app>** action, until that handoff is over (see [Files between apps](#files-between-apps)). Errors stay until dismissed. The others, including other notices with an action such as "Saved", close after 5 seconds, and the countdown stops while the pointer or keyboard focus is on them.
- **Dialogs.** Confirmations use a native `<dialog>` with **Cancel** and the confirm button. A dialog an app asked for shows the app's tile and "Request from <app>"; the shell's own dialogs have no such line. Dialogs are shown one at a time, in the order they were asked for, and when an app's frame goes, the dialogs it asked for are cancelled. `cloud.open` without an id shows the **Open from cloud** picker, with one button per file.
- **Language.** The Language select in an app's bar and in Settings sets the language the apps are shown in, one of the suite's ([languages.md](languages.md)). It starts as the first of the browser's languages the suite has, the choice is kept in this browser, and it reaches every open app at once. The shell's own pages are in English.
- **Theme.** The shell has one theme, dark ([D57](decisions/0057-dark-shell-and-similar-search.md)). `src/styles/tokens.css` carries the dark theme's tokens, and every open app receives the same theme through `ui.theme`. The shell and the tools use the same SDK tokens ([SDK README](../packages/tool-sdk/README.md#theme-tokens)), and tools follow [docs/styling.md](styling.md).
- **Search.** The catalog's search, the search on the landing page and quick search share one matcher, `src/search.ts`. Every word of a search must fit the app: in its name, description or project, as a typing mistake of one of their words, or through a topic. A topic (`src/search-topics.json`, which the Suite app reads too) lists the words for a kind of work, such as audio or PDF, and the well-known programs for it, so `audacity` finds the audio apps and `acrobat` the PDF apps. Words such as "free", "alternative" and "like" are ignored. Apps found only through a topic come after the apps whose own text matches, and say why: **Similar to Audacity**. The catalog keeps the search in the address as `?q=`, and `/` moves focus to it.
- **Quick search.** **Search** in the header and in an app's bar, or Ctrl+K (Command+K on a Mac), opens a dialog that lists recently used apps, the other apps and the pages. Typing searches them, the arrow keys move through the results and Enter opens the chosen one.

## Updates in the shell

The shell fetches `/releases/current.json` on load, and again on focus or navigation when the last fetch is more than 10 seconds old. A visible tab also fetches it once a minute, because working inside a tool's frame gives the shell no focus or navigation to react to. A fetch that finds the same release changes nothing on the page. An open tool frame stays on the build it opened with, because every stored build of a served tool remains reachable. When a newer build exists, the workspace offers **Load new version**. Opening the tool again loads the newest build. A tool that is turned off is removed from the page, within about a minute in a tab that stays inside it.

## Files between apps

A file can move from one app to another without leaving the browser. On the Files page, every file has **Open with**; after an app saves a file with `files.save`, the shell's "Saved" notice offers **Open in another app** when another app can open files; like other notices it closes after 5 seconds unless the pointer or keyboard focus is on it. Both list the apps whose release entry declares `files.open`, except the app the file came from. Choosing one keeps the file in the shell's memory for this page session and opens that app, which shows a banner with **Discard**. If the file took a while to fetch and the user went to another page meanwhile, the shell stays on that page and a notice offers **Open <app>** instead; had they gone to the chosen app, its banner is enough and there is no notice. That notice has no countdown: it stays until it is dismissed or the handoff is over, which is when the app takes or refuses the file, the user discards it, or another file takes its place. The app's next `files.open` call returns the file at once, without the picker, if it matches the call's `accept` list. Otherwise the banner says the app does not open that type and the picker runs as usual. Nothing is uploaded.

## Accounts

The accounts Worker (`services/accounts`) holds user accounts. Users sign in with passkeys only, through the SimpleWebAuthn library, and accounts hold no email address ([D35](decisions/0035-passkey-accounts.md), [D37](decisions/0037-recovery-codes.md)).

- **How requests reach it.** The site Worker forwards every request whose path starts with `/api/` to the accounts Worker, through its `ACCOUNTS` service binding. The shell calls `/api/` on its own origin, so the session is a first-party cookie there. Tool origins never see it: tools reach accounts only through the bridge, and the shell answers `user.current` and `cloud.*` from this service. Without the binding, `/api/` answers 404, the shell shows accounts as unavailable and `user.current` returns `null`. The local server the harness uses has no binding: with `--accounts <postgres url>` it runs the same accounts handler in its own process, from that database, which it migrates first ([D41](decisions/0041-accounts-in-the-harness.md)).
- **Sessions.** Signing up, signing in with a passkey and signing in with a recovery code each start a 30-day session. Its token is the HTTP-only cookie `__Host-suite_session` on the path `/`, with `SameSite=Lax` and `Secure`. The `__Host-` prefix means a page on another subdomain of the same site, such as a tool origin, cannot set a session cookie the shell would send. When `SECURE_COOKIES` is `false`, as on the local stack's plain HTTP, the cookie is `suite_session` on the path `/api`, without the prefix. A request that carries more than one session cookie counts as signed out. Only a hash of the token is stored. A request that changes something (POST, PUT or DELETE) is refused unless its `Origin` is the shell origin it was sent to, so the staging shell cannot change anything on production either, and signing out and making new recovery codes need a JSON body like the other changes, which a page on another origin cannot send without asking first.
- **When sessions end.** Signing out ends the session. Signing in again ends the session that browser held before. Removing a passkey ends every other session of the account, so a browser that signed in with that passkey is signed out, and signing in with a recovery code ends all of them. Other browsers then get `SIGNED_OUT`. Starting a session also removes the expired ones from the database.
- **Recovery codes.** Each account gets 10 one-time recovery codes at sign-up, shown once and stored as hashes. The Account page can make a new set, which replaces the old one. The last passkey of an account cannot be removed. Sign-up creates the user, the passkey, the codes and the session together, and a recovery code is only spent when its session starts, so a failure part-way leaves neither half an account nor a spent code.
- **Data.** Postgres, reached through the `HYPERDRIVE` binding, holds users, passkeys, sign-in challenges, sessions, recovery code hashes and the details of each cloud file ([D36](decisions/0036-serverless-postgres.md)). The schema is in `services/accounts/migrations`. `pnpm --filter @suite/accounts migrate` applies new migrations to the database in `DATABASE_URL`. File contents go to the R2 bucket `suite-user-files`, under `users/<user id>/<file id>`. Each account has 1 GB of cloud storage and at most 10,000 files, and a file can be at most 100 MB. A save that would pass one of these answers `QUOTA_EXCEEDED` (413); when the request's `Content-Length` already shows it, the answer comes before the file is read. A file is sent on to R2 as it arrives, not held in the Worker, and is only recorded, in a short transaction, once R2 has it; a replaced file keeps its old contents until then. Only a body without `Content-Length` is read into memory first. Files are sent back as downloads with a sandbox CSP, so a browser never renders them on the shell's origin.
- **Usage events.** The shell sends each `telemetry.event` call to `POST /api/telemetry` without cookies, up to 20 at once per tool and then one a second; it drops the events beyond that. The Worker asks the site Worker, through its `SITE` binding, for the environment's current release, which it then remembers for 10 seconds, checks that the tool declares the event in `telemetry_events`, and limits the properties to 20 short values. It then writes the environment, tool, event name and properties to the Analytics Engine dataset `suite_usage`, with no user id, cookie or IP address ([D38](decisions/0038-analytics-engine.md)).
- **Rate limits.** With a `RATE_LIMIT` binding, the Worker counts requests and answers `RATE_LIMITED` (429) past the binding's limit. Requests under `/api/auth/` and usage events are counted for each client address, which Cloudflare gives in `CF-Connecting-IP` and which is only used as the counter's key, never stored; file saves are counted for each account. Each of the three has its own count. The local stack and the harness's local server have no limiter, because all their requests come from one address.

| Request | Does |
|---|---|
| `GET /api/me` | The signed-in user (`id`, `displayName`, `plan`), cloud storage use and unused recovery codes, or `{ user: null }` |
| `POST /api/auth/register/options`, `POST /api/auth/register/verify` | Creates an account with a passkey. The answer holds the recovery codes and starts a session |
| `POST /api/auth/login/options`, `POST /api/auth/login/verify` | Signs in with a passkey |
| `POST /api/auth/recover` | `{code}`: signs in once with a recovery code |
| `POST /api/auth/logout` | Ends the session |
| `GET /api/passkeys`, `POST /api/passkeys/options`, `POST /api/passkeys/verify`, `DELETE /api/passkeys/<id>` | Lists, adds and removes passkeys |
| `POST /api/recovery-codes` | Replaces the recovery codes with 10 new ones |
| `GET /api/files?accept=<list>` | The user's cloud files, most recently changed first, optionally only those matching the comma-separated extensions (`.pdf`), types (`image/png`) or type families (`image/*`) in `accept` |
| `POST /api/files`, `PUT /api/files/<id>` | Saves a new file or replaces one. The body is the content, `Content-Type` its type and `X-File-Name` its name |
| `GET /api/files/<id>`, `DELETE /api/files/<id>` | Downloads or deletes a file |
| `POST /api/telemetry` | `{tool, name, props}`: one usage event |

Errors answer `{ "error": { "code", "message" } }`. `SIGNED_OUT` (401) means nobody is signed in. An id or a name that cannot exist answers `NOT_FOUND` (404) or `INVALID_REQUEST` (400), and a passkey that already belongs to an account answers `CONFLICT` (409).

## Release API

Served by the release service under `/admin/`, with `Authorization: Bearer <ADMIN_TOKEN>`. The releaser and the subnet site use it. The site calls it from the browser, so the service answers CORS requests from the origins in its `ALLOWED_ORIGINS` setting.

| Request | Does |
|---|---|
| `GET /admin/state` | Each environment's current release and last 20 release ids, the schedule, the last promoted id and turned-off tools |
| `GET /admin/builds/<tool>/<build>` | The build's file list, or 404 |
| `PUT /admin/builds/<tool>/<build>` | Uploads a build as `multipart/form-data`, one part per file named by its path. Refused unless the files hash to `<build>`, and with 413 once the body passes 64 MB. Never overwrites |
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

This starts the release service, both platform Workers and the accounts Worker under Cloudflare's local runtime, the first three sharing one local bucket, publishes the working tree's builds to staging and production, and fires the promotion cron at the top of every hour, which local development does not do on its own. Open http://app.localhost:4173 or http://staging.app.localhost:4173. The release service listens on http://127.0.0.1:4176 with the token `local-admin`; the subnet site's owner page uses both by default. The stack takes another token from `SUITE_RELEASE_TOKEN`; it may hold only letters, digits and `. _ ~ + / = -`, and the stack does not start with an empty one. The stack hands the token to the release service in the file `<state>/release-service.env`, which only its user can read, not on a command line, where every user of the machine could read it. State persists in `services/releases/.wrangler/state`; pass `--fresh` to start empty.

To publish again after rebuilding a tool, run `pnpm --filter @suite/releases publish:local` (add `--promote` to update production too).

To trigger the cron by hand: `curl "http://127.0.0.1:4176/cdn-cgi/local/scheduled?time=<epoch ms>"`.

`stack.ts` (`services/releases/src/local/stack.ts`) also takes `--environments <file>` (a JSON list replacing the local environments), `--allowed-origins` (subnet site origins, comma separated), `--site-port`, `--tools-port` and `--release-port`, to serve other hostnames, for example behind a Cloudflare Tunnel.

The accounts Worker listens on http://127.0.0.1:4178 and keeps its local state in `services/accounts/.wrangler/state`, which `--fresh` leaves alone. Its database is Postgres in the Docker container `suite-accounts-db`, on port 5433 with the volume `suite-accounts-db`. The stack starts the container, creates the database when it is new and applies the migrations, so Docker must be running. These options change that:

| Option | Does |
|---|---|
| `--database <url>` | Uses another Postgres, which the stack only migrates. `SUITE_ACCOUNTS_DATABASE` sets the same. |
| `--accounts-port`, `--accounts-state` | Another port or state folder for the accounts Worker. |
| `--fresh-accounts` | Empties the accounts state and drops and recreates the database, for throwaway test stacks. It only works on databases in `suite-accounts-db`. |
| `--rp-id <domain>`, `--secure-cookies` | The passkey domain and a `Secure` session cookie, for `--environments` on other origins or HTTPS. |
| `--without-accounts` | Runs without the accounts Worker and without Docker. `/api/` answers 404 and the shell shows accounts as unavailable. |

Each stack keeps its own list of running Workers in `<state>/registry`, so two stacks on one machine never reach each other's Workers. Every wrangler command started in `services/releases`, `services/platform` or `services/accounts` removes the temporary folders in that package's `.wrangler/tmp` that were last changed over a day ago, and a running stack's Workers hang without theirs; so each stack renews the age of those folders every hour. `pnpm e2e` gives accounts their own database, `accounts_e2e`, which `--fresh-accounts` recreates each time that stack starts.

## Tests

| Test | Covers | Run |
|---|---|---|
| `services/platform/test` | Serving rules, byte ranges, what the Workers keep between requests, environments, build id vector, release entries, working-tree builds, the update feed and the app catalog | `pnpm --filter @suite/platform test` |
| `services/releases/test` | Release API, the upload size limit, promotion, rollback, schedule, history, schema | `pnpm --filter @suite/releases test` |
| `services/accounts/test` | Sign-up, sign-in, sessions and when they end, recovery codes, origin checks, cloud files, storage and file limits, request size limits, rate limits and usage events, against a throwaway Postgres container | `pnpm --filter @suite/accounts test` (needs Docker) |
| Tests in `apps/shell/src` | Routes, app tiles and their colour contrast, the first-paint token fallbacks and script, catalog filters, Recently used, release rereads, the bridge host and its request cap, toasts, dialogs, scratch storage, handoffs, usage event limits, account checks, the Account page's steps, where focus goes after a row is removed, and cloud calls | `pnpm --filter @suite/shell test` |
| `subnet/releaser/tests` | Build ids, the release loop | `uv run pytest releaser/tests` |
| `subnet/releaser/tests/test_reproducible.py` | Release builds are byte-identical to harness builds of the same commit | `uv run pytest -m docker releaser/tests/test_reproducible.py` |
| `tests/security`, `tests/accessibility`, `tests/platform` | Phase 1 security tests and update handling, against the Workers | `pnpm e2e` |
| `tests/shell` | Shell pages, navigation, the workspace, files and handoffs between apps, against the Workers | `pnpm e2e` |
| `tests/accounts/accounts.spec.ts` | Signing up with a passkey, signing out and back in, and a recovery code that works once, through the Account page. Chromium only, because it uses Chromium's virtual authenticator | `pnpm e2e` |
| `tests/lighthouse/run.ts` | Lighthouse scores for `/`, `/apps` and the workspace of every app in the current release, with the mobile and desktop presets. Performance and accessibility must be 90 or more | `pnpm lighthouse`, against a running stack |
| `subnet/e2e/test_platform.py` | A merge on the local chain reaches staging and loads in the shell; scheduled promotion; rollback | `uv run pytest -m full e2e/test_platform.py -s` |

`pnpm lighthouse` needs a stack that is already running: `pnpm stack` after `pnpm build`, or the stack `pnpm e2e` starts. It reads the release the shell reads, audits each page three times in Playwright's Chromium and keeps the run with the median performance score, because scores move with the load on the machine. It prints the performance, accessibility, best practices and SEO scores of every page and saves the HTML reports in `lighthouse-report/`, which git ignores. `--runs 1` gives a quicker, noisier answer, and `--base <url>` audits another shell origin than http://app.localhost:4173. The mobile preset slows the CPU four times, which Lighthouse tunes for fast machines; when it rates the machine's CPU below 1000, the command says so, because mobile performance scores then come out lower.

Browser tests that need an account use `signIn` from `@suite/e2e` (`packages/e2e/src/accounts.ts`). It creates a new account through the accounts API with a software passkey made in the test process, so it works in every browser, and signs the page's browser context in. `addCloudFile` puts a file in that account's cloud storage. Both need the accounts service. They work against the local stack and in the harness, whose sandbox image runs PostgreSQL and gives each served shell its own empty database ([harness](harness.md#sandbox), [miner guide](guides/miner.md#browser-test-helpers)).

## Hosting

Nothing is hosted before mainnet ([ROADMAP.md](../ROADMAP.md)). To host, each platform Worker needs its `ENVIRONMENTS` set to the real origins and the `suite-releases` bucket, and the tool origin pattern needs a wildcard route to the tools Worker. The release service needs the same bucket, the `ADMIN_TOKEN` secret and the subnet site's origin in `ALLOWED_ORIGINS` ([operations guide](guides/operations.md#6-release-service-and-releaser)).

The accounts Worker, `suite-accounts`, needs these, set in `services/accounts/wrangler.jsonc` or for each hosted environment:

| Setting | What it needs |
|---|---|
| `hyperdrive` | A Hyperdrive configuration for the production Postgres, Neon ([D36](decisions/0036-serverless-postgres.md)), in place of the `local` id. Apply the migrations first with `DATABASE_URL=<url> pnpm --filter @suite/accounts migrate`. |
| `r2_buckets` | The `suite-user-files` bucket, bound as `FILES`, for cloud file contents. |
| `analytics_engine_datasets` | The `suite_usage` dataset, bound as `ANALYTICS`, for usage events. |
| `ratelimits` | A rate limiter bound as `RATE_LIMIT`, such as `{ "name": "RATE_LIMIT", "namespace_id": "<a number unused in the account>", "simple": { "limit": 300, "period": 60 } }`. The limit holds for each address's sign-in requests, each address's usage events and each account's file saves alike, so keep it above the 80 usage events a minute the shell sends for one tool. `wrangler.jsonc` has none, so the local stack is not limited; without the binding nothing is. |
| `services` | `SITE`, bound to the site Worker. The site Worker binds back to `suite-accounts` as `ACCOUNTS`, which forwards `/api/`. |
| `RP_ID` | The passkey domain: a domain every shell origin is on, such as `example.com`. Every request fails when a shell origin is not on it. Passkeys belong to this domain, so changing it later makes existing passkeys stop working. Put tool origins on a different registrable domain from the shell, such as `example-tools.com`, so tool pages are never on the shell's site. |
| `RP_NAME` | The name passkey prompts show. |
| `SECURE_COOKIES` | `true`, or left out, so the session cookie is only sent over HTTPS. Only the local stack sets `false`. |
| `ENVIRONMENTS` | The same shell and tool origins as the platform Workers. Requests that change something must come from one of these shell origins. |
