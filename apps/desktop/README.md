# Openware app

The desktop program that lists every app of the openware. It installs, opens, updates and removes the desktop apps. A browser app opens in the browser. One that has a desktop version can be installed too: the same app in a window of its own, which works without a connection. A person can sign in to their Openware account in it; the app works the same signed out. The decision is [D56](../../docs/decisions/0056-openware-app.md).

The owner writes this program. It is built from the `openware-native` crate ([`packages/native-sdk`](../../packages/native-sdk/README.md)): its controls, its texts, and the checks that decide whether a download is installed.

## What it does

| Action | Result |
|---|---|
| **Install** | Downloads the app for this computer, checks the owner's signature and the SHA-256, and puts the program in the apps folder. Adds the app to the application menu, and leaves the app's record beside it (see [Files between apps](#files-between-apps)). A browser app's desktop version installs the same way. See [Browser apps as desktop apps](#browser-apps-as-desktop-apps). |
| **Open** | Starts an installed app. A browser app that is not installed opens in the browser. |
| **Open in Browser** | Opens an installed browser app in the browser. |
| **Update**, **Update All** | Replaces an installed app with the newer version the platform offers. |
| **Uninstall** | Removes the app's folder and its application menu entry. The app's own settings stay. |
| **Details** | The installed and the latest version, the download size and what each version added and fixed. |
| **Open App Page** | The app's page on the website. |
| **Update and Restart** | Installs the Openware app's own update and starts the new version. |
| **Sign In** | Opens the website in the browser to sign in, and signs the Openware app in once the person has agreed there. See [Signing in](#signing-in). |
| **Manage Account** | Opens the account's page on the website. |
| **Sign Out** | Forgets the session on this computer and ends it at the accounts service. |

The side of the window has **All apps**, **Desktop apps**, **Browser apps**, **Installed** and **Updates**, and the account and **Preferences** at its end. Signed out, the account is the **Sign In** button. Signed in, it is the person's initials, name and plan, with a menu that has **Manage Account** and **Sign Out**. The **File** menu has the same actions. Each app is a card: its tile and name, what it is for, where it stands, and the action that fits (Install, Update or Open). A browser app's card has **Open**, and **Install** beside it while the app is not installed and the platform has its desktop version for this computer. The card's menu has **Details**, **Open App Page**, and for an installed app **Open in Browser** (browser apps), **Show in Folder** and **Uninstall**. An installed browser app is listed under **Browser apps** and **Installed**, and under **Updates** when the platform offers a newer version. **Preferences** holds the language, the channel (Stable follows production, Preview follows staging) and whether installed apps get an application menu entry.

The window is dark only and wears the website's look ([D57](../../docs/decisions/0057-dark-shell-and-similar-search.md)): the same tokens, the same gradient around the search, and each card lit in the colour of its app's tile.

**Search apps** finds apps as the website's search does. Every word must fit the app: in its name, description or project, as a typing mistake of one of their words, or through a topic. A topic lists the words for a kind of work and the well-known programs for it, so `audacity` finds the audio apps, and such a card says **Similar to Audacity**. Ctrl+F moves the keyboard focus to the search. The topics are the website's file, `apps/shell/src/search-topics.json`, and both searches pass the cases in `apps/shell/src/search-cases.json`.

The app asks the platform when it opens, every 30 minutes while it is open and on **File > Check for Updates**. It installs only on request and runs only while its window is open.

The window never waits for the platform to list the apps. It keeps the platform's last answer for each channel and lists the apps from it the moment it opens, with the time of that answer in the status bar. The app list, the Openware app's own update and the versions of apps that updated themselves are then asked for beside each other, and each shows as soon as it is known. Only the very first start has nothing to list until the platform answers. An answer the app cannot read never replaces the kept one.

## Browser apps as desktop apps

A browser app can have a desktop version: the desktop window (`apps/window`) with the app's files inside, so it works without a connection ([D62](../../docs/decisions/0062-desktop-windows-for-browser-apps.md)). The platform releases it as the app's own signed download, and the catalog lists such an app with both `open`, its address in the browser, and `downloads`. A browser app without a download for this computer, or with one the Openware app cannot verify, only opens in the browser.

**Install** on such an app:

1. Downloads the app's download, checks the owner's signature for the app's id and version and the SHA-256, and puts the program in the app's folder: `<apps folder>/<id>/<id>` (`<id>.exe` on Windows). This is the path every desktop app takes.
2. Has the program draw the app's tile (`<program> icon <file>`), as `icon.png` on Linux and `icon.ico` on Windows, and adds the app to the application menu with that icon. The entry names the window's class, `openware-<id>`, and passes no files.
3. Tells the program which channel to follow (`<program> channel stable|preview`): the website its account is on and where its own updates come from. It is the channel the Openware app follows. Changing the channel in **Preferences** tells every installed app of this kind.

A program that does not draw its icon or take its channel within five seconds is installed all the same. **Update** does the three steps again. The installed program also updates itself, as every desktop app does, after which the Openware app asks it which version it is (`<program> version`).

On Linux the window needs the system library WebKitGTK 4.1. When the installed program cannot say its version, the install is kept and the card says which package to install.

## Signing in

Signing in is optional, and it signs in the Openware app only. An installed app is never given the session.

The person signs in on the website, with whichever way their account uses (Google, a passkey or a password). The Openware app never sees a password.

1. **Sign In** makes the secrets of one sign-in and starts to listen on this computer only (`127.0.0.1`, a port the system picks).
2. The browser opens `<site>/account/app` with a challenge, the port, a state and this computer's name. The site is the website of the channel the app follows.
3. The person signs in there and agrees. The website sends the browser back to the app with a code that works once.
4. The app trades the code for a session of its own (`POST <site>/api/auth/app/token`), with the secret only it holds, and sends the browser on to a page that says how it went.

While the app waits, a dialog shows the link with **Copy Link** and **Open Browser Again**, for a browser that did not open. The app gives up after 5 minutes or on **Cancel**. A request that does not carry the sign-in's state is refused, so no other page or program on the computer can end the sign-in.

- **What is kept.** The session's token, the site it belongs to and the person's name and plan, in `account.json` in the app's settings folder. On Linux only the owner can read the file (mode `0600`). On Windows it is in the person's own folder, which other users cannot read.
- **Where the token goes.** Only to the site it came from, over HTTPS, and only to `GET /api/app/account` and `POST /api/app/sign-out`. A session kept for a site this build was not made for is not used.
- **Checks.** The app asks the accounts service whether the session still holds when it opens and with each check for updates. A session the service has ended is forgotten, and the app says so. When the service cannot be reached the session is kept, so the app works offline.
- **Signing out.** The session is forgotten on this computer at once. If the accounts service cannot be told, its side of the session ends by itself.

## Files between apps

An installed app can send a file to another installed app, which opens with it ([D63](../../docs/decisions/0063-files-between-apps-on-the-computer.md), [platform.md](../../docs/platform.md#files-between-apps)). The apps find each other through the Openware app:

- **A record for each installed app.** After an install or an update the Openware app writes `app.json` into the app's folder: the app's id, name, project, version, and the file name extensions it opens, as the catalog lists them under `opens`. Each time the catalog is read, the records of the installed apps are written again, so a change to what an app opens arrives without an update.
- **The apps read the records themselves** (`openware_native::handoff`), so the Openware app need not be running.
- **Uninstalling removes the record** with the app's folder.

## Where files go

| Files | Windows | Linux |
|---|---|---|
| Installed apps, one folder each, with the app's record `app.json` | `%LOCALAPPDATA%\openware\apps\<id>\` | `~/.local/share/openware/apps/<id>/` |
| Application menu entries | Start menu, folder **Openware** | `~/.local/share/applications/openware-<id>.desktop` |
| Preferences and the list of installed apps | `%LOCALAPPDATA%\openware\` | `~/.local/state/openware/` |
| The signed-in session, `account.json` | `%LOCALAPPDATA%\openware\` | `~/.local/state/openware/` |
| The platform's last answer for each channel, `catalog-stable.json` and `catalog-preview.json` | `%LOCALAPPDATA%\openware\` | `~/.local/state/openware/` |
| An installed browser app: its program and its icon | `%LOCALAPPDATA%\openware\apps\<id>\` | `~/.local/share/openware/apps/<id>/` |

Nothing needs administrator rights. `OPENWARE_APPS_HOME`, `OPENWARE_MENU_HOME` and `OPENWARE_AGENT_HOME` name other folders, which the tests use.

## Command line

```
openware-desktop list
openware-desktop install APP...
openware-desktop update [APP...]
openware-desktop uninstall APP...
openware-desktop open APP
openware-desktop version
openware-desktop sign-in
openware-desktop sign-out
openware-desktop account
```

An `APP` is an app's id, as `list` shows it. `update` without an id updates every installed app. `install`, `update`, `uninstall` and `open` take a browser app as they take a desktop app: `install` puts its desktop version on the computer, and `open` starts that when it is installed and opens the browser otherwise. In `list --json` an app has `kind` (`browser` or `desktop`), `state` (`browser` for a browser app that is not installed, `installed` and `update` for one that is) and `installable`, which says whether `install` can put the app on this computer. When an installed window still needs something, the result of `install` carries a `notice`. `--json` prints one JSON document, and `--channel stable|preview` follows that channel for the run. The exit code is 0 when everything was done, 1 when something was not and 2 when the arguments make no sense.

`sign-in` opens the browser, prints the address for a computer whose browser does not open, and waits until the sign-in ends. With `--json` the address goes to the error stream, so the output stays one document. `account` prints who is signed in, and ends with 1 when nobody is.

## Source layout

| Path | Holds |
|---|---|
| `src/main.rs` | The entry point: the command line when the arguments name a mode, the window otherwise |
| `src/cli.rs` | The command line |
| `src/model/` | Everything without a window: folders, preferences, the list of installed apps, the platform's kept answer (`catalog.rs`), the session that installs and removes, the account (`account.rs`), browser apps as desktop apps (`window.rs`), application menu entries, the search. No interface code. |
| `src/app/` | The window, built from `openware_native::ui`. `paint.rs` holds what the app paints itself: the gradient, the glows and the Openware mark. |
| `locales/` | One catalog for each of Openware's languages ([languages](../../docs/languages.md)) |
| `tests/cli.rs` | The real program against a platform on this computer, with downloads signed by a test key. For signing in, the test plays the browser and the accounts service |
| `tests/texts.rs` | Every text the source asks for is in `en.json`, and every language has the same texts |
| `tests/harness/openware-app.spec.ts` (repository root) | The window, used through the accessibility interface |

## Build and test

The crate is its own Cargo workspace and builds offline from `target/native-vendor`, like a native tool:

```sh
bash scripts/native-vendor.sh
cargo test --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
cargo clippy --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml --all-targets -- -D warnings
cargo fmt --check --manifest-path apps/desktop/Cargo.toml
(cd apps/desktop && cargo deny --locked --config ../../deny.toml check)
```

The window has a test of its own, which opens the debug build in a desktop session against a platform of the test's and uses it through the accessibility interface: it installs a desktop app and a browser app, opens the browser app in its window, searches by an app's own words and by a well-known program, opens the preferences, updates, signs in and out, and removes both apps.

```sh
cargo build --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
OPENWARE_NATIVE_APP=$PWD/target/native/debug/openware-desktop OPENWARE_BROWSERS=native \
  OPENWARE_FILES=tests/harness/openware-app.spec.ts OPENWARE_REPORT=/tmp/openware-app.json \
  bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts
```

`cargo run` opens the window. A build that was not packaged knows no platform, so it lists only installed apps. To try it against a platform, give a debug build the test settings of [`openware-native`](../../packages/native-sdk/README.md#test-settings) in the file `OPENWARE_UPDATE_TEST` names.

## Package and publish

```sh
scripts/openware-package.sh --environments <environments.json> --public-key <public key>
pnpm --filter @openware/releases publish:local --only openware
```

The first command writes `apps/desktop/dist`: one download per system, `downloads.json` and `version.txt`. The environments file gives the two update sites, and the key signs the downloads. Use the key the desktop tools are signed with: the Openware app installs only what that key signed.

The second command uploads that build and adds the entry `openware` to the staging release, keeping every other entry. It reaches production with the next promotion. See [platform.md](../../docs/platform.md#the-openware-app).

The version is `major.minor` from `Cargo.toml`, then the number of commits that changed the app's folder, the `openware-native` crate, the theme, the search topics, the toolchain or the packaging scripts.
