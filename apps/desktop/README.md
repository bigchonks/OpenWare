# Openware app

A launcher: it installs, updates and removes apps, starts each one in its own window, and has an assistant that works in those windows. It never opens the web version of an app. A person can sign in to their Openware account in it; everything but the assistant works signed out too. The decisions are [D56](../../docs/decisions/0056-openware-app.md) and [D75](../../docs/decisions/0075-the-openware-app-is-a-launcher.md).

The owner writes this program. Its window is the one of the browser apps' desktop versions ([`apps/window`](../window/README.md)), its two screens are a page of the shell ([`apps/shell/src/ui/launcher`](../shell/src/ui/launcher)), and the checks that decide whether a download is installed are those of `openware-native` ([`packages/native-sdk`](../../packages/native-sdk/README.md)).

## What it does

A rail of icon buttons at the left leads to the two screens, the preferences and the account:

- **Home** has the installed apps as icons along the top, and the assistant under them.
- **Apps** has every app the platform offers as a card, with what it is for, its tags and its size. A search finds apps by name, by purpose and by the names of well-known programs. The tags filter the cards. Ctrl+F leads to the search. The rail counts the apps with an update.

The owner writes each app's description in [`product/projects.yaml`](../../product/projects.yaml), and its tags come from the words in it ([docs/platform.md](../../docs/platform.md#descriptions-and-tags)).

| Action | Where | Result |
|---|---|---|
| **Open** | An app's icon on **Home**, or its card | Starts the installed program, or brings its window to the front. A dot marks an app that is open |
| **Install** | The app's card | Downloads the app for this computer, checks the owner's signature and the SHA-256, and puts the program in the apps folder. Adds the app to the application menu, and leaves the app's record beside it (see [Files between apps](#files-between-apps)) |
| **Update**, **Update all** | The app's card or its icon's right-click menu, and the top of **Apps** | Replaces an installed app with the newer version the platform offers |
| **Show in folder** | The card's **More** menu, or the icon's right-click menu | Opens the app's folder in the system's file manager |
| **Uninstall** | The card's **More** menu, or the icon's right-click menu | Removes the app's folder and its application menu entry. The app's own settings stay |
| **Preferences** | The foot of the rail | The channel (Stable follows production, Preview follows staging), the Openware app's own update, whether updates are installed automatically, and whether installed apps get an application menu entry |
| **Account** | The person's initials at the foot of the rail, in a ring that shows the credits left. The tooltip has the numbers | Opens the account page in the browser, or signs out |

The app asks the platform when it opens and every 30 minutes while it is open. It installs only on request and runs only while its window is open. A second start shows the window that is open.

## The assistant

The person types what they want on **Home**. The conversation is the shell's ([D72](../../docs/decisions/0072-an-assistant-that-works-in-the-apps.md)); the work happens in the apps' own windows:

1. The assistant opens the app it needs. When the app is not installed, it asks the person before it installs it.
2. The program passes each request to the app (`src/model/link.rs`). A browser app's window takes it through `openware_native::single` and gives it to its page ([Calls from the Openware app](../window/README.md#calls-from-the-openware-app)). A native tool takes it through its `mcp` command, once the person has let the assistant in. The name of the tool's own folder comes from that server.
3. The assistant asks before it changes a document it did not make. A window that opened on earlier work counts as the person's own.

## How the window is served

The program carries the built shell after itself in the same file, in the bundle the desktop window reads ([The app inside](../window/README.md)). It answers its window's requests as the desktop window does, with these differences (`src/hub.rs`):

| Address | Answer |
|---|---|
| `/releases/current.json` | The apps the platform offers and the installed ones, with their names, colours and the files they open. It names no builds: the window shows no app |
| `/api/*` | The account service of the channel's website, with the program's own session |
| `GET /window/state`, `POST /window/updates/check`, `/updates/install`, `/updates/automatic`, `/channel` | The Openware app's own version, channel and updates, as in the desktop window |
| `GET /window/library` | Every app, where it stands on this computer, what is being done to it, whether it is open and whether the assistant may work in it |
| `POST /window/library/install`, `/uninstall`, `/start`, `/reveal`, `/agents` | `{"id": "<app id>"}` does that to one app; `agents` lets the assistant into it. The answer is the library as it is now; the work goes on beside |
| `POST /window/library/refresh`, `/window/library/shortcuts` | Asks the platform again; `{"on": true}` gives installed apps a menu entry |
| `POST /window/apps/<app id>` | Passes the body, one call of the assistant, to the app's window and gives its answer |
| `POST /window/attention` | Has the system mark the window, for a question that another window may cover |
| `POST /window/sign-in`, `/sign-in/again`, `/sign-in/cancel` | Starts a sign-in in the browser, opens the browser again, gives up. The page hears how it ended with the event `openware-window-sign-in` |

The program tells the page that something changed with the event `openware-window-state`.

## Browser apps as desktop apps

A browser app's desktop version is the desktop window with the app's files inside ([D62](../../docs/decisions/0062-desktop-windows-for-browser-apps.md)). **Install** on such an app:

1. Downloads the app's download, checks the owner's signature for the app's id and version and the SHA-256, and puts the program in the app's folder: `<apps folder>/<id>/<id>` (`<id>.exe` on Windows). This is the path every desktop app takes.
2. Has the program write the app's icon (`<program> icon <file>`), as `icon.png` on Linux and `icon.ico` on Windows, and adds the app to the application menu with that icon. The entry names the window's class, `openware-<id>`, and passes no files.
3. Tells the program which channel to follow (`<program> channel stable|preview`): the website its account is on and where its own updates come from. Changing the channel tells every installed app of this kind.
4. Tells it whether to install its own updates (`<program> updates automatic|ask`), as the person chose in Preferences.

A program that does not draw its icon or take its channel within five seconds is installed all the same. **Update** does the steps again. The installed program also updates itself, after which the Openware app asks it which version it is (`<program> version`).

## Automatic updates

Unless the person turned it off, the window installs newer versions without asking ([D82](../../docs/decisions/0082-automatic-updates.md)). It asks the platform when it opens and every 30 minutes, and then updates the installed apps that are closed; one that is open follows within 20 seconds of being closed. The Openware app replaces its own file last, and the new version runs from its next start on. An update that fails says nothing, leaves what was there and is tried again after the platform's next answer. The command line only updates when it is told to.

## Signing in

Signing in is optional. It signs in the Openware app and every installed browser app on the computer, which read the session from the Openware app's folder (`apps/window/src/shared.rs`) when it belongs to the website they follow.

The person signs in on the website, with whichever way their account uses (Google or a password). The Openware app never sees a password.

1. **Sign In** makes the secrets of one sign-in and starts to listen on this computer only (`127.0.0.1`, a port the system picks).
2. The browser opens `<site>/account/app` with a challenge, the port, a state and this computer's name. The site is the website of the channel the app follows.
3. The person signs in there and agrees. The website sends the browser back to the app with a code that works once.
4. The app trades the code for a session of its own (`POST <site>/api/auth/app/token`), with the secret only it holds, and sends the browser on to a page that says how it went.

While the app waits, a dialog can open the browser again. The app gives up after 5 minutes or on **Cancel**. A request that does not carry the sign-in's state is refused, so no other page or program on the computer can end the sign-in.

- **What is kept.** The session's token, the site it belongs to and the person's name and plan, in `account.json` in the app's settings folder. On Linux only the owner can read the file (mode `0600`). On Windows it is in the person's own folder, which other users cannot read.
- **Where the token goes.** Only to the site it came from, over HTTPS, with the requests the window makes to the account service. No page sees it. A session kept for a site this build was not made for is not used.
- **Checks.** The app asks the accounts service whether the session still holds when it opens and with each check for updates. A session the service has ended is forgotten, and the app says so. When the service cannot be reached the session is kept, so the app works offline.
- **Signing out.** The session is forgotten on this computer at once, for the installed apps too. Signing out in one of those apps does the same. If the accounts service cannot be told, its side of the session ends by itself.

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
| The platform's last answer for each channel, `catalog-<channel>.json` | `%LOCALAPPDATA%\openware\` | `~/.local/state/openware/` |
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
| `src/hub.rs` | The window: what the program answers its page |
| `src/model/` | Everything without a window: folders, preferences, the list of installed apps, the platform's kept answers (`catalog.rs`), calls to the apps' windows (`link.rs`), the session that installs and removes, the account (`account.rs`), browser apps as desktop apps (`window.rs`) and application menu entries |
| `apps/shell/src/ui/launcher/`, `apps/shell/src/services/library.ts`, `app-link.ts` and `assistant/installed.ts` (repository) | The screens, and the assistant's side of the installed apps |
| `locales/` | The command line's texts and the program's problems, one catalog for each of Openware's languages ([languages](../../docs/languages.md)) |
| `tests/cli.rs` | The real program against a platform on this computer, with downloads signed by a test key. For signing in, the test plays the browser and the accounts service |
| `tests/texts.rs` | Every text the source asks for is in `en.json`, and every language has the same texts |
| `tests/accounts/openware-app.spec.ts` (repository) | The window: signing in, the assistant installing an app and working in its window, and an installed app without the website |

## Build and test

The crate is its own Cargo workspace. It builds offline with the desktop window's Cargo configuration, from `target/window-vendor` and into `target/window`: the window's lockfile has every crate it needs, and the two programs share what is built:

```sh
bash scripts/window-vendor.sh
cargo test --config apps/window/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
cargo clippy --config apps/window/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml --all-targets -- -D warnings
cargo fmt --check --manifest-path apps/desktop/Cargo.toml
(cd apps/desktop && cargo deny --locked --config ../../deny.toml check)
```

The window has a test of its own, which opens the debug build in WebKitGTK, in a display of its own ([what it needs](../window/README.md#build-and-test)):

```sh
cargo build --config apps/window/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
cargo build --config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml
pnpm exec playwright test tests/accounts/openware-app.spec.ts --project chromium
```

A build without a bundle after it says that it holds no app: `services/platform/src/local/window-bundle-cli.ts --tool openware` writes one. A build that was not packaged knows no platform, so it lists only installed apps. To try it against a platform, give a debug build the test settings of [`openware-native`](../../packages/native-sdk/README.md#test-settings) in the file `OPENWARE_UPDATE_TEST` names.

## Package and publish

```sh
pnpm --filter @openware/shell build
scripts/openware-package.sh --environments <environments.json> --public-key <public key>
pnpm --filter @openware/releases publish:local --only openware
```

The second command writes `apps/desktop/dist`: one download per system, `downloads.json` and `version.txt`. The environments file gives the two update sites, and the key signs the downloads. Use the key the desktop tools are signed with: the Openware app installs only what that key signed.

The third command uploads that build and adds the entry `openware` to the staging release, keeping every other entry. It reaches production with the next promotion. See [platform.md](../../docs/platform.md#the-openware-app).

The version is `major.minor` from `Cargo.toml`, then the number of commits that changed what the app is built from: its folder, the desktop window, the shell and the packages they use.
