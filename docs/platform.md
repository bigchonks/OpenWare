# Platform

The platform is the product: the shell, every tool and the accounts behind them, served to users. It only reads releases and serves them. Releases are made on the development side: each merge is built from source by the releaser, published to staging by the release service with no manual step, and promoted to production on a schedule the owner sets. Rolling back is one step. Everything runs locally on Cloudflare's local runtime, the same stack production will use ([D28](decisions/0028-hosting-and-releases.md), [D31](decisions/0031-platform-and-development.md)).

## Summary

- **Builds.** After each merge, the releaser builds main in the offline harness sandbox image and publishes every tool whose build changed. A build is named by a hash of its files and never changes once stored.
- **Releases.** A release lists every tool and the build to load. Staging gets a new release after each merge. Production gets staging's builds when promoted, and a scheduled promotion takes a tool's new build only after its security review passes.
- **Serving.** The site Worker serves the shell and the current release. The tools Worker serves each tool on its own origin, from storage, with the strict headers from `packages/tool-build`.
- **Updates.** The shell reads the release at runtime. An open tool keeps its build. Opening the tool again loads the newest build.
- **Accounts.** The accounts Worker signs users in and keeps their cloud files and usage events. The site Worker forwards `/api/` on every shell origin to it, so tools never reach it directly.
- **Control.** Releases are managed outside the platform, by the release service, the only writer of the releases bucket. The owner promotes, rolls back, sets the schedule, turns tools off and sees the security review of each new build from the subnet site's owner page. The platform's Workers only read the releases bucket and serve what it holds, so the platform keeps serving its current releases whatever happens to the subnet.

## Parts

| Part | Code | Role |
|---|---|---|
| Site Worker (platform) | `services/platform/src/workers/site.ts` | Shell files and `/releases/current.json`, read from the bucket |
| Tools Worker (platform) | `services/platform/src/workers/tools.ts` | Every tool origin in every environment, read from the bucket |
| Accounts Worker (platform) | `services/accounts/src/worker.ts` | `/api/` on every shell origin: sign-in, sessions, credits, cloud files and usage events |
| Shell (platform) | `apps/shell` | Reads the release and hosts tool frames; Home with the assistant, app catalog, app details, files, settings and account |
| Openware app (platform) | `apps/desktop` | The desktop program that installs every desktop app; reads `/releases/apps.json` |
| Desktop window (platform) | `apps/window` | The program every browser app's desktop version is made from: a download is this program with the app inside it, and it runs without a connection |
| Local server (platform) | `services/platform/src/local/server.ts` | The same request handlers on Node, for the harness sandbox. With `--accounts <postgres url>` it also serves `/api/` through the accounts handler, from that database |
| Release service | `services/releases/src/worker.ts` | The release API and the hourly promotion cron; the only writer of the bucket |
| Releaser | `subnet/releaser` | Watches main, builds it, uploads changed builds, publishes staging |
| Subnet site | `apps/subnet-site` | Release state, security reviews, promotion, rollback, the schedule and turned-off tools, on the owner page |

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

The shell's `frame-src` uses a wildcard when `{tool}` is a whole leftmost label, as in `https://{tool}.tools.example`. A pattern such as `https://tool-{tool}.example` has no valid CSP wildcard, so `frame-src` lists each tool in the current release instead; a newly added tool then opens after the shell page reloads. It also holds `blob:`, for a PDF being [printed](#printing).

## Build ids

A build id is the first 32 hex characters of a SHA-256 over one line per file, sorted by path:

```
<sha256 of the file> <path relative to dist/>\n
```

Paths are ASCII and no segment starts with a dot. `services/platform/src/build-id.ts` and `subnet/releaser/src/openware_releaser/build_id.py` both compute it, and both check the same test vector. The release service recomputes the id of every upload and refuses files that do not match.

## Storage layout

One R2 bucket, `openware-releases`:

| Key | Holds |
|---|---|
| `builds/<tool>/<build>/files/<path>` | Build output, never changed once stored |
| `builds/<tool>/<build>/build.json` | File list with hashes; written last, so a build exists once this does |
| `releases/<env>/history/<id>.json` | Every release made for the environment |
| `releases/<env>/current` | Id of the release the environment serves |
| `releases/production/promoted` | Id of the staging release last promoted |
| `releases/production/held` | Tools whose new build the last scheduled promotion held back |
| `reviews/<tool>/<build>.json` | The security review of a tool's staging build |
| `config/schedule.json` | Promotion schedule |
| `config/disabled.json` | Turned-off tools |

The release service writes every key. The platform reads only builds, `releases/<env>/history`, `releases/<env>/current` and `config/disabled.json`.

Release manifests follow [`schemas/release.schema.json`](../schemas/release.schema.json). A release id is the creation time in UTC followed by a hash of the tool list, so ids sort in creation order.

A tool's entry may carry its `version` and `changes`: its latest versions, newest first, each with a `date` and what it `added` and `fixed` ([D52](decisions/0052-versions-and-in-app-updates.md)). The publisher writes both; the platform stores and shows them. A version is `major.minor` from the tool's manifest, then the number of commits that changed what the tool is built from.

A tool's manifest (`tools/<tool>/tool.yaml`, [`schemas/tool.schema.json`](../schemas/tool.schema.json)) may name the files the tool opens when another app hands it one: `opens`, a list of 1 to 100 file name extensions, each a dot and up to ten lower-case letters and digits, such as `opens: [".wav", ".mp3"]`. `openware registry` gives every tool its `opens`, empty when the manifest has none. A publisher copies a list that is not empty into the tool's release entry as `opens`, and the release service refuses one that is empty, repeats an extension or holds anything else.

### Descriptions and tags

A project in `product/projects.yaml` may have a `description`: one or two short sentences, up to 120 characters, that the site and the Openware app show for its app. `openware registry` gives it in place of the description in the tool's manifest.

An app's tags are broad kinds of app: **Audio**, **Creative**, **Developer**, **Office**, **UI**, **Utilities** and **Video**. They come from the topics that its name and description name. `apps/shell/src/search-topics.json` lists each topic with its kind and words, and `search-topics.ts` names the kinds. A new app gets its tags from its description, with nothing else to set. A new kind of app needs a topic in that file.

### Alpha and beta

An app's icon has a ribbon over its corner for how much of its spec is built, as `/releases/progress.json` counts it: **Alpha** below 50%, **Beta** from 50% and none from 90% (`stageOf` in `apps/shell/src/services/progress.ts`). An app that nothing is counted of is an alpha, and one the site knows no spec of has no tag. The smallest icons, as in the sidebar, have none. The subnet site shows the same tags.

## Desktop tools

A desktop tool is released like a browser tool ([D51](decisions/0051-desktop-downloads.md)). Its build holds one file per system and `downloads.json`, written by `scripts/native-package.sh <tool>`:

| File | System |
|---|---|
| `<tool>-windows-x86_64.exe` | Windows, 64-bit. Not signed yet. |
| `<tool>-linux-x86_64.tar.gz` | Linux, 64-bit: the app's binary in an archive, which keeps it executable |
| `downloads.json` | Each download's `os`, `arch`, `file`, `size` and `sha256`, and its `signature` once the release service has signed it |
| `version.txt` | The version compiled into the downloads, when packaging was given one |
| `index.html`, `assets/` | The same app as a browser page, built by `scripts/native-web.sh` ([D69](decisions/0069-native-tools-in-the-browser.md)) |

With a page in its build the release entry gets `"browser": true`, and the app opens on the website as a browser app does. A tool that does not build for the browser is released with its downloads alone, and the packaging log says why. The page connects to Openware through the tool SDK (`packages/tool-sdk/src/native`), gives the program its canvas and passes on what it asks for: files, scratch storage, the language and the theme.

A publisher copies `downloads.json` into the tool's release entry as `downloads`, and `version.txt` as `version`, for a tool it has packaged itself. A browser tool's desktop version is packaged the same way, into the same build as the browser app, and its entry also gets `"browser": true` ([Desktop versions of browser apps](#desktop-versions-of-browser-apps)); `downloads.json` or `version.txt` that a tool's own build brought along mean nothing and are replaced. The releaser that builds main packages desktop tools and desktop versions when it is given update sites ([Signing](#signing)), and otherwise leaves desktop tools out of its releases. The release service refuses a download that is not a file of the uploaded build with that size and hash, a signed download without a version, and `browser` on an entry without downloads. The tool origin answers a download with `Content-Disposition: attachment`, also when a tab opens it. Every file of a tool origin carries `Accept-Ranges: bytes` and its build id as `ETag`, and a request with one `Range` is answered with that part of the file (206), so a browser can resume a download that broke off. A request whose `If-None-Match` names the build id is answered with 304 and no file. In the shell, the tool's page at `/apps/<id>` has the downloads.

### Versions and updates

A desktop tool shows its version and updates from inside ([D52](decisions/0052-versions-and-in-app-updates.md)). Both come from the `openware-native` crate ([`packages/native-sdk`](../packages/native-sdk/README.md)), which packaging configures through the environment:

| Variable | Compiled in as |
|---|---|
| `OPENWARE_APP_VERSION` | The version the tool shows. Without it the tool reports `0.0.0-dev` |
| `OPENWARE_UPDATE_STABLE`, `OPENWARE_UPDATE_PREVIEW` | The shell origins of the Stable and Preview update channels: production and staging |
| `OPENWARE_UPDATE_PUBLIC_KEY` | The public half of the Ed25519 key the release service signs with, as 64 hex digits, which the tool checks every update against |

A signature covers the text `openware-update-v1`, the tool's id, the version, the system, the architecture and the file's SHA-256, one per line, and is written in hex.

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

Packaging for Windows needs the `x86_64-pc-windows-gnu` Rust target and the MinGW compiler (`gcc-mingw-w64-x86-64`). Without them the script packages Linux alone. `scripts/native-package.sh <tool> windows` packages one system. The script removes the tool's `dist` folder before it builds, so the folder only ever holds what the last run packaged, and a run that packages no system leaves none. It lists each download unsigned.

### Signing

Packaging compiles code that miners wrote, which could copy any file it can read into the program, a private key included. So packaging and signing happen apart:

1. **Compiling, in the packaging sandbox.** The releaser and the development sim run the packaging scripts in the packaging image (`subnet/harness/src/openware_harness/sandbox/Packaging.Dockerfile`), as the harness runs miners' code in its sandbox: no network, the repository and the folders packaging writes as the only mounts, and nothing in the environment but the version, the update sites and the public key. The image holds the Rust toolchain with the Windows target, MinGW, WebKitGTK and the crates of the native tools and the desktop window, vendored from their lockfiles, and is built once for each set of them.
2. **Signing, in the release service.** The release service holds the private key as its `UPDATE_SIGNING_KEY` secret and never hands it out. `POST /admin/sign` with a download's `tool`, `version`, `os`, `arch` and `sha256` answers its signature, and logs each one; `GET /admin/signing-key` answers the public half that packaging compiles in. The packager checks each file against `downloads.json`, has the service sign it, and writes the signatures in before the build is uploaded. Downloads that could not be signed are not kept, and packaging runs again.

The hosted release service's key is set once, by the Cloudflare deploy's `--signing-key-file` ([Hosting](#hosting)), after which it lives only in Cloudflare. The development sim's release service on the local stack signs with its own key (`pnpm stack --signing-key-file <pem>`), so a key of the sim's machine never signs what the hosted platform offers.

The releaser packages when its settings name `OPENWARE_DOWNLOADS=true`, the update sites `OPENWARE_UPDATE_STABLE` and `OPENWARE_UPDATE_PREVIEW`, and optionally `OPENWARE_DOWNLOAD_SYSTEMS` (`windows linux`). A tool's downloads are packaged again only when what they are built from changes, which its version counts: for a desktop tool, its folder, the native SDK, the toolchain and the packaging scripts; for a browser tool's desktop version, also the shell and the desktop window. Otherwise the entry staging has stands. A desktop tool that could not be packaged keeps the entry staging has, and a browser tool is released without its desktop version.

## The Openware app

The Openware app is a launcher that installs, updates and removes apps, starts each in its own window, and has the assistant, which works in those windows ([D56](decisions/0056-openware-app.md), [D75](decisions/0075-the-openware-app-is-a-launcher.md), [`apps/desktop`](../apps/desktop/README.md)). It is owner code, as the shell is. The program carries the built shell in its own file and serves it to its window, as a browser app's [desktop version](#desktop-versions-of-browser-apps) does.

A release carries it as the entry `openware` in its list of tools, with downloads, a version and signatures, exactly as a desktop tool's. The registry refuses a tool with that id. Its downloads are served from the tool origin of `openware`, and its own update feed is `/releases/apps/openware.json`.

In the window, `window.openwareWindow` names the app `openware`, and the shell shows the whole site with what the program adds (`apps/shell/src/services/library.ts`, `apps/shell/src/ui/library.tsx`):

- **Apps open inside the window.** The program answers `/releases/current.json` with the channel's release, in which an installed browser app has the build of its installed program, so it works without a connection. The files of any other app come from its tool origin through the program, which keeps them for the next time.
- **Cards and app pages** have **Install**, **Update** and **Uninstall**, **Open in its own window** and **Show in folder**. The Apps page can show only the apps on this computer. Home and the Apps page have a line with the updates and **Update all**. Installed apps update by themselves while they are closed, unless that is turned off in Preferences.
- **Settings** has the Openware app's version, its updates and channel, and whether installed apps get an entry in the application menu.
- **Signing in** happens in the person's browser. The program holds the session and sends it with the requests it passes on.

A browser app with a desktop version for the computer's system installs as any desktop app does: the app's own signed download, version and updates. After an install or an update the Openware app has the app draw its icon for the application menu and tells it the Openware app's channel, and it tells every installed app of this kind when the channel changes. `list --json` on the command line says for each app whether it is a browser app (`kind`), its `state`, the version installed (`installed`) and whether it can be installed (`installable`).

Each shell origin answers `GET /releases/apps.json`, without a cache, for the Openware app to list the apps:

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
      "opens": [".wav", ".mp3", ".flac"],
      "changes": [],
      "downloads": [{ "os": "windows", "arch": "x86_64", "url": "...", "size": 123, "sha256": "...", "signature": "..." }]
    },
    {
      "id": "press",
      "name": "Press",
      "description": "...",
      "project": "press",
      "version": "0.4.8",
      "page": "https://<shell origin>/apps/press",
      "open": "https://<shell origin>/t/press",
      "opens": [],
      "changes": [],
      "downloads": []
    }
  ]
}
```

Each app is its update feed with its `description`, its `project` and `opens`, the file name extensions it opens when another app hands it a file, which is empty for an app that names none. A browser app has `open`, the address it opens at. One with a desktop version has its downloads too, as a desktop app has. The Openware app and turned-off tools are left out. Installed copies read this address for as long as they exist, so its fields are only ever added to.

In the shell, the Openware app is not one of the apps: Home, the catalog and **Open with** leave it out. `/apps/openware` has every download and what is new. Home, above its apps, and the Apps page, at its top, have a one-line **Openware for desktop** strip with the download for the visitor's system, and a desktop app's page names the Openware app under its downloads. A phone or tablet, which cannot run it, does not get the strip.

Packaging and publishing are two commands. The first compiles in the release service's public key, which `GET /admin/signing-key` answers; the second has the service sign the downloads, then uploads them:

```sh
scripts/openware-package.sh --environments <environments.json> --public-key <public key>
pnpm --filter @openware/releases publish:local --only openware
```

`scripts/openware-package.sh` works out the version, takes the production shell as the Stable update site and the staging shell as Preview, builds the program, puts the built shell from `apps/shell/dist` after it and writes `apps/desktop/dist`. Build the shell first. `--only openware` uploads that build and adds the entry to the staging release, keeping every other entry whoever published it; `--api` and `--token` name another release service than the local one. The entry reaches production with the next promotion. `pnpm stack --publish` includes a packaged Openware app with the working tree's builds. The releaser and the development sim do not package it and keep the entry they find.

## Desktop versions of browser apps

A browser app has a desktop version that runs without a connection ([D62](decisions/0062-desktop-windows-for-browser-apps.md), [`apps/window`](../apps/window/README.md)). A download is one owner program, the desktop window, with the app after it in the same file: the built shell, the app's built files and the app's release fields. The program shows them in the system's web engine: Edge WebView2 on Windows, WebKitGTK on Linux.

- **In the app's own release entry.** The entry has `downloads`, a `version` and signatures as a desktop tool's has, and `"browser": true`, which says that the build is a browser app and each download is that app's desktop version ([formats](formats.md)). The app's page offers the downloads beside **Open**, the catalog lists the app with `open` and its downloads, and its feed is `/releases/apps/<id>.json`.
- **The same page as in a browser, served by the program.** The window's engine asks the program for every file. The shell and the app are on two origins of the program's own, with the headers the site and tools Workers send, so the sandboxed frame, the content security policy and the bridge are the browser's. The program answers `/releases/current.json` with this app alone. The shell learns that it is in a desktop window from `window.openwareWindow`, which the program defines before the page's scripts run, and then shows the app alone ([The shell](#the-shell)).
- **Accounts through the program.** The shell's requests to `/api` reach the program, which passes them on to the website of the app's channel with the session it keeps. Without a connection the shell is told accounts are unavailable, and everything else works ([Accounts](#accounts)).
- **Only the shell reaches the program.** A request for accounts or for the program's own state (`/window/…`: version, channel, updates) carries a token the program gives the top page alone. An app's frame has no token and cannot ask.
- **Updates.** The window looks for a newer version on its channel's site and installs it for its next start ([D82](decisions/0082-automatic-updates.md)), or asks first when the person wants that. The Openware app updates it too, while it is closed.

Making the downloads takes two scripts:

```sh
scripts/window-runtime.sh --out target/window/runtime
scripts/window-package.sh <tool>
```

The first compiles the program for Windows and Linux, from crates vendored into `target/window-vendor` by `scripts/window-vendor.sh`, with the two shell origins and the public half of the update key in it. The Linux build needs the development files of WebKitGTK 4.1 on the build server. The second puts the built shell (`apps/shell/dist`) and the tool's built app (`tools/<tool>/dist`) after the program and writes the downloads into `tools/<tool>/dist` with `downloads.json` and `version.txt`. It compiles nothing. Both read their settings from the environment, as `scripts/native-package.sh` does ([guide](../apps/window/README.md#package)).

The development sim packages its browser projects this way at every staging release ([devsim](devsim.md)). `pnpm stack --publish` publishes a browser tool with the downloads its `dist` folder holds. The releaser packages no downloads, of browser tools or of desktop tools.

A browser app's version counts the commits that changed the app, the shell or the desktop window, since each changes the download.

## Release flow

1. A merge moves main.
2. The releaser fetches main and builds it in the sandbox image with the same base build the harness uses (`ensure_built`). It reads each tool's manifest with `openware registry`.
3. For each tool, the releaser computes the build id of `tools/<id>/dist`. A new id is uploaded. An unchanged id keeps the commit it was first built from, when that commit is in main's history; a staging entry published by hand from another commit takes the built commit. Build output that holds a link, or that the release service refuses, is not released: that tool stays at the build staging has and the other tools go ahead ([subnet.md](subnet.md#releaser)).
4. The releaser posts the tool list as the new staging release. A list equal to the current one makes no new release.
5. In the 12 hours before a scheduled promotion, for each tool whose staging build production does not serve, the owner's coordinator has an AI model review what changed in that tool since its last review for security problems, and uses every control of the tool in every browser ([subnet.md](subnet.md#the-staging-review)). It posts the verdict, passed or held, for that tool and staging build to the release service.
6. Every hour, the release service's cron checks the schedule. In a listed hour, the cron takes the newest staging release whose every new build has a review, or the current one when there is none. When that release was not promoted before, it makes production's new tool list one tool at a time:
   - a tool whose build production already serves, or whose review passed, goes in as staging has it;
   - a tool whose review held it, or that has no review yet, keeps the build production has, or stays out of production when production never had it;
   - a tool staging no longer lists is dropped.

   The service remembers which tools it held back. When the new list equals what production serves, no new release is made.
7. In later listed hours, while staging stays the same, the cron adds each held-back tool whose review has passed since, and leaves every other tool in production as it is.
8. A rollback points an environment back at an earlier release. A scheduled promotion does not promote the same staging release again, so production stays on the restored release until staging changes; only a held-back tool whose review passes later is added to it. A promotion the owner starts always runs: it sends staging to production as it is, whatever the reviews say, and empties the held-back list.

A tool the owner turns off disappears from the shell and its origin answers 404, in every environment, without changing any release.

## The shell

The shell (`apps/shell`) is a single-page app that the site Worker serves on every shell origin. Its pages:

| Address | Page |
|---|---|
| `/` | Home: a field for the assistant with a few ideas, the one-line **Openware for desktop** strip, the apps and the documents changed last. A conversation that needs no document stays here ([The assistant](#the-assistant)) |
| `/apps` | The app catalog. A one-line **Openware for desktop** strip with its download for the visitor's system comes first, then a search, one filter per tag and **Recently used**. The search and the tag stay in the address as `?q=` and `?tag=` |
| `/apps/openware` | The Openware app's downloads and what is new ([The Openware app](#the-openware-app)) |
| `/about` | What Openware is, how an app gets better round by round, how far each app is built, and what people ask first. Its promises about files and privacy have to stay true: change them with the code |
| `/privacy` | What Openware keeps about people, where it goes, and how to get it or delete it. Keep it true: a change to what is kept or who gets it changes this page |
| `/apps/<id>` | An app's details: what it can do, how much of it is built, a privacy note that says whether its work is saved to the account, its version, build, source commit and release date, and a button that opens it. A desktop app has its downloads instead: a button for the visitor's system, and every download with its size and SHA-256. **What's new** lists what each version added and fixed, the newest open and earlier versions folded |
| `/t/<id>` | The app workspace: a compact app bar, the app's frame and, when it is open, the assistant. Without `?session=`, it starts a new session of the app and adds the session's id to the address, so a reload opens the same session. Tool origins redirect here and the harness opens it. A desktop app's address here leads to its details |
| `/files` | **Documents**, what the person works on in the apps, and **Cloud files**, in folders (`?folder=<id>`): upload, by button or by dropping files, folders, previews of pictures, and a menu on each row for download, rename, move and delete. One search finds both, in every folder |
| `/settings` | The language of the apps, the storage each app uses in this browser with the working files in it, and the environment and release the site serves |
| `/account` | Signed out, the sign-in panel (see [Signing in](#signing-in)). Signed in, it shows the profile, credits left, cloud storage use, sign-in methods and **Sign out** |
| `/account/app` | Signs the Openware app in ([D61](decisions/0061-openware-app-sign-in.md)). The Openware app opens it with `challenge`, `port`, `state` and `device`. Signed out, it shows the sign-in panel first. Signed in, it names the computer and the account and asks to **Continue** or **Cancel**, with **Use another account** beside them. Continue asks the accounts Worker for a code and sends the browser to `http://127.0.0.1:<port>/` with it; Cancel sends it there without one. A link with a missing or malformed part says so and goes nowhere |
| `/account/app/done`, `/account/app/cancelled`, `/account/app/failed` | Where the Openware app sends the browser afterwards: signed in, cancelled, or not signed in. Each links to the account |
| `/account/app` with `app` | Signs the desktop version of the browser app `app` in ([D62](decisions/0062-desktop-windows-for-browser-apps.md)). The page names the app from the release, such as "Press on Ada's PC will be signed in as Ada", and approves with the app's id. Everything else is as for the Openware app |
| `/account/app/return` | Where a desktop window sends the browser once it has the code: it says to go back to the app's window. The window also uses `cancelled` and `failed`, and adds `?app=<id>` so each page names the app |

`/tools/<id>`, the old address of an app's page, redirects to `/apps/<id>`. Any other address shows **Page not found**. Each page sets the document title and, after a navigation, moves focus to its heading, or to the app area in the workspace. Focus is also moved when an action removes the control that had it: after a file is deleted, an app's storage is cleared or a computer is signed out, it goes to the same button of the next row, or to the panel or the card's heading when no row is left; after **Try again** loads files or storage that could not be loaded, it goes to the list or the card's heading; after signing in or out it goes to the Account page's heading. The sidebar is beside every page and app: the logo and name, **New session**, the pages Home, Apps and Files, **Search**, the sessions, and at its foot **Settings** and the account. A page scrolls inside the frame. On a staging site the sidebar says **Staging**.

- **Desktop apps.** An app with downloads runs on the computer, not in the browser. Its card's name opens its details, which say **Desktop app**.
- **Logo.** `docs/brand/logo.svg` is the one drawing of it. The sites have copies, and the browser tab, phone home screen and desktop window have pictures of it; `tests/platform/logo.spec.ts` fails when one differs. After a change, copy the drawing to `apps/shell/src/assets/` and `apps/subnet-site/src/`, and run `OPENWARE_DRAW_ICONS=1 pnpm exec playwright test tests/platform/logo.spec.ts --project chromium`.
- **App icons.** Each app has a drawn icon, `apps/shell/public/app-icons/<project>.svg` ([D81](decisions/0081-drawn-app-icons.md)). One whose project has none shows two letters of its name instead. The glow of its card and page is in a colour chosen by a hash of its project id, or the one its icon is drawn in.
- **Progress.** An app's page shows how much of its spec is built: the criteria whose validation test passes on main, of all its criteria, as the subnet site counts them. The shell reads `/releases/progress.json`, which the site Worker makes from the coordinator's `/v1/spec` (its variable `SPEC_URL`, from `coordinator_url` in the hosting file) and keeps for five minutes. Where the Worker has no such address or no answer yet, or nothing of the app is counted, the page shows nothing. The local stack takes one with `--spec-url`.
- **Recently used.** Opening an app records it in this browser. The catalog shows the last 6 opened, newest first, that are still in the release.
- **Workspace.** The app bar holds the session's tile and name, with the app's name when the app named the session, where the session is saved, and **Assistant**. Sign-in and the account are at the sidebar's foot; **Sign in** there opens the sign-in dialog over the page or app. When the sidebar is closed, **Open sidebar** is the bar's first button. An app that saves to the cloud or opens the cloud's picker while nobody is signed in gets the same sign-in dialog first, so an app needs no sign-in control of its own. A loading screen covers the app until its `connect()` reaches the shell. After 15 seconds it says the app did not start and offers **Reload**.
- **Sessions.** Each app opened in a tab is a session, and every session keeps running until it is closed: switching to another session, or to one of the site's pages, keeps its work. **New session** in the sidebar lists the browser apps; below the pages the sidebar has the sessions open in the tab and, under **Recent**, those saved in the account. **Close sidebar** folds it away and the choice is kept in this browser; under 900px wide it opens over the page instead and closes once a session or page is chosen. A new session takes the app's name, numbered after the first (PDF toolkit 2). An app that declares `session.state` hands the shell its state as it changes; for a signed-in user the shell uploads it 1.5 seconds after the last change, and when the tab is hidden or closed, as a work session (see [Accounts](#accounts)). The bar says **Saving...**, **Saved**, **Partly saved** when a file in it is only on this device, or **Not saved**, with the reason. An app that does not declare `session.state` cannot keep its work in a session, so its bar always says **Not saved**, with that reason, and a reload starts it afresh. Signed out, sessions last as long as the tab, and signing in uploads them. **Share**, beside that, opens the dialog that invites people and makes a link ([D86](decisions/0086-sharing-documents.md)); it needs a document that has something in it, and asks a signed-out person to sign in first. On another person's document the bar has **Save a copy** instead, and says **View only** unless the person may edit it. The initials of everyone else who has the document open are beside it. A shared document that does not open shows why in place of the app, and opens by itself once the right person signs in. Closing a session that is not saved asks first. A file handed to an app goes to its session shown last, or to a new one. A desktop window has one session, kept on the computer.
- **Files.** A document opens in its app and can be deleted from the account. A cloud file has **Download**, **Delete** and **Open with** (see [Files between apps](#files-between-apps)), as has a working file under **Show the files** in Settings. Deleting asks first. A signed-out visitor sees what is open in the tab and is asked to sign in for the rest.
- **Toasts.** Notices from the shell and from apps appear at the bottom right. An app's notice carries the app's tile and name, which the shell draws; the shell's own notices carry neither, so an app cannot pass for the shell by the name it chooses. Two of the shell's notices for **Open with** stay for as long as what they are about: "Getting <file>..." until the file has arrived, and "<file> is ready to open in <app>", with its **Open <app>** action, until that handoff is over (see [Files between apps](#files-between-apps)). Errors stay until dismissed. The others, including other notices with an action such as "Saved", close after 5 seconds, and the countdown stops while the pointer or keyboard focus is on them.
- **Dialogs.** Confirmations use a native `<dialog>` with **Cancel** and the confirm button. A dialog an app asked for shows the app's tile and "Request from <app>"; the shell's own dialogs have no such line. Dialogs are shown one at a time, in the order they were asked for, and when an app's frame goes, the dialogs it asked for are cancelled. `cloud.open` without an id shows the **Open from cloud** picker, with one button per file.
- **Language.** The Language select in Settings sets the language the apps are shown in, one of Openware's ([languages.md](languages.md)). It starts as the first of the browser's languages Openware has, the choice is kept in this browser, and it reaches every open app at once. The shell's own pages are in English.
- **Theme.** The shell has one theme, dark ([D57](decisions/0057-dark-shell-and-similar-search.md)). `src/styles/tokens.css` carries the dark theme's tokens, and every open app receives the same theme through `ui.theme`. The shell and the tools use the same SDK tokens ([SDK README](../packages/tool-sdk/README.md#theme-tokens)), and tools follow [docs/styling.md](styling.md).
- **In a desktop window.** When `window.openwareWindow` names an app, the shell is the copy inside that app's desktop version and shows the app alone ([Desktop versions of browser apps](#desktop-versions-of-browser-apps)). It runs from the program's own file, with no server behind it:
  - **Only `/t/<app>` is shown.** Every other page is on the website: a link to it, from the router or the first load, opens in the person's browser at the address of the channel's website, through `window.open`. The window has no app bar: it shows the app, with a tab at its edge that brings the assistant. The page keeps the app's name as a heading for screen readers.
  - **The program is asked with a token.** Every request to `/api` and to `/window` carries the header `X-Openware-Window` with the token the program gave the page.
  - **The account shows when an app needs it.** When an app saves to the cloud or opens the cloud's picker and nobody is signed in, the window's sign-in runs: a dialog, **Finish signing in in your browser**, waits for the event `openware-window-sign-in` from the program, with **Open browser again** and **Cancel**. The **Open from cloud** dialog names the account, with **Manage account**, which opens in the browser, and **Sign out**, which signs the window out. When the program answers that accounts are unavailable, the account is asked for once more, and the app's cloud command then fails with the bridge's `UNAVAILABLE` and "Cloud files need a connection." Files, scratch storage, dialogs, toasts, the theme and the language need no connection.
  - **Bytes, not Blobs.** A request to `/api` from a window carries a Blob as bytes: WebKitGTK ends the page when a Blob is posted to the program's address.
  - **Updates.** The program looks for a newer version by itself and installs it for the next start; About then says that it is ready, with **Restart Now**. With **Install updates automatically** turned off there, a notice says that there is one and stays until it is dismissed, with **Show update**. That opens a dialog with the app's version, **Check for Updates**, the update channel when the build knows both websites, what changed and **Update and Restart**, with the progress of the download. A version that cannot be installed from the window has **Open download page**. The shell reads all of it from `GET /window/state`, again whenever the program sends the event `openware-window-state`. The Openware app also shows the version, updates the app and sets its channel.
  - **Language.** The window has no Language select: the apps are shown in the first of the system's languages Openware has.
  - **Open with goes to installed apps.** After an app saves a file, the offer lists the installed Openware apps that open it, and the file goes to the chosen app's own window ([Files between apps](#files-between-apps)).
- **Desktop version.** The page of a browser app whose release entry has downloads keeps **Open** first and adds the download for the visitor's system, a **Desktop version** badge and a **Desktop version** section with every download: the app installed on the computer, for use without a connection, where signing in and cloud files still need one.
- **Search.** The catalog's search and quick search share one matcher, `src/search.ts`. Every word of a search must fit the app: in its name, description or project, as a typing mistake of one of their words, or through a topic. A topic (`src/search-topics.json`) lists the words for a kind of work, such as audio or PDF, and the well-known programs for it, so `audacity` finds the audio apps and `acrobat` the PDF apps. Words such as "free", "alternative" and "like" are ignored. Apps found only through a topic come after the apps whose own text matches. When every result is one of these, the count says so: **2 apps related to “audacity”**. The catalog keeps the search in the address as `?q=`, and `/` moves focus to it.
- **Quick search.** **Search** in the sidebar, or Ctrl+K (Command+K on a Mac) on any page and in the workspace, opens a dialog that lists recently used apps, the other apps and the pages. Typing searches them, the arrow keys move through the results and Enter opens the chosen one. The last result opens the catalog's results for what was typed.

## The assistant

The assistant answers questions and works in the apps for the person ([D72](decisions/0072-an-assistant-that-works-in-the-apps.md)). It is on Home, and beside every app from **Assistant** in the app bar or Ctrl+J (Command+J on a Mac). A person signs in to use it.

- **What it can do.** Start a document in an app, list and open the person's documents and cloud files, look up an app's commands, run them, read the document, open attached files, and save a document as a download or a cloud file. An app's commands are those of its spec that its build has, so it can do what a person can do in the app and nothing more.
- **How a request runs.** The shell sends the conversation to `POST /api/assistant`. The accounts Worker adds the instructions, the release's apps and the tools (`services/accounts/src/assistant-prompt.ts`), asks the model and streams its answer. The shell carries out each call in the open window (`apps/shell/src/services/assistant`) and sends the results with the next request, until the model answers without a call. While it works, one line says what it does, such as "Working in Press". Steps that fail are between the model and the app, and the answer says what came of the request. **Stop** ends it at once.
- **Calls to an app.** The shell sends `call` messages over the bridge port, and the app sends one `answer` for each (`AppCall` in the [tool SDK](../packages/tool-sdk/README.md)). The SDK answers with the session given to `trackSession`, and with `agent.json`, the description of the commands, which the build puts beside the page. In a native tool's page, `openware_native::agent::Live` answers in the next frame.
- **Few round trips.** Each answer of the model takes seconds and each command milliseconds, so most work is made to need two answers ([D96](decisions/0096-the-assistant-knows-the-document.md)). A request goes to the model with what the document on screen holds and what its app can do: tips, the everyday commands in full and the ids of all others. Each run answers with what it changed in the document. A search for commands gives the best ones in full. A problem comes with the full description of its command, and a wrong path into the state with the keys that are there.
- **How a document reads.** One line for each paragraph, table or slide, by the number or name that commands take, with its style and what is special about it. Press and Slides word this themselves (`read` of the [headless session](../packages/tool-sdk/src/headless/index.ts)), and the SDK cuts a long document into readings and tells changes from what was read before. An app without `read` is known by its state.
- **What is meant counts.** A number may come as text and a name in small letters. A command that is switched off, or that is given an argument it does not have, is not run, and the model is told so. Problems the assistant meets do not show in the app.
- **Trying it.** [`tests/assistant`](../tests/assistant) has 36 everyday requests, which any model can be tried at ([development.md](development.md#trying-the-assistant)).
- **What it asks first.** Printing and sending wait for **Allow** every time. Deleting, clearing, replacing and opening over a document wait too, unless the assistant made the document in the same conversation. One answer holds for that kind of change to that document until the request is done.
- **What is kept.** The conversation lasts as long as the tab, through reloads. The Worker stores the credits each account used in a month, and no text.
- **Credits.** Each answer's tokens are priced with the owner's prices and taken from the person's monthly credits (see [Accounts](#accounts)). The ring around the person's initials shows the share left ([the sidebar's foot](#signing-in)). With none left, the field says when new ones come, and a request answers `OUT_OF_CREDITS` (429). An answer the person did not wait for counts too.
- **The model.** The owner sets it on the owner page of the subnet site, under **Assistant on openware.app**: the endpoint style (OpenAI-compatible or Anthropic), URL, model, API key, extra request settings and prices. The form starts with SayGM and `deepseek-v4.1-flash-1017`. A request to SayGM asks for its quickest provider (`X-GM-Routing: fastest`), and a DeepSeek model thinks at low effort, because a request takes several answers and each would otherwise wait for long thinking. The extra request settings override the effort, for example `{"reasoning_effort": "high"}`. An answer may take 16,000 tokens (`max_tokens`), which the settings can change. A model that refuses that name needs `{"max_tokens": null, "max_completion_tokens": 16000}`. **Check and save** asks the model to call a tool, and saves only if it does. A change reaches every request within 30 seconds, without a deploy. The key is never shown again, and a new URL or style needs it entered again.

## Updates in the shell

The shell fetches `/releases/current.json` on load, and again on focus or navigation when the last fetch is more than 10 seconds old. A visible tab also fetches it once a minute, because working inside a tool's frame gives the shell no focus or navigation to react to. A fetch that finds the same release changes nothing on the page. An open tool frame stays on the build it opened with, because every stored build of a served tool remains reachable. When a newer build exists, the workspace offers **Load new version**. Opening the tool again loads the newest build. A tool that is turned off is removed from the page, within about a minute in a tab that stays inside it.

## Opening and saving files

An app asks for files and saves them with one call each, `files.open` and `files.save`, and the shell does the rest ([D84](decisions/0084-cloud-files-in-every-app.md)). So every app opens from the cloud and saves to it without doing anything for it, and any app can use any of a person's files.

- **Signed out**, the browser's own picker opens straight away and a save is a download.
- **Signed in, opening** shows the cloud files the app takes, by folder, with **From this device** for the browser's picker.
- **Signed in, saving** asks for a name and a place: **Openware cloud**, with the folder, or **This device**. It starts on the place chosen last. A file with the same name in the folder is replaced, which the dialog says. Files an app saves within 10 seconds of the one before go to the same place without a question, with a number when the name is taken.
- **What does not fit** cannot go to the cloud: a file of more than 100 MB, or more than the storage left. The dialog says so and offers this device.

`apps/shell/src/services/files.ts` has both, and `services/drive.ts` what is in the folders.

## Files between apps

A file moves from one app to another without the person saving it somewhere and opening it again. On the website it goes between browser apps, and on the computer between installed apps ([D63](decisions/0063-files-between-apps-on-the-computer.md)).

**What an app opens.** A tool's `tool.yaml` may list `opens`: the file name extensions it takes from another app, such as `.wav`. The list travels with the release entry and the catalog. A browser app receives through `files.open`, so it also declares that capability; one that declares it without `opens` is offered every file.

**On the website.** On the Files page, every cloud file has **Open with**; after an app saves a file with `files.save`, the shell's "Saved" notice offers **Open in another app** when another app opens that file; like other notices it closes after 5 seconds unless the pointer or keyboard focus is on it. Both list the apps that declare `files.open` and take the file's extension, except the app the file came from. Choosing one keeps the file in the shell's memory for this page session and opens that app, which shows a banner with **Discard**. If the file took a while to fetch and the user went to another page meanwhile, the shell stays on that page and a notice offers **Open <app>** instead; had they gone to the chosen app, its banner is enough and there is no notice. That notice has no countdown: it stays until it is dismissed or the handoff is over, which is when the app takes or refuses the file, the user discards it, or another file takes its place. Nothing is uploaded.

**An app sends from its own menu.** With the capability `files.send`, an app hands Openware one or more files (`openware.files.send`), such as the audio editor's **File > Send To** with the selected audio, the selected tracks or the whole project. Openware offers the apps that open every one of the files: on the website always in the chooser, since the other app opens in the same tab; in a desktop window straight to the one installed app that opens them, or in the chooser when there are several. With none, a notice says so. Several files travel together and arrive together.

**How the app gets the file.** The app's next `files.open` call returns the file at once, without the picker, if it matches the call's `accept` list. A call that allows several files gets every waiting file its list takes; one that does not gets the first. Otherwise the banner says the app does not open that type and the picker runs as usual. The shell also tells the app that a file waits, with the bridge event `files.offered` (`openware.files.onOffered`), right after the app connected when one already waits and when one arrives later. An app that listens calls `files.open` then and has the file without the person pressing its own open command. An offer that arrives before the app listens is kept for its first listener.

**On the computer.** An installed app is a native tool or the desktop version of a browser app, installed by the Openware app.

- **The Openware app records each installed app.** `app.json` in the app's folder holds its id, name, project, version and `opens`, from the catalog. The apps read these records themselves, through `openware_native::handoff` ([crate](../packages/native-sdk/README.md#files-between-apps)), so the Openware app need not be running. An app that was only downloaded from the website can send a file and is no target.
- **Sending starts the other app with the file.** The sending app writes the file into a folder of its own, under `handoff`, and starts the chosen app with the file's path. The copy is removed after a week.
- **A native tool** opens the files it is started with. It has one window (`openware_native::single`): started while that window is open, it gives the window its files and ends, so a sent file joins what the person has open. To send, it offers the installed apps that open the files, as its spec says: the audio editor has **File > Send To** with **Selected Audio**, **Selected Tracks** and **Entire Project**, each listing those apps, the two selection items again in the menu a right-click on a track's audio opens, and **Send Track To** in a track's menu.
- **The desktop version of a browser app** takes the files it is started with, and a second start gives its files to the window that is open. The program hands them to the shell (`/window/files`), which offers them to the app together, as on the website. When the app sends files, or after it saves one, the choices are the installed apps that open them, which the program lists (`/window/handoff/targets`): after a save the notice reads **Open in <app>** when there is one and **Open in another app** with the chooser when there are several. The program writes the files and starts the app once with all of them ([guide](../apps/window/README.md#files-between-apps)).
- **A browser tab reaches no desktop program.** It cannot start one, so on the website only browser apps are offered.

## Working together

People who may edit a shared document have it open at the same time, and each other's changes show about a second later ([D87](decisions/0087-working-together.md)). An app takes part when it declares `session.live` and does five things. The Example does all of them ([`document.ts`](../tests/example/src/model/document.ts) and its notes feature).

1. **Follow the document.** After `session.load`, call `session.follow({ current, apply })` once. `current` gives the document's state as `save` would. `apply(state, current)` shows `state`, which is that document with everybody's changes in it, and answers `true`, or `false` when the document changed since `current` was read. Go on calling `save` as before.
2. **Keep the person's place.** What is selected, the text cursor and what is in view stay with the same things, also when something was put in before them. What a person had selected may be gone.
3. **Undo only their own work.** Other people's changes are no step of the undo history. `mergeStates(after, before, now)` of `@openware/tool-sdk/merge` takes one step back and leaves the rest: `after` and `before` are the document on both sides of the step.
4. **Name new things at random.** Two people who add a slide at the same moment both take the next free name, and then have the same one. A name drawn at random is never taken twice.
5. **Show where everyone is.** Tell the others what this person has selected, or where their text cursor is, with `session.showPlace(place)`: after every command, after `save`, and after `apply`. `session.onPeople(listener)` gives the same of everyone else, as `{ id, name, colour, place }`. Draw a frame around what someone has selected and a cursor where they type, in their colour ([styling.md](styling.md#other-people)).

A place is a small JSON value of the app's own, at most 4,000 characters, and `null` is nowhere. Three rules keep it right:

- **Name things by what stays the same**, such as an object's name or a slide's file, and not by their number where the app has a choice.
- **Move the others' places with the document.** When this person types before someone's cursor, that cursor moves along at once. The code that keeps the person's own place does this too.
- **Check what arrives.** It comes from another computer. Show nothing for a place that is not in the document.

Openware gives each person in a document a colour that nobody else in it has, the one of their initials in the bar. It sends a place after the change it belongs to, and `onPeople` hears of it once that change is shown. Only people who can edit are told of; people who view see the others and are not seen.

The SDK merges by the structure of the state: objects by key, lists by item, XML texts by element, and other texts by word. So keep a document's parts under keys of their own, give the items of a list an `id`, and keep what changes together in one value. When a merged state cannot be shown, `apply` throws, and the app gets the document everybody else has.

In unit tests `platform.othersChange((state) => next)` is another person's change, `platform.showPeople([...])` sets who else is there and `platform.place` is where the app says the person is. A spec's tests have two people in one document with `share` ([validation.md](validation.md#the-headless-session)).

## Printing

An app's frame may open none of the browser's own dialogs, so an app prints through Openware ([D70](decisions/0070-printing.md)). With the capability `files.print` it hands the shell a PDF (`openware.files.print`), and the shell opens the browser's print dialog on it (`apps/shell/src/services/print.ts`):

- **Chrome, Edge and Firefox** print the PDF itself, from the browser's viewer in a hidden frame. The shell's `frame-src` allows `blob:` for this frame.
- **Safari, a browser without a PDF viewer and the desktop windows** print pictures of the pages, which pdf.js draws at 300 dots per inch (`print-pages.ts`). Only they show in print, each on paper of its page's size.

The print job carries the document's name, which the tab shows for a few seconds. The document leaves the page with the next print or when the app's session ends.

## Recording

An app records through Openware ([D89](decisions/0089-recording-through-openware.md)): its own frame gets no microphone. With the capability `audio.record` it calls `openware.microphone.record`, and the shell records (`apps/shell/src/services/microphone.ts`) and sends it the sound, about 40 times a second.

- **Permission.** The browser asks the person whether openware.app may use the microphone. That permission is for all of Openware, so once it is given, the shell asks about each further app itself, and remembers the apps the person allowed in this browser. An app that is not on screen cannot start to record.
- **What shows.** While an app records, the bar has a red microphone that names it. The browser shows its own sign on the tab. The recording ends with the app's session.
- **Which microphone.** `microphone.list()` names them, the one the browser uses first. A browser gives no names before the person allowed recording, so until then there is one, called Microphone.
- **The sound** is as the microphone gives it: the browser does not remove echo or noise or even out the volume. It has two channels and the rate that `list()` gives.

A desktop app records from the computer's devices itself, and in a browser its `openware_native::audio` does all this for it.

## Signing in

Users sign in with Google, or with an email address and a password. Both open the same account, and an account can hold both ([D60](decisions/0060-email-password-google-sign-in.md), [D74](decisions/0074-accounts-without-passkeys.md)). The shell offers the ways whose credentials the accounts service has (see [Accounts](#accounts)). With neither, the panel says that signing in is not set up.

- **One panel.** The sign-in panel opens on **Sign in to Openware**: **Continue with Google** and a form for an email address and a password. Links lead to the other views, and the first control of the new view takes focus.
  - **Create your account**: **Continue with Google**, or a name, an email address and a password.
  - **Check your email**: the 6-digit code sent to the new account's address. Six digits submit by themselves. **Send a new code** and **Use a different address** are below it, and the typed details survive the step back.
  - **Reset your password** and **Set a new password**: an address, then the emailed code with a new password. The reset signs the user in.
- **Google.** **Continue with Google** opens Google in a window of its own, so the page and an open app stay as they are. The window ends on the shell's `/auth/complete` page, which tells the tab that opened it how the sign-in went and closes itself. A browser that opens no window sends the tab to Google instead and back to the page it was on.
- **Where it appears.** The Account page shows the panel in place. Everywhere else it opens as a dialog over the current page: from **Sign in** at the sidebar's foot, from **Sign in** and **Create free account** on the Files page, and when a signed-out person sends the assistant a request. The page behind stays as it was, so an open app keeps its work. A notice then says who signed in.
- **Openware app.** Signed in, the Account page lists the computers where the Openware app is signed in to the account, each with the day it signed in and **Sign out**, which ends that computer's session at once.
- **Sign-in methods.** Signed in, the Account page lists the account's email address, password and Google connection, each with its own form: change the address (confirmed by an emailed code, and by the password when there is one), set or change the password, connect or disconnect Google. The last way to sign in cannot be removed.
- **The sidebar's foot.** Signed in, it shows the user's name and plan, and their initials in a ring that empties as the month's credits are used: amber with 20% left, red with 5%. The button's tooltip has the credits left and the day new ones come. That button opens a menu with **Account** and **Sign out**, which works from any page. The menu closes on Escape, on a press or focus outside it, and when a link in it is followed. Until the first account check answers, a placeholder holds the place, so a signed-in user never sees **Sign in** first.
- **Every tab.** Signing in or out in one tab shows in the shell's other tabs at once. A request that answers `SIGNED_OUT`, because the session ended elsewhere, shows the user as signed out straight away.
- **Failures.** A failed step shows its message next to its form and marks the field that was turned down. A sign-in cancelled at Google shows no error. While a step runs, its button shows a spinner and the other views stay closed.

## Accounts

The accounts Worker (`services/accounts`) holds user accounts. Users sign in with an email address and a password, or with Google ([D60](decisions/0060-email-password-google-sign-in.md), [D74](decisions/0074-accounts-without-passkeys.md)). Every account has a verified email address.

- **Ways to sign in.** Each is on when its credentials are set, as secrets of the Worker or, on the local stack, in the env file given with `--accounts-env`:

  | Setting | For |
  |---|---|
  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. The OAuth client lists `<shell origin>/api/auth/google/callback` as a redirect URI for each environment |
  | `EMAIL_ACCOUNT_ID`, `EMAIL_API_TOKEN`, `EMAIL_FROM` | Email through Cloudflare Email Sending: the account id, an API token with the Email Sending Edit permission, and the sender as `Name <address>` on a domain set up for sending. Signing up with an address, password resets and changing an address need it |
  | `PASSWORD_BREACH_API` | A breached-password list in the Pwned Passwords range format, such as `https://api.pwnedpasswords.com/range`. New passwords found on it are refused. Only the first five characters of a password's SHA-1 are sent |

  `GET /api/me` answers which are on as `methods`, and the shell shows only those. On the test deployment the owner sets these values on the [development sim's Credentials page](devsim.md#sign-in-credentials).
- **Email and password.** Signing up stores the name and the password's hash with a 6-digit code, emails the code, and creates the account when the code comes back, so every stored address is verified. Addresses are stored lower-cased and belong to one account each. A code works for 10 minutes and takes 5 guesses; a newer code for the same address replaces it, and an address gets at most 5 codes an hour (`RATE_LIMITED`, 429). Passwords have 8 to 128 characters and are stored as scrypt hashes. After 5 wrong passwords in a row an account takes none for 15 minutes. Answers do not tell whether an address has an account: signing up with a taken address and resetting an unknown one answer as usual and send that address an email saying what happened, and a wrong password and an unknown address get the same answer after the same work.
- **Google.** `GET /api/auth/google/start` sends the browser to Google with a state, a nonce and a PKCE challenge, which a short-lived HTTP-only cookie keeps for the way back. The callback trades the code for an ID token and checks its signature against Google's keys, and its issuer, audience, expiry and nonce. It signs in the account that holds the Google identity, else the account with the same verified address, which the identity then joins, else a new account. It always answers with a redirect to the shell's `/auth/complete`, with an `error` when nobody was signed in.
- **One way must remain.** Google cannot be disconnected from an account that has no password (`CONFLICT`, 409).

- **How requests reach it.** The site Worker forwards every request whose path starts with `/api/` to the accounts Worker, through its `ACCOUNTS` service binding. The shell calls `/api/` on its own origin, so the session is a first-party cookie there. Tool origins never see it: tools reach accounts only through the bridge, and the shell answers `user.current` and `cloud.*` from this service. Without the binding, `/api/` answers 404, the shell shows accounts as unavailable and `user.current` returns `null`. The local server the harness uses has no binding: with `--accounts <postgres url>` it runs the same accounts handler in its own process, from that database, which it migrates first ([D41](decisions/0041-accounts-in-the-harness.md)).
- **Sessions.** Signing up and signing in, by any way, each start a 30-day session. A session in use renews: `GET /api/me`, which the shell calls on every page load, gives the session its 30 days back once a day of them has passed and sends the cookie again. An account that is used at least once in 30 days therefore stays signed in. Its token is the HTTP-only cookie `__Host-openware_session` on the path `/`, with `SameSite=Lax` and `Secure`. The `__Host-` prefix means a page on another subdomain of the same site, such as a tool origin, cannot set a session cookie the shell would send. When `SECURE_COOKIES` is `false`, as on the local stack's plain HTTP, the cookie is `openware_session` on the path `/api`, without the prefix. A request that carries more than one session cookie counts as signed out. Only a hash of the token is stored. A request that changes something (POST, PUT or DELETE) is refused unless its `Origin` is the shell origin it was sent to, so the staging shell cannot change anything on production either, and signing out needs a JSON body like the other changes, which a page on another origin cannot send without asking first.
- **When sessions end.** Signing out ends the session. Signing in again ends the session that browser held before. Changing the password ends every other session of the account, so a browser that signed in with what was replaced is signed out. Resetting a password ends all of them. Other browsers then get `SIGNED_OUT`. Starting a session also removes the expired ones from the database.
- **The Openware app's sessions.** The Openware app signs in through the browser ([D61](decisions/0061-openware-app-sign-in.md)): it opens the shell's `/account/app` page, the signed-in user approves, and the browser is sent to the app's address on the same computer with a single-use code, which the app exchanges together with a verifier only it holds. Its session is a kind of its own: a bearer token, which the program sends with the requests of its window, which the installed browser apps on the same computer use too, and which does what a browser's session does ([D75](decisions/0075-the-openware-app-is-a-launcher.md)). It is not accepted as a cookie, and a browser's session is not accepted as a token. It lasts and renews as a browser's session does, the Account page lists and ends each one, and an account keeps the 20 newest. The two requests the app sends itself need no `Origin`: they read no cookie.
- **A desktop window's session.** The desktop version of a browser app signs in the same way ([D62](decisions/0062-desktop-windows-for-browser-apps.md)): the shell in the window makes the verifier, the program listens on the computer and opens `/account/app` on the website in the person's browser with the app's id, and the code that comes back is traded by the shell in the window, with its verifier, at `POST /api/auth/app/session`. The request goes through the program, which sends it to the website as the website's own page would and keeps the session cookie the answer sets: the page in the window is the program's own and holds no cookie of the website. A window's session is a browser's session. A code says which of the two it was approved for: one for a window gives no Openware app session, and one for the Openware app no window session.
- **Data.** Postgres, reached through the `HYPERDRIVE` binding, holds the credits each account used by month, users with their verified addresses and password hashes, Google identities, emailed codes as hashes, sessions and the details of each cloud file and work session ([D36](decisions/0036-serverless-postgres.md)). The schema is in `services/accounts/migrations`. `pnpm --filter @openware/accounts migrate` applies new migrations to the database in `DATABASE_URL`. File contents go to an S3 bucket on Hippius, `openware-user-files`, under `users/<user id>/<file id>` ([D83](decisions/0083-user-files-on-hippius.md)). Files are in folders, at most 1,000 for an account and 10 deep; no two in one place have the same name. Each account has 1 GB of cloud storage and at most 10,000 files, and a file can be at most 100 MB. A save that would pass one of these answers `QUOTA_EXCEEDED` (413); when the request's `Content-Length` already shows it, the answer comes before the file is read. A file is encrypted and sent on as it arrives, and is only recorded, in a short transaction, once the bucket has it; a replaced file keeps its old contents until then. Only a body without `Content-Length` is read into memory first, and a file of up to 8 MB is held once more, encrypted, so that it can be sent again when the storage fails in passing. Files are sent back as downloads with a sandbox CSP, so a browser never renders them on the shell's origin.
- **How files are encrypted.** `services/accounts/src/file-cipher.ts` seals every file and work session before it leaves the Worker, with AES-256-GCM in pieces of 256 KB. Each file's key comes from the master key `FILES_KEY`, a random salt and the name the file is stored under, so a file that was changed, cut short or put in another's place does not open. Openware holds the master key: a new password never costs a person their files. **Losing `FILES_KEY` loses every file.** It is not in any backup.
- **Taking the data along and deleting the account.** `GET /api/account/data` answers one ZIP file, made while it is sent, with the account's details, its cloud files, and the state of its work sessions with the files in them. `DELETE /api/account` needs the account's password, or its address when it signs in with Google alone. It deletes everything under `users/<user id>/` first and then the account with all that refers to it, so when the storage fails the account stays and can be deleted again. The account's row in the [backups](#backups) of the database goes within 30 days. The Account page has both under **Your data**, and `/privacy` says what is kept about people and who sees it.
- **Work sessions.** The shell saves a signed-in user's work in a browser app as a work session, which the sessions sidebar lists and reopens on any computer. A work session is not a sign-in session. It holds the app's id, a title and the app's state: a JSON value that says how the work is put together. The client makes each session's id. After the first save the shell sends only what changed ([D85](decisions/0085-documents-with-their-files.md)): the edits between the two states (`services/platform/src/state-edits.ts`) and the SHA-256 of the state they are for. When the saved state is another, the answer is `409` and the shell sends the whole. The state's JSON text goes to the same bucket, encrypted, under `users/<user id>/work-sessions/<session id>`, and its size counts towards the account's 1 GB as a file's does. An account keeps at most 1,000 work sessions, and a save can be at most 100 MB. A session stays with the app it was made in.
- **Files inside documents.** The pictures, sound and video of a document are files the app keeps in scratch storage, which its state names by path. A path counts only when it holds the SHA-256 of the file, so that a shared document somebody tampered with can neither have an app's other files sent, such as its settings, nor put its own in their place (`belongsToDocument` in `apps/shell/src/services/session-files.ts`). The shell finds them there, sends each once after the state is saved, and gives them to the app on a computer that lacks them (`apps/shell/src/services/session-saver.ts`). They are encrypted like cloud files, under `users/<user id>/session-files/<id>`, stored once for an account by what they hold, however many documents use them, and deleted once none does. Each can be at most 100 MB and counts towards the account's 1 GB once. One that does not fit stays on the device: the state is saved all the same, the bar says **Partly saved**, and a notice names the file and the reason. The files of an older document are sent when it is opened where they are.
- **Sharing documents.** The owner of a work session can let others view it ([D86](decisions/0086-sharing-documents.md)). `/api/sharing/<session id>` answers who can open it (`GET`), invites an address and emails it (`POST`), takes one off (`DELETE`) and makes or ends the link (`PUT`). A document's link is its address with `&shared=<token>`, which the shell sends in the `X-Share-Link` header; an invitation's has `&shared=invite`. Each person invited, and the link, can `view` or `edit`; only somebody signed in can edit. `GET /api/work-sessions/<id>` and `GET /api/session-files/<hash>?session=<id>` then answer people other than the owner too, with the owner's name, and who may edit can add files to the owner's account; the rest is the owner's alone. `GET /api/shared` lists what an account is invited to, and `DELETE /api/shared/<id>` takes one off that list. The shell keeps nothing of another person's document on the device, except what the app itself writes to scratch storage. An account can send 50 invitations a day, counted in `invitations_sent`.
- **Live rooms.** `GET /api/live/<session id>` joins a shared document's room over a WebSocket ([D87](decisions/0087-working-together.md)). The room is the Durable Object `LiveRoom` of the accounts Worker, bound as `ROOMS`, one for each document (`services/accounts/src/live`). The messages are in `services/platform/src/live-messages.ts`. The request needs the shell's `Origin`, as a browser sends any site's page along with the cookie. The room saves the document 3 seconds after a change and when the last person leaves, and merges in what was saved outside it meanwhile. While people are in it, a save from outside is answered `409 LIVE` and the shell joins them. Changing or ending somebody's access closes the connections of everyone but the owner, and each page asks again what it may do. A room holds 50 people. A page that loses its connection keeps the person's changes and sends them once it is back.
- **Credits.** AI features are paid for from one pool of monthly credits for each account ([D73](decisions/0073-monthly-credits.md)). A credit is a tenth of a US cent of what the model cost. The owner sets the credits a month for the Free plan and for the Openware plan on the owner page, under **Credits**; a change is in use within 30 seconds. New credits come every month on the day of the month the account was made, at midnight UTC, and unused ones are not carried over. `services/accounts/src/credits.ts` is what a feature calls: `hold` before the work, with the most it can cost, then `settle` with what it did cost. What a request holds counts as used until then, so requests sent together cannot spend the same credits. A request with fewer credits left than it may need still runs, holds them all and is finished, and the next one is refused.
- **AI apps.** `/mcp` is the MCP server a person's own AI app connects to ([agents.md](agents.md#in-the-documents-that-are-open), [D90](decisions/0090-ai-apps-in-open-documents.md)). It signs in with OAuth: `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server` say how, the person agrees at `/account/connect`, and `POST /api/agents/token` gives the app its token. The site Worker sends these paths here too. Each account has a hub, the Durable Object `AgentHub`, which keeps the connected apps and the files in transit and nothing of a document.
- **Usage events.** The shell sends each `telemetry.event` call to `POST /api/telemetry` without cookies, up to 20 at once per tool and then one a second; it drops the events beyond that. The Worker asks the site Worker, through its `SITE` binding, for the environment's current release, which it then remembers for 10 seconds, checks that the tool declares the event in `telemetry_events`, and limits the properties to 20 short values. It then writes the environment, tool, event name and properties to the Analytics Engine dataset `openware_usage`, with no user id, cookie or IP address ([D38](decisions/0038-analytics-engine.md)).
- **Rate limits.** With a `RATE_LIMIT` binding, the Worker counts requests and answers `RATE_LIMITED` (429) past the binding's limit. Requests under `/api/auth/` and usage events are counted for each client address, which Cloudflare gives in `CF-Connecting-IP` and which is only used as the counter's key, never stored; file saves, work session saves, changes to who a document is shared with and downloads of all data are counted for each account. Assistant requests are counted for each account as well, and documents opened by their link and live rooms joined for each client address. Each of the nine has its own count. The local stack and the harness's local server have no limiter, because all their requests come from one address.

| Request | Does |
|---|---|
| `GET /api/me` | The ways to sign in that are on (`methods`), whether the assistant is on (`assistant`), and the signed-in user (`id`, `displayName`, `plan`) with `credits` (`limit`, `left`, `renewsAt`), cloud storage use, `email`, `hasPassword` and the connected `google` address, or `user: null`. Renews a session in use |
| `POST /api/auth/email/sign-up`, `POST /api/auth/email/verify` | `{displayName, email, password}` emails a code and answers `{codeId}`; `{codeId, code}` creates the account and starts a session |
| `POST /api/auth/password/login` | `{email, password}`: signs in |
| `POST /api/auth/password/reset`, `POST /api/auth/password/reset/verify` | `{email}` emails a code and answers `{codeId}`; `{codeId, code, password}` sets the password and starts a session |
| `GET /api/auth/google/start?mode=&intent=&return=`, `GET /api/auth/google/callback` | Signs in with Google, or with `intent=connect` connects Google to the signed-in account. `mode` is `popup` or `redirect`, and `return` the shell path to go on to |
| `PUT /api/account/password` | `{password, current}`: sets the password; `current` is needed when there is one |
| `POST /api/account/email`, `POST /api/account/email/verify` | `{email, password}` emails a code to the new address, with `password` needed when there is one; `{codeId, code}` saves the address |
| `DELETE /api/account/google` | Disconnects Google |
| `GET /api/account/data` | Everything the account holds, as one ZIP file |
| `DELETE /api/account` | `{password}`, or `{email}` for an account without one: deletes the account and everything it holds, and ends its sessions |
| `POST /api/auth/logout` | Ends the session |
| `POST /api/auth/app/approve` | `{challenge, device}`, from the signed-in shell: approves signing the Openware app in on that computer and answers `{code}`, which works once, for two minutes. With `app`, a tool's id, it approves the desktop window of that app, and the code works only at `/api/auth/app/session` |
| `POST /api/auth/app/session` | `{code, verifier}`, from the shell in a desktop window, sent on by the window's program: starts a browser's session, sets its cookie and answers `{user}`, when the code was approved for a window, is unused and in time, and the verifier's SHA-256 is the approved challenge. `400 CODE_EXPIRED` otherwise |
| `POST /api/auth/app/token` | `{code, verifier}`, from the Openware app: answers `{token, user}` when the code is unused and in time and the verifier's SHA-256 is the approved challenge. No `Origin` is needed |
| `GET /api/app/account`, `POST /api/app/sign-out` | From the Openware app, with `Authorization: Bearer <token>`: the user with `email`, and the end of that session. `401` when the session has ended |
| `GET /api/app-sessions`, `DELETE /api/app-sessions/<id>` | Where the Openware app is signed in to the account (`id`, `device`, `createdAt`), and signing one out |
| `GET /api/files?accept=<list>` | The user's cloud files, most recently changed first, optionally only those matching the comma-separated extensions (`.pdf`), types (`image/png`) or type families (`image/*`) in `accept` |
| `POST /api/files`, `PUT /api/files/<id>` | Saves a new file or replaces one. The body is the content, `Content-Type` its type and `X-File-Name` its name. `X-File-Folder` is the folder of a new file, the top without it |
| `GET /api/files/<id>`, `DELETE /api/files/<id>` | Downloads or deletes a file |
| `PATCH /api/files/<id>` | `{name, folder}`: renames a file, moves it to a folder (`null` for the top), or both |
| `GET /api/folders`, `POST /api/folders` | Every folder (`id`, `name`, `parent`), and a new one from `{name, parent}` |
| `PATCH /api/folders/<id>`, `DELETE /api/folders/<id>` | `{name, parent}` renames or moves a folder. Deleting one deletes everything in it |
| `GET /api/work-sessions` | The user's work sessions (`id`, `tool`, `title`, `size`, `createdAt`, `modifiedAt`), most recently changed first. Times are milliseconds since 1970 |
| `GET /api/work-sessions/<id>` | One work session, with its `state` and the `files` in it that the account has |
| `PUT /api/work-sessions/<id>` | `{tool, title, state, files}`: saves a work session under an id the client made. Answers 201 for a new session and 200 for a replaced one, with its details but not its state. A save that names another `tool` than the session's answers `INVALID_REQUEST` (400). `files` are the files the state names (`path`, `hash`, `size`), and `missing` in the answer has the hashes of those the account lacks |
| `PATCH /api/work-sessions/<id>` | `{tool, title, base, edits, files}`: makes edits to the state whose SHA-256 is `base`. `409 CONFLICT` when the saved one is another |
| `PUT /api/session-files/<hash>?session=<id>&path=<path>` | Stores a file that is at the paths given of a session's state. The body is the content, and the hash its SHA-256 |
| `GET /api/session-files/<hash>` | A file of one of the user's sessions |
| `DELETE /api/work-sessions/<id>` | Deletes a work session, and the files in it that no other has |
| `POST /api/telemetry` | `{tool, name, props}`: one usage event |
| `POST /api/assistant` | `{messages}`: the assistant's next answer in a conversation, as lines of JSON: `text` as it is written, then `done` with the whole message and its calls, or `error`. `done` also has the credits left. `503` while no model is set and `429 OUT_OF_CREDITS` with none left |

Errors answer `{ "error": { "code", "message" } }`. `SIGNED_OUT` (401) means nobody is signed in. An id or a name that cannot exist answers `NOT_FOUND` (404) or `INVALID_REQUEST` (400). An emailed code or password that fails its check answers `VERIFICATION_FAILED` (400). An emailed code that expired, was replaced or ran out of guesses answers `CODE_EXPIRED` (400), a new password that is too short, too long or breached answers `WEAK_PASSWORD` (400), and an email that could not be sent answers `UNAVAILABLE` (503). A way to sign in that is not set up answers `UNAVAILABLE` (404).

## Release API

Served by the release service under `/admin/`, with `Authorization: Bearer <ADMIN_TOKEN>`. The releaser, the owner's coordinator and the subnet site use it. The site calls it from the browser, so the service answers CORS requests from the origins in its `ALLOWED_ORIGINS` setting.

| Request | Does |
|---|---|
| `GET /admin/state` | Each environment's current release and last 20 release ids, the schedule, the last promoted id, turned-off tools, `reviews` and `held` (below) |
| `GET /admin/builds/<tool>/<build>` | The build's file list, or 404 |
| `PUT /admin/builds/<tool>/<build>/files/<path>?sha256=<hash>` | Stores one file of a build, sent as the body. Refused unless the bytes have that hash. A file streams into storage, so a build can be of any size; Cloudflare takes up to 100 MB in one file |
| `PUT /admin/builds/<tool>/<build>` | `{files: [{path, sha256, size}]}`: makes the build exist. Refused unless the list hashes to `<build>`, and with 409 naming the files that are not stored. A build that exists never changes |
| `POST /admin/releases` | `{commit, tools}`: a new staging release. Every build must already be uploaded |
| `POST /admin/promote` | Copies staging to production now, as it is, and empties the held-back list |
| `PUT /admin/reviews/<tool>/<build>` | `{verdict, severity, findings, commit, from_commit, model, note}`: the security review of a tool's staging build (below). Replaces an earlier review of the same build |
| `POST /admin/environments/<env>/rollback` | `{release?}`: points the environment at `release`, or at the release before the current one |
| `PUT /admin/schedule` | `{enabled, hours_utc}`: hours (0 to 23, UTC) at which the cron promotes |
| `PUT /admin/disabled` | `{tools}`: tools to stop serving |
| `GET /admin/assistant`, `PUT /admin/assistant`, `DELETE /admin/assistant` | The assistant's model, and prices, without its key. `PUT` takes `{api, url, model, api_key, settings, prices}` and saves them once the model has called a tool; an empty `api_key` keeps the saved one. `DELETE` switches the assistant off. The accounts Worker answers, through the `ACCOUNTS` service binding |
| `GET /admin/credits`, `PUT /admin/credits` | The credits a month of each plan. `PUT` takes `{free, openware}`, two whole numbers |

A review's `verdict` is `passed` or `held`, and its `severity` is `none`, `low`, `medium`, `high` or `critical`. `findings` lists at most 100 findings, each `{severity, file, summary}`: a severity from `low` to `critical`, a file of at most 300 characters and a summary of at most 500. `commit` is the full hash of the commit the staging build came from, and `from_commit` that of the build production serves, or `null` when production does not have the tool. `model`, at most 200 characters, names the model that did the review, and `note`, at most 500, sums it up. The service adds `reviewed_at`, the time the review arrived, and answers `{review}` with what it stored. A review that breaks any of these rules is refused with 400; other fields in the body are not stored.

In the state, `reviews` has one entry for each tool whose staging build production does not serve, by tool id: the stored review of that build, or `null` while none has arrived. `held` lists the tools whose new build the last scheduled promotion did not take; it is empty after the owner's promotion.

## Run locally

Build first (`pnpm build`), then:

```sh
pnpm stack
```

This starts the release service, both platform Workers and the accounts Worker under Cloudflare's local runtime, the first three sharing one local bucket, publishes the working tree's builds to staging and production, and fires the promotion cron at the top of every hour, which local development does not do on its own. Open http://app.localhost:4173 or http://staging.app.localhost:4173. The release service listens on http://127.0.0.1:4176 with the token `local-admin`; the subnet site's owner page uses both by default. The stack takes another token from `OPENWARE_RELEASE_TOKEN`; it may hold only letters, digits and `. _ ~ + / = -`, and the stack does not start with an empty one. The stack hands the token to the release service in the file `<state>/release-service.env`, which only its user can read, not on a command line, where every user of the machine could read it. State persists in `services/releases/.wrangler/state`; pass `--fresh` to start empty.

To publish again after rebuilding a tool, run `pnpm --filter @openware/releases publish:local` (add `--promote` to update production too).

To trigger the cron by hand: `curl "http://127.0.0.1:4176/cdn-cgi/local/scheduled?time=<epoch ms>"`.

`stack.ts` (`services/releases/src/local/stack.ts`) also takes `--environments <file>` (a JSON list replacing the local environments), `--allowed-origins` (subnet site origins, comma separated), `--site-port`, `--tools-port` and `--release-port`, to serve other hostnames, for example behind a Cloudflare Tunnel. When the environments in that file use `https://` origins, the stack runs every Worker with `--upstream-protocol https`. Behind a tunnel or proxy that ends TLS, the local runtime would otherwise rewrite the `Origin` header of each request to `http://`, and the accounts Worker would refuse every sign-in and sign-up with `Unknown origin` (403).

The accounts Worker listens on http://127.0.0.1:4178 and keeps its local state in `services/accounts/.wrangler/state`, which `--fresh` leaves alone. Its database is Postgres in the Docker container `openware-accounts-db`, on port 5433 with the volume `openware-accounts-db`. The stack starts the container, creates the database when it is new and applies the migrations, so Docker must be running. These options change that:

| Option | Does |
|---|---|
| `--database <url>` | Uses another Postgres, which the stack only migrates. `OPENWARE_ACCOUNTS_DATABASE` sets the same. |
| `--accounts-port`, `--accounts-state` | Another port or state folder for the accounts Worker. |
| `--fresh-accounts` | Empties the accounts state and drops and recreates the database, for throwaway test stacks. It only works on databases in `openware-accounts-db`. |
| `--accounts-env <file>` | An env file with the accounts Worker's credentials for Google sign-in, email and the breached-password list (see [Accounts](#accounts)). A way to sign in without its credentials is not offered. wrangler reads the file only when a Worker starts, so the stack checks the file every second and starts the accounts Worker again when it changed. The other Workers keep running. |
| `--identity-fixtures` | Serves stand-ins for Google, Cloudflare's email API and the breached-password list on `--fixtures-port` (4179) and points the accounts Worker at them, so a throwaway stack offers every way to sign in without real credentials. The stand-in Google asks for an address in a form, the mailbox answers `GET /mail/messages?to=<address>` with what was sent, and the list holds `password123`. `pnpm e2e` uses it. |
| `--secure-cookies` | A `Secure` session cookie, for `--environments` on other origins or HTTPS. |
| `--without-accounts` | Runs without the accounts Worker and without Docker. `/api/` answers 404 and the shell shows accounts as unavailable. |

Each stack keeps its own list of running Workers in `<state>/registry`, so two stacks on one machine never reach each other's Workers. Every wrangler command started in `services/releases`, `services/platform` or `services/accounts` removes the temporary folders in that package's `.wrangler/tmp` that were last changed over a day ago, and a running stack's Workers hang without theirs; so each stack renews the age of those folders every hour. `pnpm e2e` gives accounts their own database, `accounts_e2e`, which `--fresh-accounts` recreates each time that stack starts.

## Tests

| Test | Covers | Run |
|---|---|---|
| `services/platform/test` | Serving rules, byte ranges, what the Workers keep between requests, environments, build id vector, release entries, working-tree builds, the update feed and the app catalog | `pnpm --filter @openware/platform test` |
| `services/releases/test` | Release API, the upload size limit, security reviews and the promotion that waits for them, rollback, schedule, history, schema | `pnpm --filter @openware/releases test` |
| `services/accounts/test` | Sign-up, sign-in, sessions and when they end, credits, origin checks, the migration that removed passkeys, cloud files, storage and file limits, request size limits, rate limits and usage events, against a throwaway Postgres container | `pnpm --filter @openware/accounts test` (needs Docker) |
| Tests in `apps/shell/src` | Routes, app tiles and their colour contrast, the first-paint token fallbacks and script, catalog filters, Recently used, release rereads, the bridge host and its request cap, toasts, dialogs, scratch storage, handoffs, usage event limits, account checks, the Account page's steps, where focus goes after a row is removed, and cloud calls | `pnpm --filter @openware/shell test` |
| `subnet/releaser/tests` | Build ids, the release loop | `uv run pytest releaser/tests` |
| `subnet/releaser/tests/test_reproducible.py` | Release builds are byte-identical to harness builds of the same commit | `uv run pytest -m docker releaser/tests/test_reproducible.py` |
| `tests/security`, `tests/accessibility`, `tests/platform` | Phase 1 security tests and update handling, against the Workers | `pnpm e2e` |
| `tests/shell` | Shell pages, navigation, the workspace, files and handoffs between apps, against the Workers | `pnpm e2e` |
| `tests/accounts/accounts.spec.ts` | The signed-in Account page with its credits, signing out and back in there and from the dialog without leaving the page, the sidebar's menu, and one tab following another's sign-in and sign-out | `pnpm e2e` |
| `tests/accounts/sign-in-methods.spec.ts` | Signing up with an email address and a password through the emailed code, signing in with them, changing and resetting the password, and Google from its own window: signing in, cancelling, connecting to an account and joining the account with the same address. Runs in every browser against the stack's stand-ins | `pnpm e2e` |
| `tests/accounts/app-sign-in.spec.ts` | Signing the Openware app in through the browser: approving, the code that arrives at the app's address on this computer and works once, the app's session, the Account page's list of computers and signing one out, a signed-out visitor, Cancel, a malformed link and the three ending pages. One test runs the Openware app's own debug build through all of it, and is skipped when `target/window/debug/openware-desktop` is not built. Another puts the page into a desktop window's mode and plays the window's program: the sign-in dialog, the code traded for a session, the account menu and signing out | `pnpm e2e` |
| `tests/accounts/desktop-window.spec.ts` | A browser tool packaged in the desktop window's debug build (`apps/window`), its page used through WebKit's driver in a display of its own. Without any platform: the app runs from the program's file, its frame is apart from the shell and cannot ask the program, requests without the page's token are refused, accounts are unavailable, addresses of the web go to the browser and the app is not replaced, a download is saved, and data stored the moment before the window closed is kept. With the stack: signing in through the test's browser, the session kept by the program and not by the page, signing out, and a cancelled sign-in. With a website that cannot be reached: **No connection**. With a site that has a newer signed version: the update found, shown and installed. With a tool that opens and saves files: a file the program is started with reaches the app, also from a second start, and a saved file goes to an installed app that opens it. And the command line. Chromium only, and skipped without the build, a built tool, `WebKitWebDriver`, `xvfb-run`, `openbox` or `xdotool` | `pnpm e2e` |
| `tests/accounts/openware-app.spec.ts` | The Openware app packaged from its debug build (`apps/desktop`), used as the desktop windows are: it shows the site, signs in through the test's browser, its assistant writes in an app inside the window, and the Account page signs it out. With a signed app on a website of the test's: installing it, opening it from the computer once the website is gone, and uninstalling it. Chromium only, and skipped without the builds of `apps/desktop` and `apps/window` or what drives the window | `pnpm e2e` |
| `tests/lighthouse/run.ts` | Lighthouse scores for `/`, `/apps` and the workspace of every app in the current release, with the mobile and desktop presets. Performance and accessibility must be 90 or more | `pnpm lighthouse`, against a running stack |
| `subnet/e2e/test_platform.py` | A merge on the local chain reaches staging and loads in the shell; scheduled promotion; rollback | `uv run pytest -m full e2e/test_platform.py -s` |

`pnpm lighthouse` needs a stack that is already running: `pnpm stack` after `pnpm build`, or the stack `pnpm e2e` starts. It reads the release the shell reads, audits each page three times in Playwright's Chromium and keeps the run with the median performance score, because scores move with the load on the machine. It prints the performance, accessibility, best practices and SEO scores of every page and saves the HTML reports in `lighthouse-report/`, which git ignores. `--runs 1` gives a quicker, noisier answer, and `--base <url>` audits another shell origin than http://app.localhost:4173. The mobile preset slows the CPU four times, which Lighthouse tunes for fast machines; when it rates the machine's CPU below 1000, the command says so, because mobile performance scores then come out lower.

Browser tests that need an account use `signIn` from `@openware/e2e` (`packages/e2e/src/accounts.ts`). It signs up a new account by email through the accounts API, with the code from the test mailbox, and signs the page's browser context in. `addCloudFile` puts a file in that account's cloud storage. Both need the accounts service. They work against the local stack and in the harness, whose sandbox image runs PostgreSQL and gives each served shell its own empty database ([harness](harness.md#sandbox), [miner guide](guides/miner.md#your-own-browser-tests)).

## Hosting

The four Workers and the subnet site run on Cloudflare, once for openware.app and once for the testnet, each with its own addresses, storage and accounts ([D94](decisions/0094-the-testnets-own-addresses.md)). One command sets everything up from a hosting file, and running it again changes only what differs:

```sh
node services/releases/src/hosting/deploy.ts \
  --hosting services/releases/hosting/openware.app.json \
  --settings <settings file> --release-token-file <release token file>
```

| Hosting file | Website | Staging | Subnet site | Coordinator | Releases |
|---|---|---|---|---|---|
| `services/releases/hosting/openware.app.json` | openware.app | staging.openware.app | subnet.openware.app | coordinator.openware.app | releases.openware.app |
| `services/releases/hosting/testnet.json` | testnet.openware.app | testnet-staging.openware.app | testnet-subnet.openware.app | testnet-coordinator.openware.app | testnet-releases.openware.app |

Give each its own settings file and release token. `deployment` in the testnet's file ends the name of its Workers, buckets and dataset with `-testnet`, so both fit in one Cloudflare account. Its hosts have a dash where a dot would need a paid certificate: Cloudflare's free one covers one level under the zone.

A hosting file names the zone, the environments, the release service's host, the subnet site's host and the coordinator it reads, the tool route, the hosts under that route that other servers answer, the accounts Worker's rate limit and the name of the Hyperdrive configuration. The settings file holds `KEY=VALUE` lines and nothing prints them:

| Setting | What it holds |
|---|---|
| `CLOUDFLARE_API_TOKEN` | A token made from the "Edit Cloudflare Workers" template, with Account · Hyperdrive · Edit, Account · Workers R2 Storage · Edit and Zone · DNS · Edit added |
| `NEON_DATABASE_URL` | The accounts database's connection string, without connection pooling |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Left empty, it is off |
| `EMAIL_ACCOUNT_ID`, `EMAIL_API_TOKEN`, `EMAIL_FROM` | Email sign-in through Cloudflare Email Sending. Left empty, it is off |
| `FILES_ACCESS_KEY`, `FILES_SECRET_KEY` | An access key that can read and write the bucket for user files, which the hosting file names in `user_files`. The bucket has to exist |
| `FILES_KEY` | What user files are encrypted with, from `openssl rand -base64 32`. Make it once, never change it, and keep a copy apart from this file: without it no file opens |

The command:

1. Builds the shell, and the subnet site with the hosting's coordinator and release service addresses.
2. Creates the R2 buckets the Workers bind and the Hyperdrive configuration, with its query cache off so that credits and files are never shown out of date, and applies the accounts migrations to the database.
3. Writes each Worker's hosted configuration from its wrangler file in the repository, next to it, deploys the Worker and removes the file. Each keeps its code and bindings and gets the hosting's origins; none has a `workers.dev` address.
4. Sets the release service's `ADMIN_TOKEN` and the accounts Worker's secrets, which a running accounts Worker gets before its new code. A sign-in secret left empty is removed, which turns that way of signing in off. Without the three `FILES_` settings the command stops before it changes anything.
5. Puts each shell origin, the release service and the subnet site on a custom domain, after removing a DNS record the host already had, such as a tunnel's. Routes the tool route to the tools Worker and each other host to no Worker.
6. Checks `/api/me` on each shell, the release service's `/health` and the subnet site.

`--only <worker>` deploys one part (`releases`, `site`, `accounts`, `tools` or `subnet-site`), and `--skip-build` deploys the builds already in `dist/`. The first deploy puts the release service and the site Worker up without their binding to the accounts Worker, which does not exist yet, and binds them once it is up.

Tool origins may share the shell's registrable domain, as openware.app's do (`https://tool-<tool>.openware.app`). The session cookie has the `__Host-` prefix, so a tool page cannot set or replace it, a request that carries two session cookies is refused, and the accounts Worker refuses every request whose `Origin` is not a shell origin. The tools Worker is routed on `*.openware.app/*`, which the testnet's longer `*-testnet.openware.app/*` goes before, and which also matches names other servers answer, such as the coordinator. Hosted, its `OTHER_HOSTS` setting is `origin`: a request for a host that is no tool origin goes on to that host's own origin, as if no Worker were routed there. The hosts the hosting file lists in `other_hosts` are routed to no Worker at all, so their traffic never passes through it.

The accounts Worker, `openware-accounts`, gets these from the deploy:

| Setting | What it needs |
|---|---|
| `hyperdrive` | A Hyperdrive configuration for the production Postgres, Neon ([D36](decisions/0036-serverless-postgres.md)), in place of the `local` id. The deploy applies the migrations first, as `DATABASE_URL=<url> pnpm --filter @openware/accounts migrate` does. |
| `r2_buckets` | The `openware-owner-settings` bucket, bound as `SETTINGS`, for the owner's settings (`config/assistant.json`, `config/credits.json`). The local stack also has `openware-user-files`, bound as `FILES`, in place of the S3 bucket. |
| `FILES_BUCKET` | The endpoint, region and name of the S3 bucket for user files, from the hosting file, with the secrets `FILES_ACCESS_KEY`, `FILES_SECRET_KEY` and `FILES_KEY`. |
| `limits` | Room for a download of everything an account holds, which asks for each file and packs up to 1 GB. |
| `analytics_engine_datasets` | The `openware_usage` dataset, bound as `ANALYTICS`, for usage events. |
| `ratelimits` | A rate limiter bound as `RATE_LIMIT`, such as `{ "name": "RATE_LIMIT", "namespace_id": "<a number unused in the account>", "simple": { "limit": 300, "period": 60 } }`. The limit holds for each address's sign-in requests, each address's usage events, each account's file saves and each account's work session saves alike, so keep it above the 80 usage events a minute the shell sends for one tool. `wrangler.jsonc` has none, so the local stack is not limited; without the binding nothing is. |
| `services` | `SITE`, bound to the site Worker. The site Worker binds back to `openware-accounts` as `ACCOUNTS`, which forwards `/api/`. |
| `SECURE_COOKIES` | `true`, or left out, so the session cookie is only sent over HTTPS. Only the local stack sets `false`. |
| `ENVIRONMENTS` | The same shell and tool origins as the platform Workers. Requests that change something must come from one of these shell origins. |

### Backups

User files are not backed up: a free account may hold 1 GB, so copies would double what is stored. They are as safe as Hippius keeps them, and a file that is deleted is gone.

`services/accounts/backup/backup.sh` backs up the accounts database: people's names, addresses and password hashes, and the lists of their files. Run it daily on a server with Docker, for example from a systemd timer, with the settings of `backup.env.example` in `backup.env` beside it. It encrypts the dump with a password of its own, sends it to a bucket and removes the dumps older than 29 days. The server keeps no copy.

To restore a dump, run these in the script's folder:

```sh
docker run --rm --env-file backup.env -v "$PWD:/here" rclone/rclone:1 --config /dev/null copy backups:<date>.dump /here
docker run --rm -i --env-file backup.env postgres:18-alpine \
  sh -c 'pg_restore --no-owner --clean --if-exists --dbname "$ACCOUNTS_DATABASE_URL"' < <date>.dump
```
